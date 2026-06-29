'use client'

import { useEffect, useMemo, useState } from 'react'
import { FileText } from 'lucide-react'
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, BarChart, XAxis, YAxis, Bar } from 'recharts'
import { Card, SectionTitle, StatCard } from '../ui'
import { ProviderForm } from './provider-form'
import { NotebookWorkspace } from '../notebook/client'
import { clientApi } from '../../lib/client-api'

const COLORS = ['#7c9cff', '#58d5c9', '#f59e0b', '#ef4444', '#a855f7']

function shortId(id?: string) { return id ? id.slice(-8) : '-' }
function fmtDate(input?: string) { return input ? new Date(input).toLocaleString() : '-' }
function archivePath(item: any) { return item?.metadata?.archive?.relativeNotePath || item?.metadata?.archive?.notePath || '' }

function JsonBlock({ value }: { value: any }) {
  return <pre className="code-block">{JSON.stringify(value ?? null, null, 2)}</pre>
}

function TextBlock({ value, empty = '-' }: { value?: string | null; empty?: string }) {
  return <pre className="code-block">{value || empty}</pre>
}

function ItemDetail({ item, onClose }: { item: any; onClose: () => void }) {
  const [tab, setTab] = useState<'raw' | 'note' | 'markdown' | 'assets' | 'agent'>('raw')
  const [markdown, setMarkdown] = useState<any>(null)
  const [loadingMarkdown, setLoadingMarkdown] = useState(false)
  const path = archivePath(item)

  useEffect(() => {
    setMarkdown(null)
    if (!path) return
    setLoadingMarkdown(true)
    clientApi(`/api/library/file?path=${encodeURIComponent(path)}`)
      .then(setMarkdown)
      .catch((error) => setMarkdown({ error: error instanceof Error ? error.message : String(error) }))
      .finally(() => setLoadingMarkdown(false))
  }, [path])

  const tabs = [
    ['raw', '原始'] as const,
    ['note', '整理'] as const,
    ['markdown', 'Markdown'] as const,
    ['assets', '附件'] as const,
    ['agent', 'Agent'] as const
  ]

  return (
    <Card>
      <div className="row between" style={{ alignItems: 'flex-start', gap: 16 }}>
        <div>
          <div className="badge">{item.type} · {shortId(item.id)}</div>
          <h2 style={{ margin: '10px 0 4px' }}>{item.note?.title || item.rawText || '未命名'}</h2>
          <div className="muted">{fmtDate(item.receivedAt)} · {item.processingStatus}</div>
          {path ? <div className="muted" style={{ marginTop: 6 }}>{path}</div> : null}
        </div>
        <button type="button" className="secondary" onClick={onClose}>关闭</button>
      </div>

      <div className="tabs">
        {tabs.map(([id, label]) => <button key={id} type="button" className={tab === id ? 'active' : 'secondary'} onClick={() => setTab(id)}>{label}</button>)}
      </div>

      {tab === 'raw' ? (
        <div className="grid cols-2">
          <Card><SectionTitle title="原始输入" subtitle="用户发来的原始文本。" /><TextBlock value={item.rawText} empty="(empty)" /></Card>
          <Card><SectionTitle title="抽取文本" subtitle="网页、PDF、OCR 或文件解析后的内容。" /><TextBlock value={item.normalizedText} empty="(empty)" /></Card>
        </div>
      ) : null}

      {tab === 'note' ? (
        <div className="grid cols-2">
          <Card><SectionTitle title="TL;DR" /><TextBlock value={item.note?.tldr} /></Card>
          <Card><SectionTitle title="摘要" /><TextBlock value={item.note?.summary} /></Card>
          <Card><SectionTitle title="标签" /><div className="tag-row">{(item.note?.tags || []).map((tag: string) => <span className="badge" key={tag}>{tag}</span>)}</div></Card>
          <Card><SectionTitle title="分类" subtitle="按入库分类统计。" /><div>{item.note?.category || '-'}</div></Card>
        </div>
      ) : null}

      {tab === 'markdown' ? (
        <Card>
          <SectionTitle title="归档 Markdown" subtitle={path || '文件库中没有对应 Markdown'} />
          {loadingMarkdown ? <div className="muted">加载中...</div> : <TextBlock value={markdown?.content || markdown?.error} />}
        </Card>
      ) : null}

      {tab === 'assets' ? (
        <Card>
          <SectionTitle title="附件" subtitle="原始文件保存在本地。" />
          <div className="list-stack" style={{ marginTop: 12 }}>
            {(item.assets || []).length ? item.assets.map((asset: any) => (
              <div className="list-item" key={asset.id}>
                <div className="row between"><strong>{asset.fileName}</strong><span className="badge">{asset.mimeType || 'file'}</span></div>
                <div className="muted">size: {asset.sizeBytes || 0} · sha256: {asset.sha256 || '-'}</div>
              </div>
            )) : <div className="muted">无附件</div>}
          </div>
        </Card>
      ) : null}

      {tab === 'agent' ? (
        <div className="grid cols-2">
          <Card><SectionTitle title="Trace" subtitle="入库时 Agent 调用过的工具。" /><JsonBlock value={item.metadata?.agent?.trace || []} /></Card>
          <Card><SectionTitle title="Metadata" subtitle="数据库保存的处理信息。" /><JsonBlock value={item.metadata} /></Card>
        </div>
      ) : null}
    </Card>
  )
}

