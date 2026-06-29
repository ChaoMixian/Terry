import { Prisma } from '@prisma/client'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { nanoid } from 'nanoid'
import { prisma } from '../shared/prisma.js'
import { env } from '../shared/config.js'
import { createEmbedding } from '../shared/llm.js'
import { isLikelyUrl, normalizeWhitespace, sha256 } from '../shared/utils.js'
import { archiveKnowledgeItem, rebuildLibraryIndex } from '../library/service.js'
import { runIngestionAgent } from './agent.js'

export type TerrySourceItemType = 'text' | 'link' | 'image' | 'file' | 'mixed'
export interface IngestInput {
  sourceMessageId?: string
  sourceChatId?: string
  text?: string
  type?: TerrySourceItemType
  file?: {
    originalName: string
    mimeType?: string
    buffer: Buffer
  }
}

function detectType(input: IngestInput): TerrySourceItemType {
  if (input.file?.mimeType?.startsWith('image/')) return 'image'
  if (input.file) return 'file'
  if (input.text && isLikelyUrl(input.text.trim())) return 'link'
  return 'text'
}

function buildNormalizedText(input: IngestInput) {
  const parts: string[] = []
  if (input.text) parts.push(normalizeWhitespace(input.text))
  if (input.file?.originalName) parts.push(`文件: ${input.file.originalName}`)
  return parts.join('\n').trim()
}

async function saveFile(file: NonNullable<IngestInput['file']>) {
  await mkdir(env.ASSET_STORAGE_DIR, { recursive: true })
  const id = nanoid()
  const filePath = path.join(env.ASSET_STORAGE_DIR, `${id}-${file.originalName}`)
  await writeFile(filePath, file.buffer)
  return {
    storagePath: filePath,
    sha: sha256(file.buffer),
    size: file.buffer.byteLength
  }
}

export async function ingestItem(input: IngestInput) {
  const type = input.type ?? detectType(input)
  const normalizedText = buildNormalizedText(input)
  const contentHash = sha256(normalizedText || input.file?.buffer || '')

  const duplicate = await prisma.sourceItem.findFirst({
    where: {
      OR: [
        input.sourceMessageId ? { sourceMessageId: input.sourceMessageId } : undefined,
        { contentHash }
      ].filter(Boolean) as any
    },
    include: { note: true }
  })

  if (duplicate?.note) return { duplicate: true, sourceItem: duplicate, note: duplicate.note }

  const sourceItem = await prisma.sourceItem.create({
    data: {
      sourceMessageId: input.sourceMessageId,
      sourceChatId: input.sourceChatId,
      type,
      rawText: input.text,
      normalizedText,
      contentHash,
      url: input.text && isLikelyUrl(input.text.trim()) ? input.text.trim() : undefined,
      processingStatus: 'processing',
      metadata: input.file ? { fileName: input.file.originalName, mimeType: input.file.mimeType } : undefined
    }
  })

  let assetId: string | undefined
  let savedPath: string | undefined
  let savedSha: string | undefined
  let savedSize: number | undefined
  if (input.file) {
    const saved = await saveFile(input.file)
    savedPath = saved.storagePath
    savedSha = saved.sha
    savedSize = saved.size
    const asset = await prisma.asset.create({
      data: {
        sourceItemId: sourceItem.id,
        fileName: input.file.originalName,
        storagePath: saved.storagePath,
        mimeType: input.file.mimeType,
        sizeBytes: saved.size,
        sha256: saved.sha,
        previewText: normalizedText.slice(0, 160)
      }
    })
    assetId = asset.id
  }

  const agent = await runIngestionAgent({
    text: input.text,
    type,
    asset: input.file && savedPath ? {
      originalName: input.file.originalName,
      mimeType: input.file.mimeType,
      storagePath: savedPath,
      sizeBytes: savedSize,
      sha256: savedSha
    } : undefined
  })
  const finalText = agent.searchableText || normalizedText || input.file?.originalName || '空内容'
  const agentJson = JSON.parse(JSON.stringify({ framework: agent.framework, trace: agent.toolTrace, extraction: agent.extraction })) as Prisma.InputJsonValue

  const note = await prisma.knowledgeNote.create({
    data: {
      sourceItemId: sourceItem.id,
      title: agent.title,
      tldr: agent.tldr,
      summary: agent.summary,
      category: agent.category,
      tags: agent.tags,
      entities: agent.entities,
      actionItems: agent.action_items,
      confidence: agent.confidence,
      dedupeHint: duplicate ? '可能已存在相似内容' : null
    }
  })

  const archive = await archiveKnowledgeItem({
    sourceItem,
    note,
    normalizedText: finalText,
    rawMarkdown: agent.rawMarkdown,
    assetPath: savedPath,
    originalFileName: input.file?.originalName
  })

  const embeddingInput = [agent.title, agent.summary, agent.tags.join(' '), finalText.slice(0, 3000)].filter(Boolean).join('\n')
  const embedding = await createEmbedding(embeddingInput)

  await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    await tx.embeddingDocument.create({ data: { noteId: note.id, chunkOrder: 0, chunkText: embeddingInput } })
    if (embedding) {
      const vector = `[${embedding.join(',')}]`
      await tx.$executeRawUnsafe('UPDATE "EmbeddingDocument" SET embedding = $1::vector WHERE "noteId" = $2', vector, note.id)
    }
    await tx.sourceItem.update({
      where: { id: sourceItem.id },
      data: {
        normalizedText: finalText.slice(0, 30000),
        processingStatus: 'completed',
        processedAt: new Date(),
        metadata: {
          ...(input.file ? { fileName: input.file.originalName, mimeType: input.file.mimeType } : {}),
          archive,
          agent: agentJson,
          fetch: agent.extraction.linkResult ? {
            method: agent.extraction.linkResult.method,
            warnings: agent.extraction.linkResult.warnings,
            statusCode: agent.extraction.linkResult.statusCode,
            extractedTitle: agent.extraction.linkResult.title
          } : null
        }
      }
    })
    await tx.job.create({
      data: {
        type: 'ingest',
        status: 'completed',
        sourceItemId: sourceItem.id,
        payload: {
          assetId,
          generatedNoteId: note.id,
          extractionPreview: finalText.slice(0, 500),
          fetchMethod: agent.extraction.linkResult?.method || null,
          agentFramework: agent.framework,
          toolTrace: JSON.parse(JSON.stringify(agent.toolTrace)),
          archivePath: archive.relativeNotePath
        }
      }
    })
  })

  await rebuildLibraryIndex()
  return { duplicate: false, sourceItem, note }
}
