import { spawn } from 'node:child_process'
import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import tesseractJs from 'tesseract.js'
import { PDFParse } from 'pdf-parse'
import { callChatText } from '../shared/llm.js'
import { truncate } from '../shared/utils.js'
import { extractLinkContent } from './extractors.js'

export interface TerryIngestionAsset {
  originalName: string
  mimeType?: string
  storagePath: string
  sizeBytes?: number
  sha256?: string
}

export interface IngestionToolTraceItem {
  tool: string
  input: unknown
  output: string
}

function truncateOutput(input: unknown, max = 12000) {
  const text = typeof input === 'string' ? input : JSON.stringify(input, null, 2)
  return truncate(text || '', max)
}

async function runReadOnlyCommand(command: string, args: string[], timeoutMs = 12000) {
  return await new Promise<{ ok: boolean; stdout: string; stderr: string }>((resolve) => {
    const child = spawn(command, args)
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      resolve({ ok: false, stdout: '', stderr: 'timeout' })
    }, timeoutMs)
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (chunk) => { stdout += String(chunk) })
    child.stderr.on('data', (chunk) => { stderr += String(chunk) })
    child.on('error', (error) => {
      clearTimeout(timer)
      resolve({ ok: false, stdout, stderr: error.message })
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      resolve({ ok: code === 0, stdout, stderr })
    })
  })
}

export async function inspectFileMetadata(filePath: string) {
  const info = await stat(filePath)
  const fileCmd = await runReadOnlyCommand('file', ['-b', filePath]).catch(() => ({ ok: false, stdout: '', stderr: '' }))
  const exif = await runReadOnlyCommand('exiftool', ['-json', filePath]).catch(() => ({ ok: false, stdout: '', stderr: '' }))
  return {
    path: filePath,
    fileName: path.basename(filePath),
    sizeBytes: info.size,
    mtime: info.mtime.toISOString(),
    kind: fileCmd.stdout.trim(),
    exif: exif.stdout.trim().slice(0, 8000)
  }
}

export async function parsePdfFile(filePath: string, maxChars = 20000) {
  const pdftotext = await runReadOnlyCommand('pdftotext', ['-layout', filePath, '-'], 20000).catch(() => ({ ok: false, stdout: '', stderr: '' }))
  if (pdftotext.ok && pdftotext.stdout.trim()) {
    return {
      method: 'pdftotext',
      text: truncateOutput(pdftotext.stdout.trim(), maxChars),
      warnings: [] as string[]
    }
  }

  try {
    const buffer = await readFile(filePath)
    const parser = new PDFParse({ data: buffer })
    const text = await parser.getText()
    await parser.destroy()
    return {
      method: 'pdf-parse',
      text: truncateOutput(String(text.text || '').trim(), maxChars),
      warnings: pdftotext.stderr ? [`pdftotext_failed: ${pdftotext.stderr.slice(0, 160)}`] : []
    }
  } catch (error) {
    return {
      method: 'failed',
      text: '',
      warnings: [error instanceof Error ? error.message : String(error)]
    }
  }
}

export async function parseTextLikeFile(filePath: string, maxChars = 20000) {
  const buffer = await readFile(filePath)
  return { method: 'raw_text', text: truncateOutput(buffer.toString('utf8'), maxChars), warnings: [] as string[] }
}

async function ocrWithTesseractJs(filePath: string, maxChars = 8000) {
  try {
    const result = await tesseractJs.recognize(filePath, 'eng+chi_sim')
    const text = result.data.text?.trim() || ''
    if (!text) return null
    return { method: 'tesseract.js', text: truncateOutput(text, maxChars), warnings: ['native_tesseract_unavailable_used_tesseract_js'] as string[] }
  } catch (error) {
    return { method: 'tesseract.js_failed', text: '', warnings: [error instanceof Error ? error.message.slice(0, 180) : String(error).slice(0, 180)] }
  }
}

export async function ocrImageFile(filePath: string, maxChars = 8000) {
  const native = await runReadOnlyCommand('tesseract', [filePath, 'stdout', '-l', 'chi_sim+eng'], 30000).catch(() => ({ ok: false, stdout: '', stderr: '' }))
  if (native.ok && native.stdout.trim()) {
    return { method: 'tesseract-native', text: truncateOutput(native.stdout.trim(), maxChars), warnings: [] as string[] }
  }

  const jsOcr = await ocrWithTesseractJs(filePath, maxChars)
  if (jsOcr?.text) return jsOcr

  const metadata = await inspectFileMetadata(filePath).catch((error) => ({ error: error instanceof Error ? error.message : String(error) }))
  const visual = await callChatText([
    { role: 'system', content: '你是 Terry 的图片入库工具。OCR 引擎没有读出文字时，只能基于文件名和元数据生成保守描述。不要编造图片内容。' },
    { role: 'user', content: `图片路径：${filePath}
元数据：${JSON.stringify(metadata, null, 2)}
OCR失败：native=${native.stderr || 'not available'}; js=${JSON.stringify(jsOcr?.warnings || [])}
请输出：OCR未读出文字、文件线索、后续检索关键词。` }
  ], { temperature: 0.1 })
  return {
    method: 'metadata_fallback_after_ocr_failed',
    text: truncateOutput(visual || `[image] ${path.basename(filePath)}，OCR 未读出文字，已保留文件和元数据。`, maxChars),
    warnings: ['native_tesseract_failed', ...(jsOcr?.warnings || [])]
  }
}

export async function fetchWebContent(url: string) {
  return extractLinkContent(url)
}

export async function extractAssetContent(asset: TerryIngestionAsset) {
  const lower = asset.originalName.toLowerCase()
  const mime = asset.mimeType || ''
  if (mime.includes('pdf') || lower.endsWith('.pdf')) return { kind: 'pdf', ...(await parsePdfFile(asset.storagePath)) }
  if (mime.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp|tiff?)$/i.test(lower)) return { kind: 'image', ...(await ocrImageFile(asset.storagePath)) }
  if (mime.startsWith('text/') || /\.(txt|md|json|csv|log|yaml|yml|xml|html|htm|js|ts|py|java|kt|swift|go|rs|c|cpp|h)$/i.test(lower)) return { kind: 'text', ...(await parseTextLikeFile(asset.storagePath)) }
  if (/\.(docx?|rtf)$/i.test(lower)) return { kind: 'document', method: 'metadata_only', text: JSON.stringify(await inspectFileMetadata(asset.storagePath), null, 2), warnings: ['office_text_extraction_not_configured'] }
  return { kind: 'binary', method: 'metadata_only', text: JSON.stringify(await inspectFileMetadata(asset.storagePath), null, 2), warnings: ['unsupported_binary_content_extraction'] }
}

export function formatToolTrace(trace: IngestionToolTraceItem[]) {
  return trace.map((item) => `## ${item.tool}\ninput=${JSON.stringify(item.input)}\n${item.output}`).join('\n\n')
}

export function compactToolOutput(input: unknown, max = 4000) {
  return truncateOutput(input, max)
}
