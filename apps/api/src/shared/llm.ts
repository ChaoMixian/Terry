import { resolveProviderConfig, providerSupportsEmbeddings } from './provider.js'
import { normalizeWhitespace, truncate } from './utils.js'

export interface UnderstandingResult {
  title: string
  tldr: string
  summary: string
  category: string
  tags: string[]
  entities: string[]
  action_items: string[]
  confidence: number
}

function heuristicUnderstand(input: string): UnderstandingResult {
  const text = normalizeWhitespace(input)
  const lower = text.toLowerCase()
  const category = lower.includes('http') ? 'link' : lower.includes('pdf') ? 'document' : text.length > 180 ? 'note' : 'snippet'
  const tags = Array.from(new Set(text.split(/[^\p{L}\p{N}_-]+/u).filter(Boolean).filter((t) => t.length >= 2).slice(0, 6)))
  return {
    title: truncate(text || '未命名条目', 32),
    tldr: truncate(text || '空内容', 48),
    summary: truncate(text || '空内容', 320),
    category,
    tags,
    entities: tags.slice(0, 3),
    action_items: [],
    confidence: 0.35
  }
}

async function requestJson(path: string, body: unknown) {
  const provider = await resolveProviderConfig()
  if (!provider.apiKey || !provider.baseUrl) return null

  const response = await fetch(`${provider.baseUrl}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${provider.apiKey}`
    },
    body: JSON.stringify(body)
  })

  if (!response.ok) {
    const text = await response.text().catch(() => '')
    console.error('LLM request failed', response.status, text)
    return null
  }

  return response.json()
}

export async function testProviderConnection() {
  const provider = await resolveProviderConfig()
  if (!provider.apiKey || !provider.baseUrl || !provider.chatModel) {
    return { ok: false, reason: 'Provider config incomplete' }
  }

  const response = await requestJson('/chat/completions', {
    model: provider.chatModel,
    temperature: 0,
    messages: [{ role: 'user', content: 'Reply with OK only.' }]
  }) as { choices?: Array<{ message?: { content?: string } }> } | null

  return {
    ok: Boolean(response?.choices?.[0]?.message?.content),
    model: provider.chatModel,
    output: response?.choices?.[0]?.message?.content || ''
  }
}

export async function understandContent(input: string): Promise<UnderstandingResult> {
  const provider = await resolveProviderConfig()
  if (!provider.apiKey) return heuristicUnderstand(input)

  const prompt = `你是 Terry。任务：对用户转发来的资料做极简整理，禁止啰嗦。返回 JSON，字段为 title,tldr,summary,category,tags,entities,action_items,confidence。TL;DR 不超过 40 字。输入：${input}`
  const data = await requestJson('/chat/completions', {
    model: provider.chatModel,
    temperature: 0.2,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: '你是一个克制、简洁的资料整理助手。' },
      { role: 'user', content: prompt }
    ]
  }) as { choices?: Array<{ message?: { content?: string } }> } | null

  const content = data?.choices?.[0]?.message?.content
  if (!content) return heuristicUnderstand(input)

  try {
    const parsed = JSON.parse(content) as Partial<UnderstandingResult>
    return {
      title: truncate(parsed.title || '未命名条目', 32),
      tldr: truncate(parsed.tldr || parsed.summary || '已收录', 48),
      summary: truncate(parsed.summary || input, 320),
      category: parsed.category || 'snippet',
      tags: Array.isArray(parsed.tags) ? parsed.tags.slice(0, 8) : [],
      entities: Array.isArray(parsed.entities) ? parsed.entities.slice(0, 8) : [],
      action_items: Array.isArray(parsed.action_items) ? parsed.action_items.slice(0, 8) : [],
      confidence: typeof parsed.confidence === 'number' ? parsed.confidence : 0.6
    }
  } catch {
    return heuristicUnderstand(input)
  }
}

export async function createEmbedding(input: string): Promise<number[] | null> {
  const provider = await resolveProviderConfig()
  if (!provider.apiKey || !provider.embeddingModel) return null
  if (!(await providerSupportsEmbeddings())) return null

  const data = await requestJson('/embeddings', {
    model: provider.embeddingModel,
    input
  }) as { data?: Array<{ embedding?: number[] }> } | null

  return data?.data?.[0]?.embedding ?? null
}

export async function callChatText(messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>, options?: { temperature?: number }) {
  const provider = await resolveProviderConfig()
  if (!provider.apiKey) return ''
  const data = await requestJson('/chat/completions', {
    model: provider.chatModel,
    temperature: options?.temperature ?? 0.2,
    messages
  }) as { choices?: Array<{ message?: { content?: string } }> } | null
  return data?.choices?.[0]?.message?.content || ''
}
