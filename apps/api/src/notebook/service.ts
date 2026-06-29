import { prisma } from '../shared/prisma.js'
import { runSearchAgent } from '../shared/agent.js'

export async function listNotebookSources() {
  return prisma.sourceItem.findMany({
    orderBy: { receivedAt: 'desc' },
    take: 100,
    include: { note: true, assets: true }
  })
}

export async function listNotebookQueries() {
  return prisma.savedQuery.findMany({
    orderBy: { createdAt: 'desc' },
    take: 50
  })
}

export async function runNotebookQuery(query: string, selectedSourceIds?: string[]) {
  const result = await runSearchAgent(query, { sourceIds: selectedSourceIds })
  const saved = await prisma.savedQuery.create({
    data: {
      query,
      answer: result.answer,
      filters: { selectedSourceIds: selectedSourceIds || [], trace: result.agentTrace.map((item) => item.tool) }
    }
  })
  return { ...result, savedQueryId: saved.id }
}

export async function listNotebookCollections() {
  return prisma.savedQuery.findMany({
    where: { query: { startsWith: '[collection]' } },
    orderBy: { createdAt: 'desc' },
    take: 50
  })
}

export async function saveNotebookCollection(name: string, sourceIds: string[], summary?: string) {
  return prisma.savedQuery.create({
    data: {
      query: `[collection] ${name}`,
      answer: summary || '',
      filters: { sourceIds }
    }
  })
}
