'use client'

import { useMutation, useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { clientApi } from '../../lib/client-api'
import { Card, SectionTitle } from '../ui'

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return <label className="field"><span>{label}</span>{children}{hint ? <small>{hint}</small> : null}</label>
}

export function ProviderForm() {
  const providerQuery = useQuery({ queryKey: ['provider'], queryFn: () => clientApi<any>('/api/admin/provider') })
  const [form, setForm] = useState({ provider: 'openai-compatible', baseUrl: '', apiKey: '', chatModel: '', embeddingModel: '' })
  const [message, setMessage] = useState('')

  useEffect(() => {
    if (providerQuery.data) setForm(providerQuery.data as any)
  }, [providerQuery.data])

  const saveMutation = useMutation({
    mutationFn: (payload: any) => clientApi('/api/admin/provider', { method: 'PUT', body: JSON.stringify(payload) }),
    onSuccess: () => {
      setMessage('已保存')
      providerQuery.refetch()
    }
  })
  const testMutation = useMutation({ mutationFn: () => clientApi('/api/admin/provider/test', { method: 'POST' }) })
  const update = (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement>) => setForm((state) => ({ ...state, [key]: event.target.value }))

  return (
    <Card className="grid" style={{ gap: 14 }}>
      <SectionTitle title="模型" subtitle="配置聊天模型和向量模型。" />
      <Field label="Provider" hint="例如 deepseek 或 openai-compatible。"><input value={form.provider} onChange={update('provider')} /></Field>
      <Field label="Base URL"><input value={form.baseUrl} onChange={update('baseUrl')} placeholder="https://api.deepseek.com" /></Field>
      <Field label="API Key"><input value={form.apiKey} onChange={update('apiKey')} type="password" /></Field>
      <Field label="Chat model"><input value={form.chatModel} onChange={update('chatModel')} placeholder="deepseek-chat" /></Field>
      <Field label="Embedding model"><input value={form.embeddingModel} onChange={update('embeddingModel')} placeholder="deepseek-embedding" /></Field>
      <div className="row">
        <button type="button" onClick={() => saveMutation.mutate(form)} disabled={saveMutation.isPending}>保存</button>
        <button type="button" className="secondary" onClick={() => testMutation.mutate()} disabled={testMutation.isPending}>测试</button>
      </div>
      {message ? <div className="muted">{message}</div> : null}
      {testMutation.data ? <pre className="code-block">{JSON.stringify(testMutation.data, null, 2)}</pre> : null}
    </Card>
  )
}
