'use client'

import { useMutation, useQuery } from '@tanstack/react-query'
import { FormEvent, useMemo, useState } from 'react'
import { clientApi } from '../lib/client-api'
import type { SearchResult } from '../lib/types'
import { Card } from './ui'

export function NotebookClient({ initialItems, adminMode = false }: { initialItems: any[]; adminMode?: boolean }) {
  const [query, setQuery] = useState('')
  const [uploadText, setUploadText] = useState('')
  const [selectedNote, setSelectedNote] = useState<any | null>(initialItems[0]?.note ?? null)
  const [editPayload, setEditPayload] = useState({ title: initialItems[0]?.note?.title || '', tldr: initialItems[0]?.note?.tldr || '', tags: (initialItems[0]?.note?.tags || []).join(', ') })

  const itemsQuery = useQuery({ queryKey: ['items'], queryFn: () => clientApi<any[]>('/api/items') })
  const searchMutation = useMutation({ mutationFn: (payload: { query: string }) => clientApi<SearchResult>('/api/search/query', { method: 'POST', body: JSON.stringify(payload) }) })
  const uploadMutation = useMutation({
    mutationFn: async (payload: { text: string; file?: File | null }) => {
      const form = new FormData()
      form.append('text', payload.text)
      if (payload.file) form.append('file', payload.file)
      return clientApi('/api/items', { method: 'POST', body: form }, true)
    },
    onSuccess: () => itemsQuery.refetch()
  })
  const noteMutation = useMutation({
    mutationFn: (payload: { id: string; title: string; tldr: string; tags: string[] }) => clientApi(`/api/notes/${payload.id}`, { method: 'PATCH', body: JSON.stringify({ title: payload.title, tldr: payload.tldr, tags: payload.tags }) }),
    onSuccess: () => itemsQuery.refetch()
  })

  const items = itemsQuery.data || initialItems
  const selected = useMemo(() => items.find((item) => item.note?.id === selectedNote?.id)?.note || selectedNote, [items, selectedNote])

  async function onSearch(e: FormEvent) {
    e.preventDefault()
    if (!query.trim()) return
    await searchMutation.mutateAsync({ query })
  }

  async function onUpload(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const file = form.get('file')
    await uploadMutation.mutateAsync({ text: String(form.get('text') || ''), file: file instanceof File && file.size ? file : null })
    setUploadText('')
    e.currentTarget.reset()
  }

  function bindSelected(note: any) {
    setSelectedNote(note)
    setEditPayload({ title: note?.title || '', tldr: note?.tldr || '', tags: (note?.tags || []).join(', ') })
  }

  return (
    <div className="grid" style={{ gap: 16 }}>
      <div className="grid cols-2">
        <Card className="grid">
          <strong>Agent 检索</strong>
          <form onSubmit={onSearch} className="grid">
            <textarea rows={4} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="例如：总结一下我最近存的 AI agent 相关文章" />
            <div className="row"><button type="submit">执行检索</button><span className="muted">LLM 会结合知识库检索、用户记忆和沙箱分析。</span></div>
          </form>
          {searchMutation.data ? (
            <div className="grid" style={{ gap: 12 }}>
              <Card className="grid" style={{ background: '#0f172a' }}>
                <strong>回答</strong>
                <div>{searchMutation.data.answer}</div>
              </Card>
              <Card className="grid" style={{ background: '#0f172a' }}>
                <strong>引用</strong>
                {(searchMutation.data.citations || []).map((citation) => (
                  <div key={citation.noteId} className="card" style={{ padding: 12, background: '#10182a' }}>
                    <div className="row between"><strong>{citation.title}</strong><span className="badge">{citation.type}</span></div>
                    <div className="muted">{citation.tldr}</div>
                  </div>
                ))}
              </Card>
              {adminMode ? <Card className="grid" style={{ background: '#0f172a' }}><strong>Agent Trace</strong><pre>{JSON.stringify(searchMutation.data.agentTrace || [], null, 2)}</pre></Card> : null}
            </div>
          ) : null}
        </Card>

        <Card className="grid">
          <strong>网页新增资料</strong>
          <form onSubmit={onUpload} className="grid">
            <textarea name="text" rows={4} value={uploadText} onChange={(e) => setUploadText(e.target.value)} placeholder="粘贴文本或链接" />
            <input name="file" type="file" />
            <div className="row"><button type="submit">上传并整理</button>{uploadMutation.isPending ? <span className="muted">处理中...</span> : null}</div>
          </form>
        </Card>
      </div>

      <div className="grid cols-2">
        <Card>
          <strong>资料列表</strong>
          <div className="grid" style={{ marginTop: 12 }}>
            {items.map((item) => (
              <button key={item.id} type="button" style={{ textAlign: 'left', background: '#11182b' }} onClick={() => bindSelected(item.note)}>
                <div className="row between"><strong>{item.note?.title || item.rawText || '未命名'}</strong><span className="badge">{item.type}</span></div>
                <div className="muted">{item.note?.tldr || item.rawText || '-'}</div>
              </button>
            ))}
          </div>
        </Card>
        <Card className="grid">
          <strong>笔记编辑器</strong>
          {selected ? (
            <>
              <input value={editPayload.title} onChange={(e) => setEditPayload((s) => ({ ...s, title: e.target.value }))} placeholder="标题" />
              <textarea rows={4} value={editPayload.tldr} onChange={(e) => setEditPayload((s) => ({ ...s, tldr: e.target.value }))} placeholder="TL;DR" />
              <input value={editPayload.tags} onChange={(e) => setEditPayload((s) => ({ ...s, tags: e.target.value }))} placeholder="tag1, tag2" />
              <button type="button" onClick={() => noteMutation.mutate({ id: selected.id, title: editPayload.title, tldr: editPayload.tldr, tags: editPayload.tags.split(',').map((x: string) => x.trim()).filter(Boolean) })}>保存修改</button>
            </>
          ) : <div className="muted">请选择一个条目</div>}
        </Card>
      </div>
    </div>
  )
}
