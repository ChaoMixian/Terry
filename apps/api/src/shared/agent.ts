import { spawn } from 'node:child_process'
import { readFile, readdir, stat } from 'node:fs/promises'
import path from 'node:path'
import { generateText, stepCountIs, tool } from 'ai'
import { createOpenAI } from '@ai-sdk/openai'
import { createDeepSeek } from '@ai-sdk/deepseek'
import { z } from 'zod'
import { callChatText, createEmbedding } from './llm.js'
import { truncate } from './utils.js'
import { prisma } from './prisma.js'
import { resolveProviderConfig } from './provider.js'
import { getLibraryIndexRoot, getLibraryRoot } from '../library/service.js'
import { fetchWebContent, inspectFileMetadata, ocrImageFile, parsePdfFile, parseTextLikeFile } from '../ingestion/tools.js'

export interface AgentToolResult {
  tool: string
  content: string
}

export interface TerryAgentTraceItem {
  step: number
  tool: string
  input: unknown
  output: string
}

function safeJoinLibrary(relativePath?: string) {
  const root = path.resolve(getLibraryRoot())
  const target = path.resolve(root, relativePath || '.')
  if (target !== root && !target.startsWith(`${root}${path.sep}`)) {
    throw new Error('Path outside library is not allowed')
  }
  return { root, target }
}

function truncateToolOutput(input: unknown, max = 12000) {
  const text = typeof input === 'string' ? input : JSON.stringify(input, null, 2)
  return truncate(text || '', max)
}

function escapeShSingle(input: string) {
  return input.replace(/'/g, `'\\''`)
}

function splitPipeline(command: string) {
  const segments: string[] = []
  let current = ''
  let quote: 'single' | 'double' | null = null
  let escaped = false
  for (const ch of command) {
    if (escaped) {
      current += ch
      escaped = false
      continue
    }
    if (ch === '\\') {
      current += ch
      escaped = true
      continue
    }
    if (ch === "'" && quote !== 'double') {
      quote = quote === 'single' ? null : 'single'
      current += ch
      continue
    }
    if (ch === '"' && quote !== 'single') {
      quote = quote === 'double' ? null : 'double'
      current += ch
      continue
    }
    if (ch === '|' && !quote) {
      segments.push(current.trim())
      current = ''
      continue
    }
    current += ch
  }
  if (current.trim()) segments.push(current.trim())
  return segments
}

function commandAllowed(command: string) {
  const trimmed = command.trim()
  if (!trimmed) return false
  if (/[;&`$><]/.test(trimmed)) return false
  const segments = splitPipeline(trimmed)
  if (!segments.length || segments.length > 3) return false
  return segments.every((segment) => /^(rg|grep|find|ls|cat|sed|head|tail|wc|sort|uniq|awk)\b/.test(segment))
}

async function runShell(command: string, timeoutMs = 8000) {
  if (!commandAllowed(command)) {
    return `blocked: only read/search commands are allowed (rg/grep/find/ls/cat/sed/head/tail/wc/sort/uniq/awk); shell metacharacters are disabled. command=${command}`
  }
  return await new Promise<string>((resolve) => {
    const child = spawn('sh', ['-lc', command], { cwd: getLibraryRoot(), env: { ...process.env, LC_ALL: 'C.UTF-8' } })
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      resolve('timeout')
    }, timeoutMs)
    let out = ''
    let err = ''
    child.stdout.on('data', (chunk) => { out += String(chunk) })
    child.stderr.on('data', (chunk) => { err += String(chunk) })
    child.on('close', (code) => {
      clearTimeout(timer)
      resolve(truncateToolOutput(out || err || `exit ${code}`, 16000))
    })
  })
}

async function listDirectory(relativePath?: string) {
  const { root, target } = safeJoinLibrary(relativePath)
  const entries = await readdir(target, { withFileTypes: true })
  const rows = await Promise.all(entries.slice(0, 200).map(async (entry) => {
    const full = path.join(target, entry.name)
    const info = await stat(full).catch(() => null)
    return {
      name: entry.name,
      path: path.relative(root, full) || '.',
      type: entry.isDirectory() ? 'directory' : entry.isFile() ? 'file' : 'other',
      size: info?.size || 0,
      mtime: info?.mtime?.toISOString?.() || null
    }
  }))
  return rows
}

