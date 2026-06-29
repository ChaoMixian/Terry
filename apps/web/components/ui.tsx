import { CSSProperties, ReactNode } from 'react'
import clsx from 'clsx'

export function Card({ children, className, style }: { children: ReactNode; className?: string; style?: CSSProperties }) {
  return <section className={clsx('card', className)} style={style}>{children}</section>
}

export function StatCard({ title, value, hint }: { title: string; value: ReactNode; hint?: string }) {
  return <Card><div className="muted" style={{ fontSize: 12 }}>{title}</div><div style={{ fontSize: 28, fontWeight: 700, marginTop: 8 }}>{value}</div>{hint ? <div className="muted" style={{ marginTop: 8 }}>{hint}</div> : null}</Card>
}

export function SectionTitle({ title, subtitle, extra }: { title: string; subtitle?: string; extra?: ReactNode }) {
  return <div className="row between" style={{ alignItems: 'flex-end' }}><div><h2 style={{ margin: 0 }}>{title}</h2>{subtitle ? <div className="muted">{subtitle}</div> : null}</div>{extra}</div>
}
