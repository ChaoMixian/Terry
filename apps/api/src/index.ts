import cookieParser from 'cookie-parser'
import cors from 'cors'
import express from 'express'
import { env } from './shared/config.js'
import { errorHandler } from './shared/http.js'
import { prisma } from './shared/prisma.js'
import { router } from './routes.js'
import { wechatService } from './wechat/service.js'

const app = express()
app.use(cors({ origin: env.CORS_ORIGIN, credentials: true }))
app.use(cookieParser())
app.use(express.json({ limit: '10mb' }))
app.use(express.urlencoded({ extended: true }))
app.use(router)
app.use(errorHandler)

const server = app.listen(env.API_PORT, async () => {
  console.log(`Terry API listening on :${env.API_PORT}`)
  await wechatService.ensureStarted()
})

async function shutdown() {
  server.close()
  await prisma.$disconnect()
}

process.on('SIGINT', () => void shutdown())
process.on('SIGTERM', () => void shutdown())
