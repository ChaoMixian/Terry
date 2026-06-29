import { LoginForm } from '../components/login-form'
import { Card } from '../components/ui'
import Link from 'next/link'

export default function HomePage() {
  return (
    <main className="container grid" style={{ gap: 24 }}>
      <div className="row between">
        <div>
          <div className="badge">Terry</div>
          <h1 style={{ marginBottom: 8 }}>后台入口</h1>
          <p className="muted" style={{ maxWidth: 720 }}>登录后进入 Terry 管理后台，管理微信连接、LLM Provider、资料、检索与 Notebook 工作台。</p>
        </div>
        <Link href="/admin"><button>进入后台</button></Link>
      </div>
      <div className="grid cols-2">
        <Card><LoginForm /></Card>
        <Card>
          <strong>后台能力</strong>
          <ul>
            <li>微信连接状态与重连</li>
            <li>LLM Provider 配置与测试</li>
            <li>资料总览、分类统计、最近入库</li>
            <li>Notebook 工作台：搜索 / 上传 / 编辑 / Trace</li>
          </ul>
        </Card>
      </div>
    </main>
  )
}
