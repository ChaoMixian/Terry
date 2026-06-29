import { retryJob } from '../jobs/service.js'
import { listItems, updateNote } from '../knowledge/service.js'
import { getProviderSettingsFromScopedKeys } from '../settings/service.js'
import { runLibraryAgent } from '../shared/agent.js'

function formatRecent(items: any[]) {
  return items.slice(0, 8).map((item) => {
    const archive = (item.metadata as any)?.archive
    return `${item.id.slice(-6)} | ${archive?.relativeNotePath || item.note?.title || item.rawText || '未命名'} | ${item.type}`
  }).join('\n') || '暂无记录'
}

export async function executeWechatCommand(input: string) {
  const [command, ...rest] = input.trim().split(/\s+/)
  const args = rest.join(' ').trim()

  switch (command) {
    case '/help':
      return {
        handled: true,
        message: [
          '/find 关键词',
          '/recent',
          '/retry <jobId>',
          '/tag <noteId> 标签1,标签2',
          '/pin <noteId>',
          '/archive <noteId>',
          '/provider',
          '/help'
        ].join('\n')
      }
    case '/find': {
      if (!args) return { handled: true, message: '用法：/find 关键词' }
      const result = await runLibraryAgent(args)
      return { handled: true, message: result.answer }
    }
    case '/recent': {
      const items = await listItems()
      return { handled: true, message: formatRecent(items) }
    }
    case '/retry': {
      if (!args) return { handled: true, message: '用法：/retry <jobId>' }
      await retryJob(args)
      return { handled: true, message: '已加入重试' }
    }
    case '/tag': {
      const [noteId, ...tagParts] = rest
      const tags = tagParts.join(' ').split(',').map((x) => x.trim()).filter(Boolean)
      if (!noteId || !tags.length) return { handled: true, message: '用法：/tag <noteId> 标签1,标签2' }
      await updateNote(noteId, { tags })
      return { handled: true, message: `已更新标签：${tags.join(', ')}` }
    }
    case '/pin': {
      if (!args) return { handled: true, message: '用法：/pin <noteId>' }
      await updateNote(args, { pinned: true })
      return { handled: true, message: '已置顶' }
    }
    case '/archive': {
      if (!args) return { handled: true, message: '用法：/archive <noteId>' }
      await updateNote(args, { archived: true })
      return { handled: true, message: '已归档' }
    }
    case '/provider': {
      const provider = await getProviderSettingsFromScopedKeys()
      return {
        handled: true,
        message: `provider=${provider.provider}\nbaseUrl=${provider.baseUrl}\nchat=${provider.chatModel}\nembedding=${provider.embeddingModel}`
      }
    }
    default:
      return { handled: false, message: '' }
  }
}
