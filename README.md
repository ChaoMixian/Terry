# Terry

Terry 是一个 **微信文件传输助手替代品 + 个人资料整理 Agent**。

你把链接、图片、文字、PDF、文件转发给微信里的 Terry，Terry 会主动理解内容、调用工具抓取/解析/OCR、生成极简 TL;DR，并把原始资料按分类文件夹保存为可直接搜索的 Markdown + 附件。之后可以在微信或 Web Notebook 中用自然语言检索、总结、对比和定位文件。

> 名字来自电影 *Soul* 里执着计数灵魂的 Terry：这里的 Terry 负责“接收、理解、整理、计数和找回”你的资料。

## 当前定位

- 单用户私有部署
- 微信侧作为资料入口和快速检索入口
- Web 后台作为管理台和 Notebook 风格检索页
- LLM/Agent 主导入库与搜索，不做通用陪聊机器人
- 文件系统是资料的核心存储形态，数据库负责索引、状态和管理数据

## 核心能力

### 1. 微信资料收件

支持转发：

- 文本
- 链接
- 图片/截图
- PDF/文本/常见文件

收到后会自动：

1. 保存原始消息和附件
2. Agent 判断资料类型和处理策略
3. 调用工具抓取网页、解析 PDF、OCR 图片、读取文件元数据
4. 生成标题、TL;DR、摘要、分类、标签
5. 写入数据库索引
6. 归档到文件夹型资料库
7. 微信回复一句简短结果

示例回复：

```text
已收录：Example Domain / TL;DR: 示例域名页面，仅用于文档示例。
```

### 2. Agent 主导检索

`/find` 不是关键词搜索函数，而是一个轻量 Codex-like agent loop。

Agent 会自己决定：

- 读取 `_index/catalog.md`
- `rg/find/ls` 搜索资料库
- 打开 Markdown 原文
- 查看同目录附件
- 解析 PDF
- 对图片 OCR
- 必要时重新 fetch URL
- 最后基于原始资料回答

### 3. 文件夹型知识库

资料默认保存到：

```text
storage/library/
  _index/
    catalog.md
    catalog.json
  网页链接/
    2026-06-29_235452_Example-Domain_xxxxxx.md
  图片笔记/
    2026-06-30_000112_截图_xxxxxx.md
    2026-06-30_000112_截图_xxxxxx__image.png
  文件/
    2026-06-29_235751_学生手册_xxxxxx.md
    2026-06-29_235751_学生手册_xxxxxx__学生手册.pdf
```

每个 Markdown 会尽量保留：

- 原始输入
- 来源 URL / 文件路径
- 抓取或解析方式
- OCR/PDF/网页正文
- TL;DR
- 摘要
- 元数据

所以你也可以直接用文件资源管理器、`rg`、Finder/Everything 等工具搜索。

### 4. Web 后台

Web 后台包含：

- 登录页
- 系统状态
- 微信二维码和连接状态
- 今日收件和处理统计
- 最近条目
- 失败任务和重试
- LLM Provider 配置与测试
- 审计日志
- Notebook 检索页

### 5. Notebook 页面

Notebook 支持：

- 自然语言搜索
- 上传文件/新增文本/新增链接
- 查看检索结果和引用
- 查看 Agent trace
- 保存 collection
- 编辑标题、TL;DR、分类、标签

## 技术栈

