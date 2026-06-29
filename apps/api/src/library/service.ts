import { mkdir, readFile, stat, writeFile, copyFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { prisma } from '../shared/prisma.js'
import { env } from '../shared/config.js'
import { callChatText } from '../shared/llm.js'

export interface ArchiveInfo {
  category: string
  categoryDir: string
  notePath: string
  relativeNotePath: string
  attachmentPaths: string[]
}

function slugify(input: string) {
  return input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9\u4e00-\u9fa5]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'untitled'
}

function safeCategory(input: string) {
  return input.replace(/[\\/:*?"<>|]/g, '_').trim() || '未分类'
}

export function getLibraryRoot() {
  return env.LIBRARY_STORAGE_DIR
}

export function getLibraryIndexRoot() {
  return path.join(getLibraryRoot(), '_index')
}

async function ensureLibraryRoots() {
  await mkdir(getLibraryRoot(), { recursive: true })
  await mkdir(getLibraryIndexRoot(), { recursive: true })
}


function safeLibraryPath(relativePath?: string) {
  const root = path.resolve(getLibraryRoot())
  const target = path.resolve(root, relativePath || '.')
  if (target !== root && !target.startsWith(`${root}${path.sep}`)) throw new Error('Path outside library')
  return { root, target }
}

export async function listLibraryTree(relativePath = '') {
  await ensureLibraryRoots()
  const { root, target } = safeLibraryPath(relativePath)
  const entries = await readdir(target, { withFileTypes: true })
  const rows = await Promise.all(entries
    .filter((entry) => entry.name !== '.gitkeep')
    .sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name))
    .slice(0, 500)
    .map(async (entry) => {
      const full = path.join(target, entry.name)
      const info = await stat(full).catch(() => null)
      return {
        name: entry.name,
        path: path.relative(root, full),
        type: entry.isDirectory() ? 'directory' : entry.isFile() ? 'file' : 'other',
        size: info?.size || 0,
        mtime: info?.mtime?.toISOString?.() || null
      }
    }))
  return { root: getLibraryRoot(), path: path.relative(root, target), entries: rows }
}

export async function readLibraryTextFile(relativePath: string) {
  await ensureLibraryRoots()
  const { root, target } = safeLibraryPath(relativePath)
  const info = await stat(target)
  if (!info.isFile()) throw new Error('Not a file')
  if (info.size > 2 * 1024 * 1024) throw new Error('File too large to preview')
  const content = await readFile(target, 'utf8')
  return {
    path: path.relative(root, target),
    name: path.basename(target),
    size: info.size,
    mtime: info.mtime.toISOString(),
    content
  }
}

