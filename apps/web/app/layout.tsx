import './globals.css'
import type { ReactNode } from 'react'
import { Providers } from '../components/providers'

export const metadata = {
  title: 'Terry',
  description: '微信文件传输助手替代品 + 个人资料整理员'
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  )
}
