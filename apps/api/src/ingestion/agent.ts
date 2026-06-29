import { generateText, stepCountIs, tool } from 'ai'
import { createDeepSeek } from '@ai-sdk/deepseek'
import { createOpenAI } from '@ai-sdk/openai'
import { z } from 'zod'
import { resolveProviderConfig } from '../shared/provider.js'
import { callChatText } from '../shared/llm.js'
import { isLikelyUrl, normalizeWhitespace, truncate } from '../shared/utils.js'
import { compactToolOutput, extractAssetContent, fetchWebContent, formatToolTrace, inspectFileMetadata, type IngestionToolTraceItem, type TerryIngestionAsset } from './tools.js'
import type { TerrySourceItemType } from './service.js'

export interface IngestionAgentInput {
  text?: string
  type: TerrySourceItemType
  asset?: TerryIngestionAsset
}

export interface IngestionAgentResult {
  title: string
  tldr: string
  summary: string
  category: string
  tags: string[]
  entities: string[]
  action_items: string[]
  confidence: number
  searchableText: string
  rawMarkdown: string
  toolTrace: IngestionToolTraceItem[]
  extraction: {
    linkResult?: any
    assetResult?: any
    metadata?: any
  }
  framework: string
}

function normalizeProviderBaseUrl(baseUrl: string) {
  const clean = baseUrl.replace(/\/+$/, '')
  return clean.endsWith('/v1') ? clean : `${clean}/v1`
}

async function getAgentModel() {
  const provider = await resolveProviderConfig()
  if (!provider.apiKey || !provider.baseUrl || !provider.chatModel) return null
  if (provider.provider.toLowerCase().includes('deepseek') || provider.baseUrl.includes('deepseek.com')) {
    return createDeepSeek({ apiKey: provider.apiKey, baseURL: provider.baseUrl.replace(/\/+$/, '') })(provider.chatModel)
  }
  return createOpenAI({ name: provider.provider || 'openai-compatible', apiKey: provider.apiKey, baseURL: normalizeProviderBaseUrl(provider.baseUrl) })(provider.chatModel)
}

function heuristicResult(input: IngestionAgentInput, trace: IngestionToolTraceItem[], extraction: IngestionAgentResult['extraction']): IngestionAgentResult {
  const text = [input.text, extraction.linkResult?.content, extraction.assetResult?.text].filter(Boolean).join('\n\n') || input.asset?.originalName || '空内容'
  const clean = normalizeWhitespace(text)
  const title = truncate(extraction.linkResult?.title || input.asset?.originalName || clean || '未命名条目', 48)
  const category = input.type === 'link' ? '网页链接' : input.type === 'image' ? '图片' : input.type === 'file' ? '文件' : '文本'
  const tags = Array.from(new Set(clean.split(/[^\p{L}\p{N}_-]+/u).filter((x) => x.length >= 2).slice(0, 8)))
  return {
    title,
    tldr: truncate(clean || title, 60),
    summary: truncate(clean || title, 1000),
    category,
    tags,
    entities: tags.slice(0, 6),
    action_items: [],
    confidence: 0.45,
    searchableText: truncate(text, 24000),
    rawMarkdown: buildRawMarkdown(input, text, trace, extraction),
    toolTrace: trace,
    extraction,
    framework: 'heuristic'
  }
}

function buildRawMarkdown(input: IngestionAgentInput, text: string, trace: IngestionToolTraceItem[], extraction: IngestionAgentResult['extraction']) {
  return [
    '## Original Input',
    input.text || '',
    input.asset ? `\n## Asset\n- file: ${input.asset.originalName}\n- path: ${input.asset.storagePath}\n- mime: ${input.asset.mimeType || ''}\n- size: ${input.asset.sizeBytes || ''}\n- sha256: ${input.asset.sha256 || ''}` : '',
    '\n## Extracted Content',
    text || '',
    '\n## Agent Tool Trace',
    formatToolTrace(trace)
  ].filter(Boolean).join('\n')
}

function parseJsonObject(text: string) {
  const direct = text.trim()
  try { return JSON.parse(direct) } catch {}
  const fenced = direct.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1]
  if (fenced) {
    try { return JSON.parse(fenced) } catch {}
  }
  const start = direct.indexOf('{')
  const end = direct.lastIndexOf('}')
  if (start >= 0 && end > start) {
    try { return JSON.parse(direct.slice(start, end + 1)) } catch {}
  }
  return null
}

