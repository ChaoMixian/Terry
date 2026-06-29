'use client'

import { BarChart3, BookOpen, Bot, Database, History, MessageSquare, Settings, LogOut } from 'lucide-react'
import { clearToken } from '../../../lib/client-api'

const nav = [
  { id: 'overview', label: '概览', icon: BarChart3 },
  { id: 'library', label: '资料库', icon: Database },
  { id: 'notebook', label: 'Notebook', icon: BookOpen },
  { id: 'wechat', label: '微信连接', icon: MessageSquare },
  { id: 'provider', label: 'LLM Provider', icon: Bot },
  { id: 'audits', label: '审计日志', icon: History },
  { id: 'settings', label: '系统设置', icon: Settings }
]

export function AdminSidebar({ section, onSectionChange }: { section: string; onSectionChange: (id: string) => void }) {
  return (
    <aside className="admin-sidebar">
      <div>
        <div className="badge">Terry Admin</div>
        <h2 style={{ marginBottom: 4 }}>控制台</h2>
        <div className="muted">真正用于运营与管理的后台</div>
      </div>
      <nav className="sidebar-nav">
        {nav.map((item) => {
          const Icon = item.icon
          return (
            <button key={item.id} type="button" className={`sidebar-link ${section === item.id ? 'active' : ''}`} onClick={() => onSectionChange(item.id)}>
              <Icon size={16} />
              <span>{item.label}</span>
            </button>
          )
        })}
      </nav>
      <div style={{ marginTop: 24 }}>
        <button type="button" className="secondary" onClick={() => { clearToken(); window.location.href = '/' }} style={{ width: '100%' }}>
          <span className="row"><LogOut size={16} />退出登录</span>
        </button>
      </div>
    </aside>
  )
}