export async function archiveKnowledgeItem(input: {
  sourceItem: any
  note: any
  normalizedText: string
  rawMarkdown?: string
  assetPath?: string
  originalFileName?: string
}) {
  await ensureLibraryRoots()
  const category = safeCategory(input.note.category || '未分类')
  const categoryDir = path.join(getLibraryRoot(), category)
  await mkdir(categoryDir, { recursive: true })

  const received = new Date(input.sourceItem.receivedAt)
  const stamp = `${received.getFullYear()}-${String(received.getMonth() + 1).padStart(2, '0')}-${String(received.getDate()).padStart(2, '0')}_${String(received.getHours()).padStart(2, '0')}${String(received.getMinutes()).padStart(2, '0')}${String(received.getSeconds()).padStart(2, '0')}`
  const baseName = `${stamp}_${slugify(input.note.title || input.sourceItem.rawText || input.sourceItem.id)}_${input.sourceItem.id.slice(-6)}`
  const notePath = path.join(categoryDir, `${baseName}.md`)

  const attachmentPaths: string[] = []
  if (input.assetPath && input.originalFileName) {
      const target = path.join(categoryDir, `${baseName}__${input.originalFileName}`)
    await copyFile(input.assetPath, target)
    attachmentPaths.push(target)
  }

  const markdown = [
    `# ${input.note.title || '未命名'}`,
    '',
    `- ID: ${input.sourceItem.id}`,
    `- Note ID: ${input.note.id}`,
    `- Type: ${input.sourceItem.type}`,
    `- Category: ${category}`,
    `- Received At: ${new Date(input.sourceItem.receivedAt).toISOString()}`,
    `- URL: ${input.sourceItem.url || ''}`,
    `- Tags: ${(input.note.tags || []).join(', ')}`,
    `- Attachments: ${attachmentPaths.map((p) => path.basename(p)).join(', ')}`,
    '',
    input.rawMarkdown || [
      '## Raw Input',
      '',
      input.sourceItem.rawText || '(empty)',
      '',
      '## Extracted / Normalized Content',
      '',
      input.normalizedText || '(empty)'
    ].join('\n'),
    '',
    '## TL;DR',
    '',
    input.note.tldr || '',
    '',
    '## Summary',
    '',
    input.note.summary || '',
    '',
    '## Metadata',
    '',
    '```json',
    JSON.stringify({
      sourceMessageId: input.sourceItem.sourceMessageId,
      sourceChatId: input.sourceItem.sourceChatId,
      processingStatus: input.sourceItem.processingStatus,
      note: {
        title: input.note.title,
        category: input.note.category,
        tags: input.note.tags,
        confidence: input.note.confidence
      }
    }, null, 2),
    '```',
    ''
  ].join('\n')

  await writeFile(notePath, markdown, 'utf8')

  return {
    category,
    categoryDir,
    notePath,
    relativeNotePath: path.relative(getLibraryRoot(), notePath),
    attachmentPaths
  } satisfies ArchiveInfo
}

export async function rebuildLibraryIndex() {
  await ensureLibraryRoots()
  const items = await prisma.sourceItem.findMany({
    include: { note: true, assets: true },
    orderBy: { receivedAt: 'desc' },
    take: 1000
  })

  const catalog: any[] = []
  for (const item of items.filter((candidate) => candidate.note)) {
    let archive = (item.metadata as any)?.archive || null
    const notePath = archive?.notePath || (archive?.relativeNotePath ? path.join(getLibraryRoot(), archive.relativeNotePath) : null)
    let exists = false
    if (notePath) {
      try {
        exists = (await stat(notePath)).isFile()
      } catch {}
    }

    if (!exists && item.note) {
      const firstAsset = item.assets[0]
      archive = await archiveKnowledgeItem({
        sourceItem: item,
        note: item.note,
        normalizedText: item.normalizedText || item.rawText || '',
        assetPath: firstAsset?.storagePath,
        originalFileName: firstAsset?.fileName
      })
      await prisma.sourceItem.update({
        where: { id: item.id },
        data: { metadata: { ...((item.metadata as any) || {}), archive } }
      })
    }

    catalog.push({
      sourceItemId: item.id,
      noteId: item.note!.id,
      title: item.note!.title,
      tldr: item.note!.tldr,
      category: item.note!.category,
      tags: item.note!.tags,
      type: item.type,
      receivedAt: item.receivedAt.toISOString(),
      url: item.url,
      archive,
      fetch: (item.metadata as any)?.fetch || null
    })
  }

  await writeFile(path.join(getLibraryIndexRoot(), 'catalog.json'), JSON.stringify(catalog, null, 2), 'utf8')

  const catalogMd = [
    '# Terry Library Catalog',
    '',
    `Library Root: ${getLibraryRoot()}`,
    `Generated At: ${new Date().toISOString()}`,
    '',
    ...catalog.map((item) => [
      `## ${item.title}`,
      `- sourceItemId: ${item.sourceItemId}`,
      `- noteId: ${item.noteId}`,
      `- category: ${item.category}`,
      `- type: ${item.type}`,
      `- tags: ${(item.tags || []).join(', ')}`,
      `- receivedAt: ${item.receivedAt}`,
      `- url: ${item.url || ''}`,
      `- notePath: ${item.archive?.relativeNotePath || ''}`,
      `- attachments: ${(item.archive?.attachmentPaths || []).map((p: string) => path.relative(getLibraryRoot(), p)).join(', ')}`,
      `- fetchMethod: ${item.fetch?.method || ''}`,
      `- fetchWarnings: ${(item.fetch?.warnings || []).join(', ')}`,
      `- tldr: ${item.tldr}`,
      ''
    ].join('\n'))
  ].join('\n')

  await writeFile(path.join(getLibraryIndexRoot(), 'catalog.md'), catalogMd, 'utf8')
  return { count: catalog.length }
}