function sanitizeResult(parsed: any, input: IngestionAgentInput, trace: IngestionToolTraceItem[], extraction: IngestionAgentResult['extraction']): IngestionAgentResult {
  const joined = [input.text, extraction.linkResult?.content, extraction.assetResult?.text, parsed?.searchableText, parsed?.rawMarkdown].filter(Boolean).join('\n\n')
  const rawMarkdown = parsed?.rawMarkdown || buildRawMarkdown(input, joined, trace, extraction)
  return {
    title: truncate(String(parsed?.title || extraction.linkResult?.title || input.asset?.originalName || '未命名条目'), 64),
    tldr: truncate(String(parsed?.tldr || parsed?.summary || '已收录'), 80),
    summary: truncate(String(parsed?.summary || joined || '空内容'), 1600),
    category: String(parsed?.category || '未分类').replace(/[\\/:*?"<>|]/g, '_').slice(0, 40) || '未分类',
    tags: Array.isArray(parsed?.tags) ? parsed.tags.map(String).filter(Boolean).slice(0, 12) : [],
    entities: Array.isArray(parsed?.entities) ? parsed.entities.map(String).filter(Boolean).slice(0, 12) : [],
    action_items: Array.isArray(parsed?.action_items) ? parsed.action_items.map(String).filter(Boolean).slice(0, 12) : [],
    confidence: typeof parsed?.confidence === 'number' ? parsed.confidence : 0.65,
    searchableText: truncate(String(parsed?.searchableText || joined || rawMarkdown), 30000),
    rawMarkdown: truncate(rawMarkdown, 40000),
    toolTrace: trace,
    extraction,
    framework: 'vercel-ai-sdk'
  }
}

async function preExtract(input: IngestionAgentInput) {
  const trace: IngestionToolTraceItem[] = []
  const extraction: IngestionAgentResult['extraction'] = {}
  if (input.text && isLikelyUrl(input.text.trim())) {
    const linkResult = await fetchWebContent(input.text.trim())
    extraction.linkResult = linkResult
    trace.push({ tool: 'fetch_web', input: { url: input.text.trim() }, output: compactToolOutput(linkResult, 5000) })
  }
  if (input.asset) {
    const metadata = await inspectFileMetadata(input.asset.storagePath).catch((error) => ({ error: error instanceof Error ? error.message : String(error) }))
    extraction.metadata = metadata
    trace.push({ tool: 'inspect_file_metadata', input: { path: input.asset.storagePath }, output: compactToolOutput(metadata, 3000) })
    const assetResult = await extractAssetContent(input.asset)
    extraction.assetResult = assetResult
    trace.push({ tool: `extract_${assetResult.kind}`, input: { path: input.asset.storagePath, mimeType: input.asset.mimeType }, output: compactToolOutput(assetResult, 6000) })
  }
  return { trace, extraction }
}

export async function runIngestionAgent(input: IngestionAgentInput): Promise<IngestionAgentResult> {
  const { trace, extraction } = await preExtract(input)
  const model = await getAgentModel()
  if (!model) return heuristicResult(input, trace, extraction)

  const tools = {
    fetch_web: tool({
      description: '抓取网页内容。用于链接入库，也可在文本里发现 URL 后主动调用。支持 direct html、Discourse JSON、Jina reader fallback。',
      inputSchema: z.object({ url: z.string().url() }),
      execute: async ({ url }) => {
        const result = await fetchWebContent(url)
        trace.push({ tool: 'fetch_web', input: { url }, output: compactToolOutput(result, 5000) })
        extraction.linkResult = result
        return result
      }
    }),
    inspect_file_metadata: tool({
      description: '读取当前附件元数据、文件类型、EXIF/Spotlight 线索。',
      inputSchema: z.object({}),
      execute: async () => {
        if (!input.asset) return { error: 'no asset' }
        const result = await inspectFileMetadata(input.asset.storagePath)
        trace.push({ tool: 'inspect_file_metadata', input: { path: input.asset.storagePath }, output: compactToolOutput(result, 3000) })
        extraction.metadata = result
        return result
      }
    }),
    extract_asset_content: tool({
      description: '解析当前附件内容：PDF 文本、图片 OCR、文本/代码/CSV、Office 文档、二进制元数据。',
      inputSchema: z.object({}),
      execute: async () => {
        if (!input.asset) return { error: 'no asset' }
        const result = await extractAssetContent(input.asset)
        trace.push({ tool: `extract_${result.kind}`, input: { path: input.asset.storagePath, mimeType: input.asset.mimeType }, output: compactToolOutput(result, 6000) })
        extraction.assetResult = result
        return result
      }
    })
  }

  const prompt = [
    '请处理这条新收到的资料。你是入库 agent，不是简单摘要函数。',
    '你可以使用工具补充网页抓取、PDF 解析、OCR、文件元数据。你需要决定是否还需要调用工具。',
    '最终只返回 JSON，不要 markdown fence。字段：title,tldr,summary,category,tags,entities,action_items,confidence,searchableText,rawMarkdown。',
    '要求：',
    '- rawMarkdown 必须保留原始输入、抓取/解析内容、文件路径/URL、关键信息，方便文件系统直接检索。',
    '- category 应该适合作为文件夹名，例如：论文_PDF、网页链接、开发工具、发票票据、图片笔记、漏洞安全、生活资料。',
    '- tldr <= 60 中文字；tags 3-8 个；不要编造 OCR/PDF 中没有的内容。',
    '',
    `类型：${input.type}`,
    `文本：${input.text || ''}`,
    input.asset ? `附件：${JSON.stringify(input.asset, null, 2)}` : '附件：无',
    '',
    '已预执行的工具结果：',
    formatToolTrace(trace) || '(none)'
  ].join('\n')

  try {
    const result = await generateText({
      model,
      system: '你是 Terry 的资料入库 Agent。你的主体任务是主动理解、抽取、分类、生成可检索原始 Markdown。只输出 JSON。',
      prompt,
      tools,
      stopWhen: stepCountIs(5),
      temperature: 0.1,
      maxOutputTokens: 1800,
      timeout: 90000
    })
    const parsed = parseJsonObject(result.text)
    if (!parsed) return heuristicResult(input, trace, extraction)
    return sanitizeResult(parsed, input, trace, extraction)
  } catch (error) {
    const fallback = await callChatText([
      { role: 'system', content: '你是 Terry 的资料入库 Agent。只输出 JSON。' },
      { role: 'user', content: prompt }
    ], { temperature: 0.1 })
    const parsed = parseJsonObject(fallback)
    if (parsed) return sanitizeResult(parsed, input, trace, extraction)
    return heuristicResult(input, trace, extraction)
  }
}