async function readLibraryFile(relativePath: string, maxChars = 16000) {
  const { root, target } = safeJoinLibrary(relativePath)
  const info = await stat(target)
  if (!info.isFile()) return `${relativePath} is not a file`
  if (info.size > 2 * 1024 * 1024) return `${relativePath} too large (${info.size} bytes); use shell_search/read smaller snippets.`
  const content = await readFile(target, 'utf8').catch(async () => '')
  return `FILE ${path.relative(root, target)}\n${truncateToolOutput(content, Math.max(1000, Math.min(maxChars, 24000)))}`
}

async function readCatalog() {
  const catalogPath = path.relative(getLibraryRoot(), path.join(getLibraryIndexRoot(), 'catalog.md'))
  return readLibraryFile(catalogPath, 20000).catch(() => 'catalog is empty; try list_directory and shell_search')
}

function normalizeProviderBaseUrl(baseUrl: string) {
  const clean = baseUrl.replace(/\/+$/, '')
  return clean.endsWith('/v1') ? clean : `${clean}/v1`
}

async function getAgentModel() {
  const provider = await resolveProviderConfig()
  if (!provider.apiKey || !provider.baseUrl || !provider.chatModel) return null
  if (provider.provider.toLowerCase().includes('deepseek') || provider.baseUrl.includes('deepseek.com')) {
    const deepseekProvider = createDeepSeek({
      apiKey: provider.apiKey,
      baseURL: provider.baseUrl.replace(/\/+$/, '')
    })
    return deepseekProvider(provider.chatModel)
  }

  const compatible = createOpenAI({
    name: provider.provider || 'openai-compatible',
    apiKey: provider.apiKey,
    baseURL: normalizeProviderBaseUrl(provider.baseUrl)
  })
  return compatible(provider.chatModel)
}

function buildAgentSystemPrompt(sourceIds?: string[]) {
  return [
    '你是 Terry 的资料检索 Agent，不是关键词搜索函数。',
    '你像一个轻量 Codex：必须自己规划、调用工具、读取原始资料，再回答用户。',
    '',
    '工作方式：',
    '1. 先理解用户真实意图：找文件、找链接、查原文、总结、对比、列清单、定位路径。',
    '2. 优先 read_catalog 获取目录索引；必要时 list_directory/shell_search/read_file 多轮探索。' ,
    '3. 如果命中的是 PDF/图片/附件，可以继续 parse_pdf/ocr_image/parse_text_file/inspect_file_metadata。' ,
    '4. 如果网页原文缺失，可以用 fetch_web 重新抓取已存 URL。',
    '3. 回答必须基于已存资料和原始 Markdown/附件路径，不要只复述 TL;DR。',
    '4. 如果直接命中不够，要换关键词、看分类文件夹、读候选文件原文。',
    '5. 找不到就明确说未找到，并说明你实际查了哪些方向。',
    '6. 微信输出保持简洁，但要给可操作信息：文件路径、标题、关键原文/摘要。',
    '',
    '可用资料库根目录是一个文件夹型知识库：分类=文件夹，文本=Markdown，附件与 Markdown 同目录。',
    sourceIds?.length ? `当前 Notebook 限定 sourceItemIds: ${sourceIds.join(', ')}` : '当前查询范围：全库。',
    '',
    '最终回答格式：',
    '- 命中内容用 1/2/3 列出',
    '- 每条尽量包含 path、title/文件名、为什么相关、关键内容',
    '- 对总结/对比类问题，先结论后来源',
    '- 不要输出内部推理；可以简短说明使用了哪些检索动作。'
  ].join('\n')
}