- Monorepo: npm workspaces
- API: Node.js + Express + Prisma
- Web: Next.js + React
- DB: PostgreSQL + pgvector
- WeChat: [`@wechatbot/wechatbot`](https://github.com/corespeed-io/wechatbot)
- Agent: Vercel AI SDK tool calling
- LLM Provider: OpenAI-compatible / DeepSeek / 可扩展
- OCR: native Tesseract，fallback 到 `tesseract.js`
- PDF: `pdftotext`，fallback 到 `pdf-parse`
- File Library: local Docker volume / host directory

## 快速开始：Docker Compose

### 1. 准备配置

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

DeepSeek 也可以在 Web 后台的 Provider 页面配置。

### 2. 启动

```bash
docker compose up -d --build
```

### 3. 打开后台

```text
Web: http://localhost:3000
API: http://localhost:3001/health
```

登录后在后台查看微信二维码并扫码。

### 4. 测试

给 Terry 发送：

```text
测试
```

然后测试检索：

```text
/find 最近收到什么
```

## 本地开发

> `@wechatbot/wechatbot` 要求 Node.js >= 22。Docker 已使用 Node 22。本地开发也建议使用 Node 22。

### 1. 启动数据库

```bash
docker compose up -d db
```

### 2. 安装依赖

```bash
npm install
npm run prisma:generate
```

### 3. 配置本地 `.env`

如果 API 在本机直接运行，建议把路径改为宿主机路径：

```env
DATABASE_URL=postgresql://terry:terry@localhost:5432/terry
WECHATBOT_STORAGE_DIR=./storage/wechat
ASSET_STORAGE_DIR=./storage/uploads
LIBRARY_STORAGE_DIR=./storage/library
```

### 4. 数据库迁移

```bash
cd apps/api
npx prisma migrate deploy
npm run seed
cd ../..
```

### 5. 启动服务

API：

```bash
npm run dev --workspace @terry/api
```

Web：

```bash
npm run dev --workspace @terry/web
```

## 常用命令

```bash
npm run build
npm test
npm run prisma:generate
npm run prisma:migrate
```

单独 API：

```bash
npm run build --workspace @terry/api
npm run test --workspace @terry/api
```

单独 Web：

```bash
npm run build --workspace @terry/web
```

## 微信指令

自然语言可以直接问。显式命令包括：

```text
/help
/find <自然语言查询>
/recent
/retry <jobId>
/tag <noteId> 标签1,标签2
/pin <noteId>
/archive <noteId>
/provider
```

推荐用法：

```text
/find 上周那个签证 PDF
/find 我之前发过哪些 AI agent 文章
/find 刚才那张截图里有什么文字
/find 总结最近存的装修灵感
/find 找 linuxdo 那条记录，打开原始 markdown
```

## Agent 工具

### 入库 Agent 工具

入库阶段可以调用：

- `fetch_web`: 抓取网页，含 direct HTML、Discourse JSON、Jina reader fallback
- `inspect_file_metadata`: 读取文件类型、大小、EXIF 等元数据
- `extract_asset_content`: 自动解析附件
- `parse_pdf`: PDF 文本抽取
- `ocr_image`: 图片 OCR
- `parse_text_file`: 文本/代码/CSV 等文件读取

### 检索 Agent 工具

检索阶段可以调用：

- `read_catalog`
- `list_directory`
- `shell_search`
- `read_file`
- `inspect_assets`
- `parse_pdf`
- `ocr_image`
- `parse_text_file`
- `inspect_file_metadata`
- `fetch_web`

## Provider 配置

Terry 后端通过统一 provider 层对接 LLM。

环境变量：

```env
OPENAI_BASE_URL=https://api.openai.com/v1
OPENAI_API_KEY=...
OPENAI_MODEL=gpt-4.1-mini
EMBEDDING_MODEL=text-embedding-3-small
```

DeepSeek 示例：

```env
OPENAI_BASE_URL=https://api.deepseek.com
OPENAI_API_KEY=...
OPENAI_MODEL=deepseek-chat
EMBEDDING_MODEL=deepseek-embedding
```

也可以在后台 Provider 页面修改并测试连接。

## 数据目录

Docker 默认挂载：

```text
./storage/uploads  -> /data/uploads
./storage/wechat   -> /data/wechatbot
./storage/library  -> /data/library
```

说明：

- `storage/uploads`: 原始上传附件
- `storage/wechat`: 微信登录态和会话状态
- `storage/library`: 文件夹型资料库
- `storage/library/_index`: Agent 检索入口索引

这些目录默认不会进入 git，只保留 `.gitkeep`。

## API 概览

健康检查：

```http
GET /health
GET /ready
```

认证：

```http
POST /api/auth/login
```

系统与微信：

```http
GET  /api/system/status
GET  /api/wechat/status
POST /api/wechat/reconnect
```

资料：

```http
GET   /api/items
GET   /api/items/:id
POST  /api/items
PATCH /api/items/:id
GET   /api/notes/:id
PATCH /api/notes/:id
```

搜索与 Notebook：

```http
POST /api/search/query
GET  /api/notebook/sources
GET  /api/notebook/queries
GET  /api/notebook/collections
POST /api/notebook/query
POST /api/notebook/collections
```

文件库：

```http
GET  /api/library/search?q=...
POST /api/library/reindex
```

任务与记忆：

```http
GET   /api/jobs
POST  /api/jobs/:id/retry
GET   /api/memory
PATCH /api/memory/:id
```

## OCR / PDF / Web Fetch

Docker 镜像内置：

- `poppler-utils` for `pdftotext`
- `file`
- `tesseract-ocr`
- `tesseract-ocr-data-eng`
- `tesseract-ocr-data-chi-sim`
- `exiftool`

本地开发如果未安装 native Tesseract，会自动 fallback 到 `tesseract.js`。

如果要让本地开发也走 native OCR：

```bash
# Ubuntu/Debian
sudo apt-get install tesseract-ocr tesseract-ocr-eng tesseract-ocr-chi-sim poppler-utils exiftool file
```

## 故障排查

### 后台打不开

```bash
curl http://localhost:3001/health
curl http://localhost:3001/ready
```

检查容器：

```bash
docker compose ps
docker compose logs -f app
docker compose logs -f web
```

### 微信没回应

1. 后台检查微信状态
2. 确认已扫码登录
3. 查看 API 日志：

```bash
docker compose logs -f app
```

4. 必要时后台点 reconnect，或重启 app：

```bash
docker compose restart app
```

### `/find` 命中差

先重建文件库索引：

```bash
curl -X POST http://localhost:3001/api/library/reindex \
  -H "Authorization: Bearer <token>"
```

然后在后台 Notebook 查看 Agent trace，确认它是否读到了对应 Markdown / 附件。

### 链接抓取失败

部分网站会启用 Cloudflare、登录墙、验证码或 JS challenge。Terry 会尝试：

1. direct HTML
2. Discourse JSON
3. Jina reader

仍失败时会保留 URL、抓取告警和 challenge 页面内容。

## 安全与隐私

- 首版按单用户私有部署设计
- 后台只有一个管理员账号
- `.env`、微信登录态、上传附件、资料库默认不进 git
- 所有资料保存在本地 volume / 本机目录
- 后台管理操作会写审计日志

## 开发约定

当前仍处于快速开发阶段：

- 不做历史数据迁移兼容
- 数据结构可以硬重构
- 优先把新架构跑通：文件库优先、Agent 优先、原始资料优先

## 项目结构

```text
apps/api/
  src/wechat/       微信接入
  src/ingestion/    入库 agent、网页抓取、PDF/OCR/文件解析
  src/library/      文件夹型资料库和索引
  src/shared/agent  检索 agent
  src/knowledge/    条目/笔记 CRUD
  src/notebook/     Notebook 查询
  src/admin/        系统状态和审计

apps/web/
  app/              Next.js pages
  components/       后台和 Notebook UI
  lib/              API client/types

packages/shared/    共享类型预留
storage/            本地运行数据，不提交 git
```

## 当前限制

- 首版只支持单微信号、单管理员
- 不做团队空间和权限系统
- OCR 质量取决于图片清晰度和 OCR 引擎
- Cloudflare/登录墙页面不保证能抓到正文
- Office 文档深度解析仍是后续增强项

