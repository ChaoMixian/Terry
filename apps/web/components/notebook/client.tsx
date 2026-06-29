'use client'

import { useMutation, useQuery } from '@tanstack/react-query'
import { FormEvent, useMemo, useState } from 'react'
import { clientApi } from '../../lib/client-api'
import { Card } from '../ui'

export function NotebookWorkspace() {
  const [query, setQuery] = useState('')
  const [collectionName, setCollectionName] = useState('')
  const [selectedSourceIds, setSelectedSourceIds] = useState<string[]>([])

  const sourcesQuery = useQuery({ queryKey: ['notebook-sources'], queryFn: () => clientApi<any[]>('/api/notebook/sources') })
  const queriesQuery = useQuery({ queryKey: ['notebook-queries'], queryFn: () => clientApi<any[]>('/api/notebook/queries') })
  const collectionsQuery = useQuery({ queryKey: ['notebook-collections'], queryFn: () => clientApi<any[]>('/api/notebook/collections') })

  const runQuery = useMutation({
    mutationFn: (payload: { query: string; sourceIds: string[] }) => clientApi<any>('/api/notebook/query', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => queriesQuery.refetch()
  })

  const saveCollection = useMutation({
    mutationFn: (payload: { name: string; sourceIds: string[]; summary?: string }) => clientApi('/api/notebook/collections', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => collectionsQuery.refetch()
  })

  const sources = sourcesQuery.data || []
  const selectedSources = useMemo(() => sources.filter((source) => selectedSourceIds.includes(source.id)), [sources, selectedSourceIds])

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!query.trim()) return
    await runQuery.mutateAsync({ query, sourceIds: selectedSourceIds })
  }

  return (
    <div className="grid" style={{ gap: 16 }}>
      <div className="grid cols-2">
        <Card className="grid">
          <strong>资料集合</strong>
          <div className="scroll">
            <table className="table">
              <thead>
                <tr><th></th><th>标题</th><th>类型</th><th>TL;DR</th></tr>
              </thead>
              <tbody>
                {sources.map((source) => (
                  <tr key={source.id}>
                    <td><input type="checkbox" checked={selectedSourceIds.includes(source.id)} onChange={(e) => setSelectedSourceIds((prev) => e.target.checked ? [...prev, source.id] : prev.filter((id) => id !== source.id))} /></td>
                    <td>{source.note?.title || source.rawText || '未命名'}</td>
                    <td>{source.type}</td>
                    <td>{source.note?.tldr || source.rawText || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="row">
            <input value={collectionName} onChange={(e) => setCollectionName(e.target.value)} placeholder="集合名称" />
            <button type="button" onClick={() => saveCollection.mutate({ name: collectionName || '未命名集合', sourceIds: selectedSourceIds, summary: `sources=${selectedSourceIds.length}` })}>保存集合</button>
          </div>
        </Card>

        <Card className="grid">
          <strong>基于选中资料提问</strong>
          <form onSubmit={onSubmit} className="grid">
            <textarea rows={5} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="例如：基于这些资料，总结出共同主题和下一步待办" />
            <div className="row"><button type="submit">运行 Notebook Query</button><span className="muted">仅对当前选中的资料集合做 Agent 分析。</span></div>
          </form>
          {runQuery.data ? (
            <div className="grid" style={{ gap: 12 }}>
              <Card style={{ background: '#0f172a' }}><strong>回答</strong><div style={{ marginTop: 8 }}>{runQuery.data.answer}</div></Card>
              <Card style={{ background: '#0f172a' }}><strong>引用</strong><div className="list-stack" style={{ marginTop: 12 }}>{(runQuery.data.citations || []).map((citation: any) => <div key={citation.noteId} className="list-item"><div className="row between"><strong>{citation.title}</strong><span className="badge">{citation.type}</span></div><div className="muted">{citation.tldr}</div></div>)}</div></Card>
              <Card style={{ background: '#0f172a' }}><strong>Agent Trace</strong><pre>{JSON.stringify(runQuery.data.agentTrace || [], null, 2)}</pre></Card>
            </div>
          ) : null}
        </Card>
      </div>

      <div className="grid cols-2">
        <Card>
          <strong>已保存集合</strong>
          <div className="list-stack" style={{ marginTop: 16 }}>
            {(collectionsQuery.data || []).map((item: any) => <div key={item.id} className="list-item"><strong>{item.query.replace('[collection] ', '')}</strong><div className="muted">{item.answer || '无摘要'}</div></div>)}
          </div>
        </Card>
        <Card>
          <strong>查询历史</strong>
          <div className="list-stack" style={{ marginTop: 16 }}>
            {(queriesQuery.data || []).map((item: any) => <div key={item.id} className="list-item"><strong>{item.query}</strong><div className="muted">{item.answer}</div></div>)}
          </div>
        </Card>
      </div>

      <Card>
        <strong>当前选中资料</strong>
        <div className="list-stack" style={{ marginTop: 16 }}>
          {selectedSources.length ? selectedSources.map((source) => <div key={source.id} className="list-item"><div className="row between"><strong>{source.note?.title || source.rawText || '未命名'}</strong><span className="badge">{source.type}</span></div><div className="muted">{source.note?.summary || source.rawText || '-'}</div></div>) : <div className="muted">尚未选择资料</div>}
        </div>
      </Card>
    </div>
  )
}
