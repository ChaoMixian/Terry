import { prisma } from '../shared/prisma.js'

const SENSITIVE_MEMORY_KEY = /(^llm\.|api.?key|token|secret|password|provider|baseurl|model)/i

export async function listMemory() {
  return prisma.userProfile.findMany({
    where: {
      scope: { not: 'llm' },
      NOT: [
        { key: { startsWith: 'llm.' } },
        { key: { contains: 'apiKey', mode: 'insensitive' } },
        { key: { contains: 'token', mode: 'insensitive' } },
        { key: { contains: 'secret', mode: 'insensitive' } },
        { key: { contains: 'password', mode: 'insensitive' } }
      ]
    },
    orderBy: { updatedAt: 'desc' }
  }).then((rows) => rows.filter((row) => !SENSITIVE_MEMORY_KEY.test(row.key)))
}

export async function updateMemory(id: string, value: string) {
  return prisma.userProfile.update({ where: { id }, data: { value } })
}
