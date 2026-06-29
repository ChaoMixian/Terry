'use client'

import { FormEvent, useState } from 'react'
import { clientApi, setToken } from '../lib/client-api'

export function LoginForm() {
  const [username, setUsername] = useState('admin')
  const [password, setPassword] = useState('admin123456')
  const [message, setMessage] = useState('')

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    try {
      const result = await clientApi<{ token: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password })
      })
      setToken(result.token)
      setMessage('登录成功，token 已持久化。')
      window.location.reload()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '登录失败')
    }
  }

  return (
    <form onSubmit={onSubmit} className="grid" style={{ gap: 12 }}>
      <input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="用户名" />
      <input value={password} onChange={(e) => setPassword(e.target.value)} type="password" placeholder="密码" />
      <button type="submit">登录</button>
      {message ? <div className="muted">{message}</div> : null}
    </form>
  )
}
