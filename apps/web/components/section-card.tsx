import { ReactNode } from 'react'
export function SectionCard({ title, extra, children }: { title: string; extra?: ReactNode; children: ReactNode }) {
  return <section className="card"><div className="row between" style={{ marginBottom: 12 }}><strong>{title}</strong>{extra}</div>{children}</section>
}
