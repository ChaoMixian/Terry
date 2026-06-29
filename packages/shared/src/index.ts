export type SourceItemType = 'text' | 'link' | 'image' | 'file' | 'mixed'
export type ProcessingStatus = 'pending' | 'processing' | 'completed' | 'failed'

export interface SystemStatus {
  api: 'ok' | 'degraded'
  database: 'ok' | 'error'
  llm: 'configured' | 'missing'
  wechat: 'connected' | 'disconnected' | 'connecting'
}

export interface SearchCitation {
  noteId: string
  title: string
  tldr: string
  type: SourceItemType
  receivedAt: string
  tags: string[]
}

export interface SearchResponse {
  answer: string
  citations: SearchCitation[]
}
