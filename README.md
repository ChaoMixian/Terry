# Terry

Terry 是一个 **微信文件传输助手替代品 + 个人资料整理 Agent**。

把链接、图片、文字、PDF、文件转发给 Terry，它会自动理解、抓取、解析、OCR、分类、生成极简 TL;DR，并按文件夹保存为可检索的 Markdown + 附件。之后可以直接在微信里用自然语言找回、总结和对比资料。

![Terry demo](docs/demo.png)

## Features

- 微信收件：文本、链接、图片、PDF、文件
- Agent 入库：自动抓网页、解析 PDF、OCR 图片、读取文件元数据
- Agent 检索：`/find` 后的问题交给 AI 自主使用工具查找原文
- 文件库：分类文件夹 + Markdown 原文 + 原始附件
- Web 后台：微信登录状态、二维码、最近条目、任务状态、Provider 配置
- Notebook：网页端新增资料、自然语言搜索、查看引用和 Agent trace

## Quick Start

```bash
cp .env.example .env
```

编辑 `.env`：

```env
JWT_SECRET=change-me-at-least-32-chars
ADMIN_USERNAME=admin
ADMIN_PASSWORD=your-password

OPENAI_BASE_URL=https://api.deepseek.com
OPENAI_API_KEY=your-api-key
OPENAI_MODEL=deepseek-chat
EMBEDDING_MODEL=deepseek-embedding
```

启动：

```bash
docker compose up -d --build
```

打开：

```text
Web: http://localhost:3000
API: http://localhost:3001/health
```

登录后台后扫码登录微信。

## Usage

微信里直接发送资料即可自动入库。

常用查询：

```text
/find 上周那个签证 PDF
/find 刚才那张截图里有什么文字
/find 我之前发过哪些 AI agent 文章
/find 总结最近存的装修灵感
```

其他命令：

```text
/help
/recent
/retry <jobId>
/tag <noteId> 标签1,标签2
/pin <noteId>
/archive <noteId>
/provider
```

## Library

Terry 会维护一个本地文件库：

```text
storage/library/
  _index/
    catalog.md
    catalog.json
  网页链接/
  图片笔记/
  文件/
  生活资料/
```

每条资料对应一个 Markdown，附件与 Markdown 放在同一目录。你可以直接用文件管理器或 `rg` 搜索。

## Stack

- API: Node.js, Express, Prisma
- Web: Next.js, React
- DB: PostgreSQL + pgvector
- WeChat: `@wechatbot/wechatbot`
- Agent: Vercel AI SDK tool calling
- OCR: native Tesseract / `tesseract.js`
- PDF: `pdftotext` / `pdf-parse`

## Development

`@wechatbot/wechatbot` requires Node.js >= 22.

```bash
docker compose up -d db
npm install
npm run prisma:generate
cd apps/api && npx prisma migrate deploy && npm run seed
cd ../..
```

Run API and Web separately:

```bash
npm run dev --workspace @terry/api
npm run dev --workspace @terry/web
```

Build and test:

```bash
npm run build
npm test
```

## Data

Docker volumes/directories:

```text
./storage/uploads  -> /data/uploads
./storage/wechat   -> /data/wechatbot
./storage/library  -> /data/library
```

Runtime data is ignored by git.
