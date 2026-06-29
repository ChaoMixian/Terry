# Terry

Terry 是一个替代微信文件传输助手的个人知识中转站：自动收件、整理、TL;DR、入库，并支持 Web 管理台与自然语言检索。

## 快速开始

1. 复制环境变量：
   ```bash
   cp .env.example .env
   ```
2. 启动：
   ```bash
   docker compose up -d --build
   ```
3. 打开：
   - Web 后台: http://localhost:3000
   - API 健康检查: http://localhost:3001/health
4. 在后台查看微信二维码并扫码登录。

## 目录结构

- `apps/api`: Express + Prisma 后端、WechatBot 接入、LLM/检索编排
- `apps/web`: Next.js 管理台与 Notebook 检索页
- `packages/shared`: 共享类型
- `storage/uploads`: 附件落盘目录
- `storage/wechat`: wechatbot 登录态目录


## 当前实现说明

- 后端已实现：认证、系统状态、微信状态、条目收录、笔记编辑、检索、记忆、任务重试。
- 微信接入基于 `@wechatbot/wechatbot`，该 SDK 当前要求 **Node.js >= 22**；本地开发与 Docker 已按 Node 22 设计。
- 若要让 Next SSR 直接展示后台私有数据，可先通过 `/api/auth/login` 获取 token，再把它写入 `TERRY_BOOTSTRAP_TOKEN`。

## 本地开发

```bash
cp .env.example .env
docker compose up -d db
npm install
npm run prisma:generate
# 数据库迁移需要数据库已启动
cd apps/api && npx prisma migrate deploy && npm run seed
cd <repo>
npm run build
```

## 默认账号

- username: `ADMIN_USERNAME`
- password: `ADMIN_PASSWORD`

## 已实现 API

- `POST /api/auth/login`
- `GET /health`
- `GET /ready`
- `GET /api/system/status`
- `GET /api/wechat/status`
- `POST /api/wechat/reconnect`
- `GET /api/items`
- `GET /api/items/:id`
- `POST /api/items`
- `PATCH /api/items/:id`
- `POST /api/search/query`
- `GET /api/notes/:id`
- `PATCH /api/notes/:id`
- `GET /api/memory`
- `PATCH /api/memory/:id`
- `GET /api/jobs`
- `POST /api/jobs/:id/retry`


## 本轮增强

- 检索改为 **Agent 主导**：LLM 先调用工具读取知识库、用户记忆，并可在受控沙箱里做简单统计分析。
- Notebook 页面已具备真实前端交互：搜索、上传、笔记编辑。
- 登录页已加入首页，token 会持久化到浏览器 `localStorage`。
- 微信二维码已在首页和 Notebook 页直接渲染。
- 链接抓取、PDF/文本文件抽取已接入；图片 OCR 当前为占位描述，后续可接 Tesseract 或视觉模型。