export function OverviewSection({ dashboard }: { dashboard: any }) {
  return (
    <div className="grid" style={{ gap: 16 }}>
      <div className="grid cols-4">
        <StatCard title="总数" value={dashboard?.metrics?.itemsTotal ?? 0} />
        <StatCard title="今日" value={dashboard?.metrics?.todayItems ?? 0} />
        <StatCard title="失败" value={dashboard?.metrics?.failedJobs ?? 0} />
        <StatCard title="微信" value={dashboard?.metrics?.connectedWechat ?? 'unknown'} />
      </div>
      <div className="grid cols-2">
        <Card>
          <SectionTitle title="分类" subtitle="按入库分类统计。" />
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
          <SectionTitle title="最近" subtitle="最近入库内容的文本量。" />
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

export function LibrarySection({ items }: { items: any[] }) {
  const [selected, setSelected] = useState<any>(null)
  const selectedItem = useMemo(() => selected ? items.find((item) => item.id === selected.id) || selected : null, [selected, items])

  if (selectedItem) return <ItemDetail item={selectedItem} onClose={() => setSelected(null)} />

  return (
    <Card>
      <SectionTitle title="资料" subtitle="点击一行查看原始输入、抽取文本、归档 Markdown 和附件。" extra={<span className="muted">{items.length}</span>} />
      <div className="scroll" style={{ marginTop: 16 }}>
        <table className="table">
          <thead>
            <tr><th>标题</th><th>类型</th><th>摘要</th><th>路径</th><th>时间</th></tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id} onClick={() => setSelected(item)} style={{ cursor: 'pointer' }}>
                <td><div className="row"><FileText size={15} />{item.note?.title || item.rawText || '未命名'}</div></td>
                <td>{item.type}</td>
                <td>{item.note?.tldr || '-'}</td>
                <td className="muted">{archivePath(item) || '-'}</td>
                <td>{fmtDate(item.receivedAt)}</td>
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
        <SectionTitle title="微信" subtitle="连接状态和最近登录信息。" />
        <JsonBlock value={dashboard?.wechat} />
      </Card>
      <Card>
        <SectionTitle title="二维码" subtitle="未登录或失效时扫码。" />
        {qrUrl ? <img src={`https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(qrUrl)}`} alt="wechat qr" width={220} height={220} style={{ borderRadius: 12, background: 'white', padding: 8 }} /> : <div className="muted">暂无</div>}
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
      <SectionTitle title="审计" subtitle="后台操作记录。" />
      <div className="scroll" style={{ marginTop: 16 }}>
        <table className="table">
          <thead>
            <tr><th>时间</th><th>动作</th><th>对象</th><th>详情</th></tr>
          </thead>
          <tbody>
            {audits.map((item) => (
              <tr key={item.id}>
                <td>{fmtDate(item.createdAt)}</td>
                <td>{item.action}</td>
                <td>{item.targetType}</td>
                <td><JsonBlock value={item.detail} /></td>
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
        <SectionTitle title="任务" subtitle="处理失败时从这里排查。" />
        <div className="list-stack" style={{ marginTop: 16 }}>
          {jobs.map((job) => <div key={job.id} className="list-item"><div className="row between"><strong>{job.type}</strong><span className="badge">{job.status}</span></div><div className="muted">attempts: {job.attempts}</div></div>)}
        </div>
      </Card>
      <Card>
        <SectionTitle title="记忆" subtitle="只显示用户偏好和别名，不显示模型密钥。" />
        <div className="list-stack" style={{ marginTop: 16 }}>
          {memories.length ? memories.map((memory) => <div key={memory.id} className="list-item"><strong>{memory.key}</strong><div className="muted">{memory.value}</div></div>) : <div className="muted">暂无</div>}
        </div>
      </Card>
    </div>
  )
}
