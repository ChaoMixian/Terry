'use client'

import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { clientApi } from '../../lib/client-api'
import { Card } from '../ui'

export function ProviderForm() {
  const providerQuery = useQuery({ queryKey: ['provider'], queryFn: () => clientApi<any>('/api/admin/provider') })
  const [message, setMessage] = useState('')
  const saveMutation = useMutation({
    mutationFn: (payload: any) => clientApi('/api/admin/provider', { method: 'PUT', body: JSON.stringify(payload) }),
    onSuccess: () => {
      setMessage('保存成功')
      providerQuery.refetch()
    }
  })
  const testMutation = useMutation({ mutationFn: () => clientApi('/api/admin/provider/test', { method: 'POST' }) })

  const current = providerQuery.data || { provider: 'openai-compatible', baseUrl: '', apiKey: '', chatModel: '', embeddingModel: '' }

  return (
    <Card className="grid" style={{ gap: 12 }}>
      <strong>LLM Provider 配置</strong>
      <input defaultValue={current.provider} placeholder="provider" id="provider" />
      <input defaultValue={current.baseUrl} placeholder="base url" id="baseUrl" />
      <input defaultValue={current.apiKey} placeholder="api key" id="apiKey" />
      <input defaultValue={current.chatModel} placeholder="chat model" id="chatModel" />
      <input defaultValue={current.embeddingModel} placeholder="embedding model" id="embeddingModel" />
      <div className="row">
        <button type="button" onClick={() => saveMutation.mutate({
          provider: (document.getElementById('provider') as HTMLInputElement).value,
          baseUrl: (document.getElementById('baseUrl') as HTMLInputElement).value,
          apiKey: (document.getElementById('apiKey') as HTMLInputElement).value,
          chatModel: (document.getElementById('chatModel') as HTMLInputElement).value,
          embeddingModel: (document.getElementById('embeddingModel') as HTMLInputElement).value
        })}>保存配置</button>
        <button type="button" onClick={() => testMutation.mutate()}>测试连通性</button>
      </div>
      {message ? <div className="muted">{message}</div> : null}
      {testMutation.data ? <pre>{JSON.stringify(testMutation.data, null, 2)}</pre> : null}
    </Card>
  )
}
