import { prisma } from '../shared/prisma.js'
import { NotFoundError } from '../shared/errors.js'

export async function listJobs() {
  return prisma.job.findMany({ orderBy: { updatedAt: 'desc' }, take: 100 })
}

export async function retryJob(id: string) {
  const job = await prisma.job.findUnique({ where: { id } })
  if (!job) throw new NotFoundError('Job not found')
  return prisma.job.update({
    where: { id },
    data: {
      status: 'pending',
      attempts: { increment: 1 },
      errorMessage: null
    }
  })
}
