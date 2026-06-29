import crypto from 'node:crypto'

export function sha256(content: Buffer | string) {
  return crypto.createHash('sha256').update(content).digest('hex')
}

export function normalizeWhitespace(input: string) {
  return input.replace(/\s+/g, ' ').trim()
}

export function isLikelyUrl(input: string) {
  try {
    const url = new URL(input)
    return ['http:', 'https:'].includes(url.protocol)
  } catch {
    return false
  }
}

export function truncate(input: string, length = 120) {
  return input.length <= length ? input : `${input.slice(0, length - 1)}…`
}
