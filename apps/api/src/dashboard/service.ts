import { prisma } from '../shared/prisma.js'
import { getProviderSettingsFromScopedKeys } from '../settings/service.js'
import { wechatService } from '../wechat/service.js'

export async function getAdminDashboard() {
  const [itemsTotal, todayItems, failedJobs, recentItems, categories, provider, memories, jobs, audits] = await Promise.all([
    prisma.sourceItem.count(),
    prisma.sourceItem.count({ where: { receivedAt: { gte: new Date(new Date().setHours(0, 0, 0, 0)) } } }),
    prisma.job.count({ where: { status: 'failed' } }),
    prisma.sourceItem.findMany({ orderBy: { receivedAt: 'desc' }, take: 12, include: { note: true, assets: true } }),
    prisma.knowledgeNote.groupBy({ by: ['category'], _count: { category: true } }),
    getProviderSettingsFromScopedKeys(),
    prisma.userProfile.findMany({ orderBy: { updatedAt: 'desc' }, take: 10 }),
    prisma.job.findMany({ orderBy: { updatedAt: 'desc' }, take: 20 }),
    prisma.adminAuditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 20 })
  ])

  return {
    metrics: {
      itemsTotal,
      todayItems,
      failedJobs,
      connectedWechat: wechatService.getStatus().state
    },
    categories: categories.map((item) => ({ name: item.category, count: item._count.category })),
    recentItems,
    provider: {
      provider: provider.provider,
      baseUrl: provider.baseUrl,
      chatModel: provider.chatModel,
      embeddingModel: provider.embeddingModel,
      hasApiKey: Boolean(provider.apiKey)
    },
    memories,
    jobs,
    audits,
    wechat: wechatService.getStatus()
  }
}
