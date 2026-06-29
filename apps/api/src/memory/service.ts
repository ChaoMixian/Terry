import { prisma } from '../shared/prisma.js'

export async function listMemory() {
  return prisma.userProfile.findMany({ orderBy: { updatedAt: 'desc' } })
}

export async function updateMemory(id: string, value: string) {
  return prisma.userProfile.update({ where: { id }, data: { value } })
}
