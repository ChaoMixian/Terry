'use client'

import { API_BASE } from './api'

export function getToken() {
  if (typeof window === 'undefined') return ''
  return localStorage.getItem('terry_token') || ''
}

export function setToken(token: string) {
  if (typeof window === 'undefined') return
  localStorage.setItem('terry_token', token)
}

export function clearToken() {
  if (typeof window === 'undefined') return
  localStorage.removeItem('terry_token')
}

export async function clientApi<T>(path: string, init?: RequestInit, useFormData = false): Promise<T> {
  const token = getToken()
  const headers: HeadersInit = {
    ...(useFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(init?.headers || {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {})
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
    credentials: 'include'
  })

  if (!res.ok) throw new Error((await res.text()) || `Request failed: ${res.status}`)
  return res.json() as Promise<T>
}
