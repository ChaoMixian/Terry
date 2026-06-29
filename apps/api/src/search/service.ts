import { prisma } from '../shared/prisma.js'
import { runSearchAgent } from '../shared/agent.js'

export interface RankedSearchItem {
  noteId: string
  sourceItemId: string
  title: string
  tldr: string
  summary: string
  type: string
  receivedAt: string
  tags: string[]
  score: number
}

function compact(input: string) {
  return input.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '')
}

function aliasTerms(query: string) {
  const q = query.toLowerCase()
  const aliases = new Set<string>()
  if (q.includes('linuxdo') || q.includes('linux.do')) {
    aliases.add('linuxdo')
    aliases.add('linux.do')
    aliases.add('linux')
  }
  if (q.includes('github')) {
    aliases.add('github')
    aliases.add('github.com')
  }
  if (q.includes('nvd')) {
    aliases.add('nvd')
    aliases.add('nvd.nist.gov')
    aliases.add('nist')
  }
  if (q.includes('cve')) {
    aliases.add('cve')
  }
  return Array.from(aliases)
}

function tokenizeQuery(query: string) {
  const normalized = query.trim().toLowerCase()
  const asciiTerms = normalized.split(/[^a-z0-9.\-_/]+/).map((x) => x.trim()).filter(Boolean)
  const cnTerms = Array.from(new Set((query.match(/[\u4e00-\u9fa5]{1,}/g) || []).map((x) => x.trim())))
  const compactTerm = compact(query)
  const expanded = new Set<string>([...asciiTerms, ...cnTerms, ...aliasTerms(query)])
  if (compactTerm) expanded.add(compactTerm)
  for (const term of [...expanded]) {
    if (term.includes('.')) expanded.add(term.replace(/\./g, ''))
    if (term.includes('-')) expanded.add(term.replace(/-/g, ''))
  }
  return Array.from(expanded).filter(Boolean)
}

function detectTypeHint(query: string) {
  if (/(pdf|文档|文件|附件)/i.test(query)) return 'file'
  if (/(图片|image|照片|截图)/i.test(query)) return 'image'
  if (/(链接|网址|网页|http|站点|帖子)/i.test(query)) return 'link'
  return ''
}

function detectTimeFilter(query: string) {
  const now = new Date()
  if (query.includes('今天')) return { gte: new Date(new Date().setHours(0, 0, 0, 0)) }
  if (query.includes('昨天')) {
    const start = new Date(now)
    start.setDate(start.getDate() - 1)
    start.setHours(0, 0, 0, 0)
    const end = new Date(now)
    end.setHours(0, 0, 0, 0)
    return { gte: start, lt: end }
  }
  if (query.includes('上周')) return { gte: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000) }
  if (query.includes('最近')) return { gte: new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000) }
  return undefined
}

function urlSignals(url?: string | null) {
  if (!url) return { host: '', path: '', compactUrl: '' }
  try {
    const u = new URL(url)
    return {
      host: u.hostname.toLowerCase(),
      path: u.pathname.toLowerCase(),
      compactUrl: compact(`${u.hostname}${u.pathname}`)
    }
  } catch {
    return { host: '', path: '', compactUrl: compact(url) }
  }
}

