export interface SearchCitation {
  noteId: string
  title: string
  tldr: string
  type: string
  receivedAt: string
  tags: string[]
}

export interface SearchResult {
  answer: string
  citations: SearchCitation[]
  agentTrace?: Array<{ tool: string; content: string }>
}
