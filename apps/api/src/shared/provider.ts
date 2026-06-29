import { env } from './config.js'
import { getProviderSettingsFromScopedKeys } from '../settings/service.js'

export interface ResolvedProviderConfig {
  provider: string
  baseUrl: string
  apiKey: string
  chatModel: string
  embeddingModel: string
}

export async function resolveProviderConfig(): Promise<ResolvedProviderConfig> {
  const saved = await getProviderSettingsFromScopedKeys()
  return {
    provider: saved.provider || 'openai-compatible',
    baseUrl: saved.baseUrl || env.OPENAI_BASE_URL,
    apiKey: saved.apiKey || env.OPENAI_API_KEY,
    chatModel: saved.chatModel || env.OPENAI_MODEL,
    embeddingModel: saved.embeddingModel || env.EMBEDDING_MODEL
  }
}

export async function providerSupportsEmbeddings() {
  const provider = await resolveProviderConfig()
  if (provider.provider === 'deepseek') return false
  if (!provider.embeddingModel) return false
  return true
}