function scoreCandidate(candidate: any, query: string, terms: string[]) {
  const urlInfo = urlSignals(candidate.sourceItem?.url)
  const fields = {
    title: (candidate.title || '').toLowerCase(),
    tldr: (candidate.tldr || '').toLowerCase(),
    summary: (candidate.summary || '').toLowerCase(),
    raw: (candidate.sourceItem?.rawText || '').toLowerCase(),
    normalized: (candidate.sourceItem?.normalizedText || '').toLowerCase(),
    tags: candidate.tags.map((x: string) => x.toLowerCase()).join(' '),
    host: urlInfo.host,
    path: urlInfo.path,
    compact: compact([candidate.title, candidate.tldr, candidate.summary, candidate.sourceItem?.rawText || '', candidate.sourceItem?.normalizedText || '', candidate.tags.join(' '), candidate.sourceItem?.url || ''].join(' ')),
    urlCompact: urlInfo.compactUrl
  }

  let score = 0
  const qCompact = compact(query)
  for (const term of terms) {
    const lower = term.toLowerCase()
    const lowerCompact = compact(lower)
    if (fields.title.includes(lower)) score += 60
    if (fields.tldr.includes(lower)) score += 42
    if (fields.summary.includes(lower)) score += 28
    if (fields.raw.includes(lower)) score += 26
    if (fields.normalized.includes(lower)) score += 22
    if (fields.tags.includes(lower)) score += 30
    if (fields.host.includes(lower) || fields.path.includes(lower)) score += 62
    if (lowerCompact && (fields.compact.includes(lowerCompact) || fields.urlCompact.includes(lowerCompact))) score += 56
  }

  if (qCompact && fields.compact.includes(qCompact)) score += 40
  if (qCompact && fields.urlCompact.includes(qCompact)) score += 60
  if (terms.length && terms.every((term) => fields.compact.includes(compact(term)))) score += 30

  const ageHours = Math.max(1, (Date.now() - new Date(candidate.sourceItem.receivedAt).getTime()) / 36e5)
  score += Math.max(0, 8 - Math.log2(ageHours))

  return score
}

export async function searchIndex(query: string, options?: { sourceIds?: string[]; limit?: number }) {
  const terms = tokenizeQuery(query)
  const typeHint = detectTypeHint(query)
  const timeFilter = detectTimeFilter(query)

  const allCandidates = await prisma.knowledgeNote.findMany({
    where: {
      sourceItemId: options?.sourceIds?.length ? { in: options.sourceIds } : undefined,
      sourceItem: {
        type: typeHint || undefined,
        receivedAt: timeFilter ? timeFilter as any : undefined
      }
    },
    include: { sourceItem: true },
    take: 200,
    orderBy: { createdAt: 'desc' }
  })

  const ranked = allCandidates
    .map((candidate) => ({
      noteId: candidate.id,
      sourceItemId: candidate.sourceItemId,
      title: candidate.title,
      tldr: candidate.tldr,
      summary: candidate.summary,
      type: candidate.sourceItem.type,
      receivedAt: candidate.sourceItem.receivedAt.toISOString(),
      tags: candidate.tags,
      score: scoreCandidate(candidate, query, terms)
    }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)

  if (!ranked.length) return []

  const topScore = ranked[0].score
  const queryLooksSpecific = /[.:\/\-]/.test(query) || compact(query).length >= 6
  const minScore = queryLooksSpecific ? Math.max(90, topScore * 0.55) : Math.max(60, topScore * 0.35)
  const filtered = ranked.filter((item) => item.score >= minScore)

  return filtered.slice(0, options?.limit || 10)
}

function formatFindAnswer(results: RankedSearchItem[]) {
  if (!results.length) return '未找到相关已存内容。'
  return results.slice(0, 6).map((item, index) => `${index + 1}. ${item.title}｜${item.tldr}`).join('\n')
}

export async function searchKnowledge(query: string) {
  const ranked = await searchIndex(query, { limit: 10 })
  const agent = await runSearchAgent(query, { preselectedResults: ranked })

  await prisma.savedQuery.create({
    data: {
      query,
      answer: agent.answer,
      filters: { trace: agent.agentTrace.map((item) => item.tool), ranked: ranked.map((x) => ({ noteId: x.noteId, score: x.score })) }
    }
  })

  return {
    ...agent,
    ranked,
    quickAnswer: formatFindAnswer(ranked)
  }
}

export async function commandFind(query: string) {
  const ranked = await searchIndex(query, { limit: 8 })
  return {
    answer: formatFindAnswer(ranked),
    ranked
  }
}