function extractCitationsFromText(text: string) {
  const paths = Array.from(new Set((text.match(/[\w\u4e00-\u9fa5 _./-]+\.md/g) || [])
    .map((x) => x.trim().replace(/^[-*]\s*/, '').replace(/^FILE\s+/, '').replace(/^\.\//, ''))
    .filter((x) => x && !x.includes('node_modules') && !x.startsWith('_index/'))
  ))
  return paths.slice(0, 8).map((relativePath) => ({ title: path.basename(relativePath), relativePath }))
}

function traceFromSteps(steps: any[]): TerryAgentTraceItem[] {
  const trace: TerryAgentTraceItem[] = []
  for (const step of steps || []) {
    for (const result of step.toolResults || []) {
      trace.push({
        step: typeof step.stepNumber === 'number' ? step.stepNumber : trace.length,
        tool: String(result.toolName),
        input: result.input,
        output: truncateToolOutput(result.output, 4000)
      })
    }
  }
  return trace
}

async function fallbackAgent(query: string, sourceIds?: string[]) {
  const catalog = await readCatalog()
  const direct = await runShell(`rg -n --no-heading -S '${escapeShSingle(query)}' . | head -120`)
  const answer = await callChatText([
    { role: 'system', content: buildAgentSystemPrompt(sourceIds) },
    { role: 'user', content: `用户查询：${query}\n\n目录：\n${catalog}\n\n命令检索：\n${direct}` }
  ], { temperature: 0.1 })
  const final = answer || '未找到相关已存内容。'
  return {
    answer: truncate(final, 1200),
    agentTrace: [
      { step: 0, tool: 'read_catalog', input: {}, output: truncateToolOutput(catalog, 4000) },
      { step: 1, tool: 'shell_search', input: { command: `rg -n --no-heading -S '${query}' . | head -120` }, output: truncateToolOutput(direct, 4000) }
    ],
    citations: extractCitationsFromText(final),
    framework: 'fallback-chat'
  }
}

export async function runLibraryAgent(query: string, options?: { sourceIds?: string[]; maxSteps?: number }) {
  const model = await getAgentModel()
  if (!model) return fallbackAgent(query, options?.sourceIds)

  const trace: TerryAgentTraceItem[] = []
  const tools = {
    read_catalog: tool({
      description: '读取 Terry 文件资料库的 Markdown 索引目录。通常第一步调用它。',
      inputSchema: z.object({}),
      execute: async () => readCatalog()
    }),
    list_directory: tool({
      description: '列出资料库内某个相对目录；用于按分类/文件夹浏览。',
      inputSchema: z.object({ path: z.string().default('.') }),
      execute: async ({ path: relativePath }) => listDirectory(relativePath)
    }),
    shell_search: tool({
      description: '在资料库沙箱内执行只读搜索命令。允许 rg/grep/find/ls/cat/sed/head/tail/wc/sort/uniq/awk，不允许写入、管道外复杂 shell、网络。',
      inputSchema: z.object({ command: z.string().min(1).max(500) }),
      execute: async ({ command }) => runShell(command)
    }),
    read_file: tool({
      description: '读取资料库中的一个相对路径文件，主要用于打开候选 Markdown 原文。',
      inputSchema: z.object({ path: z.string().min(1), maxChars: z.number().int().min(1000).max(24000).default(16000) }),
      execute: async ({ path: relativePath, maxChars }) => readLibraryFile(relativePath, maxChars)
    }),
    inspect_assets: tool({
      description: '根据 Markdown 文件路径查看同目录附件列表。用于找 PDF、图片、原始文件。',
      inputSchema: z.object({ notePath: z.string().min(1) }),
      execute: async ({ notePath }) => {
        const dir = path.dirname(notePath)
        const entries = await listDirectory(dir === '.' ? '' : dir)
        const base = path.basename(notePath, '.md')
        return entries.filter((entry) => entry.type === 'file' && entry.path !== notePath && (entry.name.startsWith(base) || !entry.name.endsWith('.md')))
      }
    }),
    parse_pdf: tool({
      description: '解析资料库内 PDF 附件文本。传入附件相对路径。',
      inputSchema: z.object({ path: z.string().min(1), maxChars: z.number().int().min(1000).max(24000).default(16000) }),
      execute: async ({ path: relativePath, maxChars }) => {
        const { target } = safeJoinLibrary(relativePath)
        return parsePdfFile(target, maxChars)
      }
    }),
    ocr_image: tool({
      description: '对资料库内图片附件执行 OCR/视觉描述 fallback。传入图片相对路径。',
      inputSchema: z.object({ path: z.string().min(1), maxChars: z.number().int().min(1000).max(12000).default(8000) }),
      execute: async ({ path: relativePath, maxChars }) => {
        const { target } = safeJoinLibrary(relativePath)
        return ocrImageFile(target, maxChars)
      }
    }),
    parse_text_file: tool({
      description: '读取/解析资料库内文本、代码、CSV、doc/docx/rtf 等附件。',
      inputSchema: z.object({ path: z.string().min(1), maxChars: z.number().int().min(1000).max(24000).default(16000) }),
      execute: async ({ path: relativePath, maxChars }) => {
        const { target } = safeJoinLibrary(relativePath)
        return parseTextLikeFile(target, maxChars)
      }
    }),
    inspect_file_metadata: tool({
      description: '查看资料库内任意附件的文件类型、大小、EXIF/Spotlight 元数据。',
      inputSchema: z.object({ path: z.string().min(1) }),
      execute: async ({ path: relativePath }) => {
        const { target } = safeJoinLibrary(relativePath)
        return inspectFileMetadata(target)
      }
    }),
    fetch_web: tool({
      description: '必要时重新抓取已存 URL，用于网页原文缺失、抓取失败或需要刷新链接内容。',
      inputSchema: z.object({ url: z.string().url() }),
      execute: async ({ url }) => fetchWebContent(url)
    })
  }

  try {
    const result = await generateText({
      model,
      system: buildAgentSystemPrompt(options?.sourceIds),
      prompt: `用户查询：${query}\n\n请像 Codex 一样自主使用工具寻找资料。不要让用户提供关键词，不要只做一次固定搜索。`,
      tools,
      stopWhen: stepCountIs(options?.maxSteps || 8),
      temperature: 0.1,
      maxOutputTokens: 900,
      timeout: 60000,
      onStepFinish: async (step) => {
        trace.push(...traceFromSteps([step]))
      }
    })

    const finalTrace = trace.length ? trace : traceFromSteps(result.steps as any[])
    const answer = truncate(result.text || '未找到相关已存内容。', 1600)
    return {
      answer,
      agentTrace: finalTrace,
      citations: extractCitationsFromText(`${answer}\n${finalTrace.map((x) => x.output).join('\n')}`),
      framework: 'vercel-ai-sdk',
      usage: result.totalUsage
    }
  } catch (error) {
    const fallback = await fallbackAgent(query, options?.sourceIds)
    return {
      ...fallback,
      answer: `${fallback.answer}\n\n(agent fallback: ${error instanceof Error ? error.message.slice(0, 120) : String(error).slice(0, 120)})`
    }
  }
}

async function searchNotes(query: string, sourceIds?: string[]): Promise<AgentToolResult> {
  const embedding = await createEmbedding(query)
  const baseWhere = sourceIds?.length ? { sourceItemId: { in: sourceIds } } : {}
  const keyword = await prisma.knowledgeNote.findMany({
    where: {
      ...baseWhere,
      OR: [
        { title: { contains: query, mode: 'insensitive' } },
        { summary: { contains: query, mode: 'insensitive' } },
        { tags: { hasSome: query.split(/\s+/).filter(Boolean) } }
      ]
    },
    include: { sourceItem: true },
    take: 12
  })

  let semanticRows: Array<{ id: string }> = []
  if (embedding) {
    const vector = `[${embedding.join(',')}]`
    semanticRows = await prisma.$queryRawUnsafe(
      `SELECT kn.id
       FROM "KnowledgeNote" kn
       JOIN "EmbeddingDocument" ed ON ed."noteId" = kn.id
       ${sourceIds?.length ? `WHERE kn."sourceItemId" IN (${sourceIds.map((id) => `'${id}'`).join(',')})` : ''}
       ORDER BY ed.embedding <=> '${vector}'::vector
       LIMIT 8`
    ) as Array<{ id: string }>
  }

  const semanticIds = semanticRows.map((item: { id: string }) => item.id)
  const semanticNotes = semanticIds.length ? await prisma.knowledgeNote.findMany({ where: { id: { in: semanticIds } }, include: { sourceItem: true } }) : []
  const merged = [...keyword, ...semanticNotes].filter((item, index, arr) => arr.findIndex((candidate) => candidate.id === item.id) === index).slice(0, 10)

  return {
    tool: 'search_notes_legacy',
    content: JSON.stringify(merged.map((item) => ({ id: item.id, sourceItemId: item.sourceItemId, title: item.title, tldr: item.tldr, summary: item.summary, category: item.category, tags: item.tags, receivedAt: item.sourceItem.receivedAt.toISOString(), type: item.sourceItem.type })), null, 2)
  }
}

export async function runSearchAgent(query: string, options?: { sourceIds?: string[]; preselectedResults?: any[] }) {
  return runLibraryAgent(query, { sourceIds: options?.sourceIds })
}

export async function runLegacySearchTool(query: string, sourceIds?: string[]) {
  return searchNotes(query, sourceIds)
}
