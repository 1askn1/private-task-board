# Flowboard 私人任务看板

Next.js + React + TypeScript 的三账户任务看板。静态导出到 GitHub Pages，真实数据、Auth 和 RLS 由 Supabase 提供。

## 本地运行

```bash
npm ci
NEXT_PUBLIC_DATA_MODE=mock npm run dev
```

PowerShell 可先执行 `$env:NEXT_PUBLIC_DATA_MODE="mock"`，再运行 `npm run dev`。演示模式支持 owner / agent / master 三个身份和任意非空演示密码。演示数据只存当前浏览器，**不能用于验证真实 Auth 或 RLS**。

```bash
npm run typecheck
npm test
npm run build
npm run preview
# 另一个终端运行真实浏览器验收（需先构建并启动预览）
npm run test:e2e
# http://127.0.0.1:4173
```

浏览器验收优先使用 `BROWSER_EXECUTABLE_PATH` 指定的 Chrome/Edge；未指定时检测本机 Edge，否则使用 Playwright Chromium（首次运行可执行 `npx playwright install chromium`）。验收截图和结果写入被 Git 忽略的 `verification/`。

## 上线前最少配置

### 1. 初始化 Supabase

1. 新建 Supabase 项目，在 SQL Editor 执行 `supabase/schema.sql`。
2. Auth 中启用 Email 登录并关闭公开注册。系统只初始化 owner、agent、master 三个账户。
3. 在本机设置一次性环境变量，再运行初始化脚本。不要把 Service Role Key 或密码写进文件、聊天记录、GitHub Variables 或前端。

```bash
export SUPABASE_URL="https://你的项目.supabase.co"
export SUPABASE_SERVICE_ROLE_KEY="本机临时填写"
export OWNER_PASSWORD="本机临时填写高强度密码"
export AGENT_PASSWORD="本机临时填写高强度密码"
export MASTER_PASSWORD="本机临时填写高强度密码"
npm run bootstrap:users
```

PowerShell 可使用 `$env:SUPABASE_URL="…"` 形式逐个设置。脚本只输出账户初始化结果，不输出密码。运行结束后清除这些本机变量。

已有 member 版本升级时，先在 SQL Editor 执行 `supabase/migrations/20270101_role_site_controls.sql`，再在本机临时设置 `SUPABASE_URL` 和 `SUPABASE_SERVICE_ROLE_KEY` 并运行 `npm run migrate:master`。该迁移保留原账户 UUID、密码及全部任务，只把登录邮箱和档案改为 master。不要重复新建另一个同名账户。

### 2. 验证真实登录

复制 `.env.example` 的公开变量到 `.env.local`，设置：

```dotenv
NEXT_PUBLIC_DATA_MODE=supabase
NEXT_PUBLIC_SUPABASE_URL=https://你的项目.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=你的-anon-key
BASE_PATH=
```

执行 `npm run dev`，分别验证三个账户。anon key 可以公开；Service Role Key 只能用于本机一次性初始化脚本或受保护服务端 Secrets。

### 3. GitHub Pages

1. 将本目录推送到你自己的 GitHub 仓库，Settings → Pages → Source 选择 **GitHub Actions**。
2. 在仓库 Settings → Secrets and variables → Actions → **Variables** 添加：
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - 项目 Pages 的 `BASE_PATH=/仓库名`；`用户名.github.io` 仓库留空。
3. 推送到 `main`，工作流 `.github/workflows/deploy.yml` 会强制检查生产模式、构建并发布 `out/`。

不需要、也不要在 GitHub 中配置 Service Role Key。GitHub Pages 只是静态入口；任务数据始终受 Supabase Auth 和 RLS 保护。

## 权限与高风险约束

- 未登录没有业务表读取权限。
- owner 是最高管理员：管理全部任务、单笔删除、归档、预算和 agent 设置；可禁用或恢复网站，并可验证当前密码后轮换 owner 密码、注销其他会话。
- master 可发布和编辑自己的任务、发表评论，并可调整任意任务的优先级；对他人任务只能改 priority，不能改标题、状态、执行结果、归档或其他字段。
- agent 可认领待处理任务并更新自己任务的执行字段；完成必须有结果和时间，受阻必须有原因。agent 可通过受控 RPC 一键禁用网站，但不能恢复网站或修改其他设置。
- 禁用期间，RLS 拒绝 master / agent 读取任务、评论和历史，也拒绝其业务写入；owner 保留管理和恢复能力。任务数据不会因禁用而删除。
- 密码轮换的应用接口只对 owner 开放，agent 没有对应界面且调用会被拒绝。Supabase Auth 的原生 `updateUser` 不属于业务 RLS，不能把它描述成“Auth 层已禁止 agent 修改自己的密码”。
- 任务和评论操作历史由数据库触发器写入，客户端不能伪造或直接修改历史。
- 静态网站不会自行执行 agent，也不持有高权限密钥。“检查任务板”只在当前 agent 会话中按优先级、截止时间和预算认领一个合格任务，不会假装自动完成。
- 对外发布、批量删除、支付、权限修改、第三方消息等高风险操作仍需 owner 在任务外明确确认。

## 文件结构

```text
src/app/                 Next.js 入口与全局样式
src/components/          登录、看板、任务详情与设置
src/lib/                 数据接口、Supabase、演示适配器与选任务逻辑
supabase/schema.sql      表、约束、索引、触发器和 RLS
scripts/bootstrap-users.mjs
scripts/verify-deployment.mjs
scripts/static-server.mjs
tests/                   核心选择逻辑测试
.github/workflows/       GitHub Pages 自动部署
```
