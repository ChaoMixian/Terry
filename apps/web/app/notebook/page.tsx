import { NotebookWorkspace } from '../../components/notebook/client'

export default function NotebookPage() {
  return (
    <main className="container grid" style={{ gap: 20 }}>
      <div>
        <div className="badge">Notebook 模式</div>
        <h1>资料集合、引用问答、查询历史</h1>
        <div className="muted">更接近 NotebookLM：先选资料，再围绕选中资料做分析和归纳。</div>
      </div>
      <NotebookWorkspace />
    </main>
  )
}
