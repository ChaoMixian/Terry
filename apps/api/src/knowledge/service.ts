import { prisma } from '../shared/prisma.js'
import { NotFoundError } from '../shared/errors.js'

export async function listItems(filters?: { q?: string; type?: string; status?: string }) {
  return prisma.sourceItem.findMany({
    where: {
      type: filters?.type as any || undefined,
      processingStatus: filters?.status as any || undefined,
      OR: filters?.q ? [
        { rawText: { contains: filters.q, mode: 'insensitive' } },
        { normalizedText: { contains: filters.q, mode: 'insensitive' } },
        { note: { title: { contains: filters.q, mode: 'insensitive' } } },
        { note: { summary: { contains: filters.q, mode: 'insensitive' } } }
      ] : undefined
    },
    orderBy: { receivedAt: 'desc' },
    include: { assets: true, note: true }
  })
}

export async function getItem(id: string) {
  const item = await prisma.sourceItem.findUnique({
    where: { id },
    include: { assets: true, note: { include: { embeddingDocs: true } } }
  })
  if (!item) throw new NotFoundError('Item not found')
  return item
}

export async function updateItem(id: string, data: { processingStatus?: 'pending' | 'processing' | 'completed' | 'failed'; rawText?: string }) {
  return prisma.sourceItem.update({ where: { id }, data })
}

export async function getNote(id: string) {
  const note = await prisma.knowledgeNote.findUnique({ where: { id }, include: { sourceItem: { include: { assets: true } } } })
  if (!note) throw new NotFoundError('Note not found')
  return note
}

export async function updateNote(id: string, data: Partial<{ title: string; tldr: string; summary: string; category: string; tags: string[]; pinned: boolean; archived: boolean }>) {
  return prisma.knowledgeNote.update({ where: { id }, data })
}
