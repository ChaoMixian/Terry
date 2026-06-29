import { prisma } from '../shared/prisma.js'

export interface ProviderConfigInput {
  provider: string
  baseUrl: string
  apiKey: string
  chatModel: string
  embeddingModel: string
}

const SETTINGS_SCOPE = 'llm'

export async function getProviderSettings() {
  const rows = await prisma.userProfile.findMany({
    where: { scope: SETTINGS_SCOPE },
    orderBy: { key: 'asc' }
  })

  const map = Object.fromEntries(rows.map((row) => [row.key, row.value]))
  return {
    provider: map['provider'] || 'openai-compatible',
    baseUrl: map['baseUrl'] || '',
    apiKey: map['apiKey'] || '',
    chatModel: map['chatModel'] || '',
    embeddingModel: map['embeddingModel'] || ''
  }
}

export async function upsertProviderSettings(input: ProviderConfigInput) {
  const entries = {
    provider: input.provider,
    baseUrl: input.baseUrl,
    apiKey: input.apiKey,
    chatModel: input.chatModel,
    embeddingModel: input.embeddingModel
  }

  await Promise.all(
    Object.entries(entries).map(([key, value]) =>
      prisma.userProfile.upsert({
        where: { key: `llm.${key}` },
        update: { value, scope: SETTINGS_SCOPE },
        create: { key: `llm.${key}`, value, scope: SETTINGS_SCOPE }
      })
    )
  )

  return getProviderSettingsFromScopedKeys()
}

export async function getProviderSettingsFromScopedKeys() {
  const rows = await prisma.userProfile.findMany({ where: { scope: SETTINGS_SCOPE } })
  const map = Object.fromEntries(rows.map((row) => [row.key, row.value]))
  return {
    provider: map['llm.provider'] || 'openai-compatible',
    baseUrl: map['llm.baseUrl'] || '',
    apiKey: map['llm.apiKey'] || '',
    chatModel: map['llm.chatModel'] || '',
    embeddingModel: map['llm.embeddingModel'] || ''
  }
}
