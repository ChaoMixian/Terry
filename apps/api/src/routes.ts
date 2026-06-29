import express from 'express'
import multer from 'multer'
import { z } from 'zod'
import { loginAdmin } from './auth/service.js'
import { getSystemStatus, logAudit, listAuditLogs } from './admin/service.js'
import { asyncHandler } from './shared/http.js'
import { requireAdmin, type AuthedRequest } from './shared/middleware.js'
import { ingestItem } from './ingestion/service.js'
import { getItem, getNote, listItems, updateItem, updateNote } from './knowledge/service.js'
import { listJobs, retryJob } from './jobs/service.js'
import { listMemory, updateMemory } from './memory/service.js'
import { searchKnowledge } from './search/service.js'
import { env } from './shared/config.js'
import { prisma } from './shared/prisma.js'
import { wechatService } from './wechat/service.js'
import { getAdminDashboard } from './dashboard/service.js'
import { getProviderSettingsFromScopedKeys, upsertProviderSettings } from './settings/service.js'
import { testProviderConnection } from './shared/llm.js'
import { listNotebookCollections, listNotebookQueries, listNotebookSources, runNotebookQuery, saveNotebookCollection } from './notebook/service.js'
import { listLibraryTree, readLibraryTextFile, rebuildLibraryIndex, searchLibraryFilesystem } from './library/service.js'

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } })
export const router = express.Router()

router.get('/health', (_req, res) => {
  res.json({ status: 'ok' })
})

router.get('/ready', asyncHandler(async (_req, res) => {
  await prisma.$queryRaw`SELECT 1`
  const provider = await getProviderSettingsFromScopedKeys()
  res.json({
    status: 'ok',
    checks: {
      database: 'ok',
      llm: provider.apiKey || env.OPENAI_API_KEY ? 'configured' : 'missing',
      wechat: wechatService.getStatus().state
    }
  })
}))

router.post('/api/auth/login', asyncHandler(async (req, res) => {
  const schema = z.object({ username: z.string(), password: z.string() })
  const { username, password } = schema.parse(req.body)
  const result = await loginAdmin(username, password)
  res.cookie('terry_token', result.token, { httpOnly: true, sameSite: 'lax', secure: env.NODE_ENV === 'production' })
  res.json({ token: result.token })
}))

router.use('/api', requireAdmin)

router.get('/api/system/status', asyncHandler(async (_req, res) => {
  const dashboard = await getSystemStatus()
  const provider = await getProviderSettingsFromScopedKeys()
  res.json({
    system: {
      api: 'ok',
      database: 'ok',
      llm: provider.apiKey || env.OPENAI_API_KEY ? 'configured' : 'missing',
      wechat: wechatService.getStatus().state
    },
    dashboard
  })
}))

router.get('/api/admin/dashboard', asyncHandler(async (_req, res) => {
  res.json(await getAdminDashboard())
}))

router.get('/api/admin/provider', asyncHandler(async (_req, res) => {
  res.json(await getProviderSettingsFromScopedKeys())
}))

router.put('/api/admin/provider', asyncHandler(async (req: AuthedRequest, res) => {
  const schema = z.object({
    provider: z.string().min(1),
    baseUrl: z.string().url(),
    apiKey: z.string().min(1),
    chatModel: z.string().min(1),
    embeddingModel: z.string().min(1)
  })
  const saved = await upsertProviderSettings(schema.parse(req.body))
  await logAudit('provider.update', 'llm_provider', undefined, { by: req.admin?.username, provider: saved.provider, baseUrl: saved.baseUrl, chatModel: saved.chatModel, embeddingModel: saved.embeddingModel })
  res.json(saved)
}))

router.post('/api/admin/provider/test', asyncHandler(async (_req, res) => {
  res.json(await testProviderConnection())
}))

router.get('/api/admin/audits', asyncHandler(async (_req, res) => {
  res.json(await listAuditLogs())
}))

router.get('/api/wechat/status', asyncHandler(async (_req, res) => {
  res.json(wechatService.getStatus())
}))

router.post('/api/wechat/reconnect', asyncHandler(async (req: AuthedRequest, res) => {
  await wechatService.reconnect()
  await logAudit('wechat.reconnect', 'wechat', undefined, { by: req.admin?.username })
  res.json({ ok: true })
}))

router.get('/api/items', asyncHandler(async (req, res) => {
  const schema = z.object({ q: z.string().optional(), type: z.string().optional(), status: z.string().optional() })
  const query = schema.parse(req.query)
  res.json(await listItems(query))
}))

