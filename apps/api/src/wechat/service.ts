import { WeChatBot, type IncomingMessage } from '@wechatbot/wechatbot'
import { env } from '../shared/config.js'
import { ingestItem } from '../ingestion/service.js'
import { executeWechatCommand } from '../commands/service.js'

export type WechatState = 'connected' | 'disconnected' | 'connecting'

class TerryWechatService {
  private bot: WeChatBot | null = null
  private state: WechatState = 'disconnected'
  private qrUrl: string | null = null
  private lastError: string | null = null
  private started = false

  async ensureStarted() {
    if (this.started) return
    this.started = true
    this.state = 'connecting'

    this.bot = new WeChatBot({
      storage: 'file',
      storageDir: env.WECHATBOT_STORAGE_DIR,
      logLevel: 'info',
      loginCallbacks: {
        onQrUrl: (url) => {
          this.qrUrl = url
          this.state = 'connecting'
        },
        onScanned: () => {
          this.state = 'connecting'
        }
      }
    })

    this.bot.on('login', () => {
      this.state = 'connected'
      this.lastError = null
    })
    this.bot.on('session:expired', () => {
      this.state = 'disconnected'
    })
    this.bot.on('error', (error) => {
      this.lastError = error instanceof Error ? error.message : String(error)
      this.state = 'disconnected'
    })

    this.bot.onMessage(async (msg) => {
      await this.handleMessage(msg)
    })

    try {
      await this.bot.run()
      this.state = 'connected'
    } catch (error) {
      this.lastError = error instanceof Error ? error.message : String(error)
      this.state = 'disconnected'
    }
  }

  async reconnect() {
    this.started = false
    if (this.bot) {
      try {
        await this.bot.stop()
      } catch {}
      this.bot = null
    }
    await this.ensureStarted()
  }

  getStatus() {
    return {
      state: this.state,
      qrUrl: this.qrUrl,
      lastError: this.lastError,
      running: this.bot?.isRunning ?? false
    }
  }

  private async handleMessage(msg: IncomingMessage) {
    if (!this.bot) return
    const text = msg.text?.trim() || ''

    if (text.startsWith('/')) {
      const commandResult = await executeWechatCommand(text)
      if (commandResult.handled) {
        await this.bot.reply(msg, commandResult.message)
        return
      }
    }

    const file = await this.extractFile(msg)
    const result = await ingestItem({
      sourceMessageId: undefined,
      sourceChatId: msg.userId,
      text,
      file
    })

    if (result.duplicate) {
      await this.bot.reply(msg, `可能已存在：${result.note.title}`)
      return
    }

    await this.bot.reply(msg, `已收录：${result.note.title} / TL;DR: ${result.note.tldr}`)
  }

  private async extractFile(msg: IncomingMessage): Promise<{ originalName: string; mimeType?: string; buffer: Buffer } | undefined> {
    if (!this.bot) return undefined
    if (msg.type === 'image' || msg.type === 'file' || msg.type === 'video') {
      const downloaded = await this.bot.download(msg)
      if (!downloaded) return undefined
      return {
        originalName: downloaded.fileName || `${msg.type}-${Date.now()}`,
        mimeType: downloaded.type === 'image' ? 'image/*' : downloaded.type === 'video' ? 'video/*' : downloaded.type === 'voice' ? 'audio/*' : 'application/octet-stream',
        buffer: Buffer.from(downloaded.data)
      }
    }
    return undefined
  }
}

export const wechatService = new TerryWechatService()
