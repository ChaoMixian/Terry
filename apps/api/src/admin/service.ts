import { prisma } from '../shared/prisma.js'

export async function getSystemStatus() {
  const [itemsToday, failedJobs, recentItems] = await Promise.all([
    prisma.sourceItem.count({ where: { receivedAt: { gte: new Date(new Date().setHours(0, 0, 0, 0)) } } }),
    prisma.job.count({ where: { status: 'failed' } }),
    prisma.sourceItem.findMany({ orderBy: { receivedAt: 'desc' }, take: 10, include: { note: true } })
  ])

  return { todayIngested: itemsToday, failedJobs, recentItems }
}

export async function listAuditLogs() {
  return prisma.adminAuditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 100 })
}

export async function logAudit(action: string, targetType: string, targetId?: string, detail?: unknown) {
  await prisma.adminAuditLog.create({ data: { action, targetType, targetId, detail: detail as never } })
}