router.get('/api/items/:id', asyncHandler(async (req, res) => {
  res.json(await getItem(req.params.id as string))
}))

router.post('/api/items', upload.single('file'), asyncHandler(async (req: AuthedRequest, res) => {
  const file = req.file ? { originalName: req.file.originalname, mimeType: req.file.mimetype, buffer: req.file.buffer } : undefined
  const result = await ingestItem({ text: req.body.text, file, sourceChatId: 'web-admin' })
  await logAudit('item.create', 'source_item', result.sourceItem.id, { by: req.admin?.username })
  res.status(201).json(result)
}))

router.patch('/api/items/:id', asyncHandler(async (req: AuthedRequest, res) => {
  const schema = z.object({ processingStatus: z.enum(['pending', 'processing', 'completed', 'failed']).optional(), rawText: z.string().optional() })
  const item = await updateItem(req.params.id as string, schema.parse(req.body))
  await logAudit('item.update', 'source_item', item.id, { by: req.admin?.username })
  res.json(item)
}))

router.post('/api/search/query', asyncHandler(async (req, res) => {
  const schema = z.object({ query: z.string().min(1) })
  res.json(await searchKnowledge(schema.parse(req.body).query))
}))

router.get('/api/notebook/sources', asyncHandler(async (_req, res) => {
  res.json(await listNotebookSources())
}))

router.get('/api/notebook/queries', asyncHandler(async (_req, res) => {
  res.json(await listNotebookQueries())
}))

router.get('/api/notebook/collections', asyncHandler(async (_req, res) => {
  res.json(await listNotebookCollections())
}))

router.post('/api/notebook/query', asyncHandler(async (req, res) => {
  const schema = z.object({ query: z.string().min(1), sourceIds: z.array(z.string()).optional() })
  const payload = schema.parse(req.body)
  res.json(await runNotebookQuery(payload.query, payload.sourceIds))
}))

router.post('/api/notebook/collections', asyncHandler(async (req, res) => {
  const schema = z.object({ name: z.string().min(1), sourceIds: z.array(z.string()).min(1), summary: z.string().optional() })
  const payload = schema.parse(req.body)
  res.json(await saveNotebookCollection(payload.name, payload.sourceIds, payload.summary))
}))


router.get('/api/library/tree', asyncHandler(async (req, res) => {
  const schema = z.object({ path: z.string().optional() })
  const query = schema.parse(req.query)
  res.json(await listLibraryTree(query.path || ''))
}))

router.get('/api/library/file', asyncHandler(async (req, res) => {
  const schema = z.object({ path: z.string().min(1) })
  const query = schema.parse(req.query)
  res.json(await readLibraryTextFile(query.path))
}))

router.get('/api/library/search', asyncHandler(async (req, res) => {
  const schema = z.object({ q: z.string().min(1) })
  const query = schema.parse(req.query)
  res.json(await searchLibraryFilesystem(query.q))
}))

router.post('/api/library/reindex', asyncHandler(async (_req, res) => {
  res.json(await rebuildLibraryIndex())
}))

router.get('/api/notes/:id', asyncHandler(async (req, res) => {
  res.json(await getNote(req.params.id as string))
}))

router.patch('/api/notes/:id', asyncHandler(async (req: AuthedRequest, res) => {
  const schema = z.object({
    title: z.string().optional(),
    tldr: z.string().optional(),
    summary: z.string().optional(),
    category: z.string().optional(),
    tags: z.array(z.string()).optional(),
    pinned: z.boolean().optional(),
    archived: z.boolean().optional()
  })
  const note = await updateNote(req.params.id as string, schema.parse(req.body))
  await logAudit('note.update', 'note', note.id, { by: req.admin?.username })
  res.json(note)
}))

router.get('/api/memory', asyncHandler(async (_req, res) => {
  res.json(await listMemory())
}))

router.patch('/api/memory/:id', asyncHandler(async (req: AuthedRequest, res) => {
  const schema = z.object({ value: z.string() })
  const memory = await updateMemory(req.params.id as string, schema.parse(req.body).value)
  await logAudit('memory.update', 'memory', memory.id, { by: req.admin?.username })
  res.json(memory)
}))

router.get('/api/jobs', asyncHandler(async (_req, res) => {
  res.json(await listJobs())
}))

router.post('/api/jobs/:id/retry', asyncHandler(async (req: AuthedRequest, res) => {
  const job = await retryJob(req.params.id as string)
  await logAudit('job.retry', 'job', job.id, { by: req.admin?.username })
  res.json(job)
}))
