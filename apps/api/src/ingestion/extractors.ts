import * as cheerio from 'cheerio'
import { PDFParse } from 'pdf-parse'
import { readFile } from 'node:fs/promises'

export interface LinkExtractionResult {
  content: string
  title?: string
  method: 'direct_html' | 'discourse_json' | 'jina_reader' | 'failed'
  statusCode?: number
  warnings: string[]
}

function cleanText(input: string) {
  return input.replace(/\s+/g, ' ').trim()
}

function detectChallenge(text: string) {
  const lowered = text.toLowerCase()
  return lowered.includes('enable javascript and cookies to continue')
    || lowered.includes('just a moment')
    || lowered.includes('cloudflare')
    || lowered.includes('captcha')
    || lowered.includes('verification successful. waiting for')
}

async function fetchText(url: string, headers?: Record<string, string>) {
  const res = await fetch(url, {
    redirect: 'follow',
    headers: {
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36',
      'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
      ...headers
    }
  })
  const text = await res.text()
  return { status: res.status, text, contentType: res.headers.get('content-type') || '' }
}

function parseHtmlContent(html: string) {
  const $ = cheerio.load(html)
  $('script,noscript,style').remove()
  const title = cleanText($('title').first().text())
  const description = cleanText($('meta[name="description"]').attr('content') || '')
  const article = cleanText($('article, main, .topic-body, .post, .cooked, .topic-post, body').first().text())
  return {
    title,
    content: [title, description, article.slice(0, 8000)].filter(Boolean).join('\n')
  }
}

function deriveDiscourseJsonUrls(url: string) {
  try {
    const u = new URL(url)
    const path = u.pathname.replace(/\/$/, '')
    const m = path.match(/\/t\/(?:[^/]+\/)?(\d+)(?:\/\d+)?$/)
    if (!m) return []
    const topicId = m[1]
    return [
      `${u.origin}/t/${topicId}.json`,
      `${u.origin}${path}.json`
    ]
  } catch {
    return []
  }
}

async function tryDiscourseJson(url: string): Promise<LinkExtractionResult | null> {
  for (const jsonUrl of deriveDiscourseJsonUrls(url)) {
    try {
      const { status, text, contentType } = await fetchText(jsonUrl, { Accept: 'application/json,text/plain,*/*' })
      if (!contentType.includes('json') || status >= 400) continue
      const data = JSON.parse(text) as any
      const title = cleanText(data.title || '')
      const posts = Array.isArray(data.post_stream?.posts) ? data.post_stream.posts : []
      const extractedPosts = posts.slice(0, 8).map((post: any) => cleanText(cheerio.load(post.cooked || '')('body').text())).filter(Boolean)
      const content = [title, ...extractedPosts].filter(Boolean).join('\n\n').slice(0, 9000)
      if (content) return { content, title, method: 'discourse_json', statusCode: status, warnings: [] }
    } catch {}
  }
  return null
}

async function tryJinaReader(url: string): Promise<LinkExtractionResult | null> {
  try {
    const readerUrl = `https://r.jina.ai/http://${url.replace(/^https?:\/\//, '')}`
    const { status, text } = await fetchText(readerUrl)
    const cleaned = text.trim()
    if (!cleaned || cleaned.length < 80) return null
    if (/Warning: This page maybe requiring CAPTCHA/i.test(cleaned)) {
      return {
        content: cleaned.slice(0, 4000),
        title: '抓取受限',
        method: 'jina_reader',
        statusCode: status,
        warnings: ['目标站点需要验证码或额外验证，阅读器仅返回挑战说明']
      }
    }
    return { content: cleaned.slice(0, 9000), title: cleaned.match(/^Title:\s*(.*)$/m)?.[1]?.trim(), method: 'jina_reader', statusCode: status, warnings: [] }
  } catch {
    return null
  }
}

export async function extractLinkContent(url: string): Promise<LinkExtractionResult> {
  const warnings: string[] = []
  try {
    const { status, text, contentType } = await fetchText(url)
    if (contentType.includes('html')) {
      const parsed = parseHtmlContent(text)
      if (parsed.content && !detectChallenge(parsed.content)) {
        return { content: parsed.content, title: parsed.title, method: 'direct_html', statusCode: status, warnings }
      }
      warnings.push('direct_html_challenge_detected')
    }
  } catch {
    warnings.push('direct_html_failed')
  }

  const discourse = await tryDiscourseJson(url)
  if (discourse) return { ...discourse, warnings: [...warnings, ...discourse.warnings] }

  const jina = await tryJinaReader(url)
  if (jina) return { ...jina, warnings: [...warnings, ...jina.warnings] }

  return {
    content: '',
    title: '抓取失败',
    method: 'failed',
    warnings: [...warnings, 'no_successful_fetch_strategy']
  }
}

export async function extractFileContent(filePath: string, mimeType?: string) {
  try {
    if (mimeType?.includes('pdf') || filePath.toLowerCase().endsWith('.pdf')) {
      const buffer = await readFile(filePath)
      const parser = new PDFParse({ data: buffer })
      const text = await parser.getText()
      await parser.destroy()
      return String(text.text || '').trim().slice(0, 12000)
    }
    if (mimeType?.startsWith('text/') || /\.(txt|md|json|csv|log)$/i.test(filePath)) {
      const buffer = await readFile(filePath)
      return buffer.toString('utf8').slice(0, 12000)
    }
  } catch {
    return ''
  }
  return ''
}

export async function extractImageDescription(filePath: string) {
  return `[image] ${filePath.split('/').pop() ?? 'image'}，当前版本未集成 OCR 引擎，保留占位描述。`
}
