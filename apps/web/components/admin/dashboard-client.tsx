'use client'

import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { clientApi } from '../../lib/client-api'
import { AdminSidebar } from './layout/sidebar'
import { OverviewSection, LibrarySection, NotebookSection, ProviderSection, WechatSection, AuditsSection, JobsMemorySection } from './sections'

export function DashboardClient({ initialDashboard, initialItems }: { initialDashboard: any; initialItems: any[] }) {
  const [section, setSection] = useState('overview')
  const [filters, setFilters] = useState({ q: '', type: '', status: '' })

  const dashboardQuery = useQuery({ queryKey: ['admin-dashboard'], queryFn: () => clientApi('/api/admin/dashboard') })
  const itemsQuery = useQuery({
    queryKey: ['items', filters],
    queryFn: () => {
      const params = new URLSearchParams()
      if (filters.q) params.set('q', filters.q)
      if (filters.type) params.set('type', filters.type)
      if (filters.status) params.set('status', filters.status)
      return clientApi(`/api/items${params.toString() ? `?${params.toString()}` : ''}`)
    }
  })
  const auditsQuery = useQuery({ queryKey: ['audits'], queryFn: () => clientApi('/api/admin/audits') })

  const dashboard: any = dashboardQuery.data || initialDashboard
  const items: any[] = (itemsQuery.data as any[]) || initialItems || []
  const audits: any[] = (auditsQuery.data as any[]) || dashboard?.audits || []

  const content = useMemo(() => {
    switch (section) {
      case 'library': return <LibrarySection items={items} />
      case 'notebook': return <NotebookSection items={items} />
      case 'wechat': return <WechatSection dashboard={dashboard} />
      case 'provider': return <ProviderSection />
      case 'audits': return <AuditsSection audits={audits} />
      case 'settings': return <JobsMemorySection jobs={dashboard?.jobs || []} memories={dashboard?.memories || []} />
      default: return <OverviewSection dashboard={dashboard} />
    }
  }, [section, dashboard, items, audits])

  return (
    <div className="admin-shell">
      <AdminSidebar section={section} onSectionChange={setSection} />
      <main className="admin-main">
        <div className="topbar">
          <div>
            <div className="badge">Terry Console</div>
            <h1 style={{ margin: '8px 0 4px 0' }}>产品级后台</h1>
            <div className="muted">管理微信连接、资料、Provider、Agent 检索、审计与系统状态</div>
          </div>
          <div className="toolbar">
            <input placeholder="搜索资料" value={filters.q} onChange={(e) => setFilters((s) => ({ ...s, q: e.target.value }))} style={{ width: 220 }} />
            <select value={filters.type} onChange={(e) => setFilters((s) => ({ ...s, type: e.target.value }))} style={{ width: 140 }}>
              <option value="">全部类型</option>
              <option value="text">text</option>
              <option value="link">link</option>
              <option value="image">image</option>
              <option value="file">file</option>
            </select>
            <select value={filters.status} onChange={(e) => setFilters((s) => ({ ...s, status: e.target.value }))} style={{ width: 160 }}>
              <option value="">全部状态</option>
              <option value="pending">pending</option>
              <option value="processing">processing</option>
              <option value="completed">completed</option>
              <option value="failed">failed</option>
            </select>
          </div>
        </div>
        {content}
      </main>
    </div>
  )
}
