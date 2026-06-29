'use client'

import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, BarChart, XAxis, YAxis, Bar } from 'recharts'
import { Card, SectionTitle, StatCard } from '../ui'
import { ProviderForm } from './provider-form'
import { NotebookWorkspace } from '../notebook/client'

const COLORS = ['#7c9cff', '#58d5c9', '#f59e0b', '#ef4444', '#a855f7']

export function OverviewSection({ dashboard }: { dashboard: any }) {
  return (
    <div className="grid" style={{ gap: 16 }}>
      <div className="grid cols-4">
        <StatCard title="总条目数" value={dashboard?.metrics?.itemsTotal ?? 0} />
        <StatCard title="今日新增" value={dashboard?.metrics?.todayItems ?? 0} />
        <StatCard title="失败任务" value={dashboard?.metrics?.failedJobs ?? 0} />
        <StatCard title="微信状态" value={dashboard?.metrics?.connectedWechat ?? 'unknown'} hint={dashboard?.provider?.provider || ''} />
      </div>
      <div className="grid cols-2">
        <Card>
          <SectionTitle title="分类分布" subtitle="KnowledgeNote.category" />
          <div style={{ width: '100%', height: 300 }}>
            <ResponsiveContainer>
              <PieChart>
                <Pie data={dashboard?.categories || []} dataKey="count" nameKey="name" outerRadius={95} label>
                  {(dashboard?.categories || []).map((_: any, index: number) => <Cell key={index} fill={COLORS[index % COLORS.length]} />)}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card>
          <SectionTitle title="最近资料趋势" subtitle="近期入库快照" />
          <div style={{ width: '100%', height: 300 }}>
            <ResponsiveContainer>
              <BarChart data={(dashboard?.recentItems || []).map((item: any, idx: number) => ({ name: item.note?.title || item.rawText || `item-${idx}`, length: (item.note?.summary || item.rawText || '').length }))}>
                <XAxis dataKey="name" hide />
                <YAxis />
                <Tooltip />
                <Bar dataKey="length" fill="#7c9cff" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>
    </div>
  )
}

export function LibrarySection({ items, onSelectItem }: { items: any[]; onSelectItem?: (item: any) => void }) {
  return (
    <Card>
      <SectionTitle title="资料库" subtitle="可筛选、可回看、可进入编辑" />
      <div className="scroll" style={{ marginTop: 16 }}>
        <table className="table">
          <thead>
            <tr><th>标题</th><th>类型</th><th>TL;DR</th><th>状态</th><th>时间</th></tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id} onClick={() => onSelectItem?.(item)} style={{ cursor: 'pointer' }}>
                <td>{item.note?.title || item.rawText || '未命名'}</td>
                <td>{item.type}</td>
                <td>{item.note?.tldr || item.rawText || '-'}</td>
                <td>{item.processingStatus}</td>
                <td>{new Date(item.receivedAt).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )
}

export function WechatSection({ dashboard }: { dashboard: any }) {
  const qrUrl = dashboard?.wechat?.qrUrl
  return (
    <div className="grid cols-2">
      <Card>
        <SectionTitle title="微信连接状态" subtitle="用于监控 Terry 在线情况" />
        <pre>{JSON.stringify(dashboard?.wechat, null, 2)}</pre>
      </Card>
      <Card>
        <SectionTitle title="二维码" subtitle="如失联可重新扫码" />
        {qrUrl ? <img src={`https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(qrUrl)}`} alt="wechat qr" width={220} height={220} style={{ borderRadius: 12, background: 'white', padding: 8 }} /> : <div className="muted">当前没有二维码</div>}
      </Card>
    </div>
  )
}

export function ProviderSection() {
  return <ProviderForm />
}

export function NotebookSection({ items: _items }: { items: any[] }) {
  return <NotebookWorkspace />
}

export function AuditsSection({ audits }: { audits: any[] }) {
  return (
    <Card>
      <SectionTitle title="审计日志" subtitle="后台操作与系统动作追踪" />
      <div className="scroll" style={{ marginTop: 16 }}>
        <table className="table">
          <thead>
            <tr><th>时间</th><th>动作</th><th>对象</th><th>详情</th></tr>
          </thead>
          <tbody>
            {audits.map((item) => (
              <tr key={item.id}>
                <td>{new Date(item.createdAt).toLocaleString()}</td>
                <td>{item.action}</td>
                <td>{item.targetType}</td>
                <td><pre>{JSON.stringify(item.detail, null, 2)}</pre></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )
}

export function JobsMemorySection({ jobs, memories }: { jobs: any[]; memories: any[] }) {
  return (
    <div className="split">
      <Card>
        <SectionTitle title="任务队列" subtitle="失败任务可后续接重试按钮" />
        <div className="list-stack" style={{ marginTop: 16 }}>
          {jobs.map((job) => <div key={job.id} className="list-item"><div className="row between"><strong>{job.type}</strong><span className="badge">{job.status}</span></div><div className="muted">attempts: {job.attempts}</div></div>)}
        </div>
      </Card>
      <Card>
        <SectionTitle title="用户记忆" subtitle="当前用户长期信息与偏好" />
        <div className="list-stack" style={{ marginTop: 16 }}>
          {memories.map((memory) => <div key={memory.id} className="list-item"><strong>{memory.key}</strong><div className="muted">{memory.value}</div></div>)}
        </div>
      </Card>
    </div>
  )
}