async function runShellSearch(command: string) {
  return await new Promise<string>((resolve) => {
    const child = spawn('sh', ['-lc', command], { cwd: getLibraryRoot() })
    let out = ''
    let err = ''
    child.stdout.on('data', (chunk) => { out += String(chunk) })
    child.stderr.on('data', (chunk) => { err += String(chunk) })
    child.on('close', () => resolve(out || err))
  })
}

function queryVariants(query: string) {
  const compacted = query.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '')
  const variants = new Set<string>([query, compacted])
  if (query.includes('linuxdo')) variants.add('linux.do')
  if (query.includes('linux.do')) variants.add('linuxdo')
  if (query.toLowerCase().includes('github')) variants.add('github.com')
  if (query.toLowerCase().includes('nvd')) variants.add('nvd.nist.gov')
  return Array.from(variants).filter(Boolean)
}

function extractPathCandidates(searchOutput: string) {
  const paths = new Set<string>()
  for (const line of searchOutput.split('\n')) {
    const match = line.match(/^([^:]+\.md):/)
    if (match) paths.add(match[1])
  }
  return Array.from(paths).slice(0, 6)
}

async function readFiles(relativePaths: string[]) {
  const results: Array<{ path: string; content: string }> = []
  for (const relative of relativePaths) {
    const fullPath = path.join(getLibraryRoot(), relative)
    try {
      const info = await stat(fullPath)
      if (!info.isFile()) continue
      const content = await readFile(fullPath, 'utf8')
      results.push({ path: relative, content: content.slice(0, 5000) })
    } catch {}
  }
  return results
}

export async function searchLibraryFilesystem(query: string) {
  await ensureLibraryRoots()
  const catalogPath = path.join(getLibraryIndexRoot(), 'catalog.md')
  let catalogPreview = ''
  try {
    catalogPreview = (await readFile(catalogPath, 'utf8')).slice(0, 8000)
  } catch {}

  const searchOutputs: string[] = []
  for (const variant of queryVariants(query)) {
    const escaped = variant.replace(/'/g, `'\\''`)
    const result = await runShellSearch(`rg -n --no-heading --hidden -S '${escaped}' '${getLibraryIndexRoot()}' '${getLibraryRoot()}' | head -120`)
    if (result.trim()) searchOutputs.push(`# variant=${variant}\n${result.trim()}`)
  }

  const mergedSearch = searchOutputs.join('\n\n')
  const candidatePaths = extractPathCandidates(mergedSearch)
  const fileSnippets = await readFiles(candidatePaths)

  const llmAnswer = await callChatText([
    { role: 'system', content: '你是 Terry 的文件资料检索代理。优先基于原始资料回答，不要只重复 TL;DR。输出简洁，优先给出命中的原始文件路径、标题、原文片段。' },
    { role: 'user', content: [
      `用户查询：${query}`,
      '',
      '以下是索引目录概览：',
      catalogPreview || '(empty)',
      '',
      '以下是命令搜索结果：',
      mergedSearch || '(no direct hits)',
      '',
      '以下是候选原始 Markdown 内容片段：',
      fileSnippets.map((file) => `## ${file.path}\n${file.content}`).join('\n\n') || '(no file snippets)'
    ].join('\n') }
  ], { temperature: 0.1 })

  return {
    answer: llmAnswer || '未找到相关原始资料。',
    searchOutput: mergedSearch,
    fileSnippets,
    candidatePaths
  }
}
