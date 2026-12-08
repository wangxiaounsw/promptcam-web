# Bizzy 网站文章发布 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Shawn 在「话题管理」点「发布到网站」，Tony 同意过、没有 [L] 的文章几分钟内出现在 bizzyfinance.com.au/resources。

**Architecture:** Fordexa Supabase `review_items` 加 `web_slug` / `web_published_at`；promptcam-web 出公开只读接口 `/api/public/articles/<org id>`（过滤 + 把 (F#) 换成角标）；bizzy-website 服务器端每 5 分钟读这个接口，和代码里的 8 篇合在一起显示。

**Tech Stack:** Next.js 15（promptcam-web，node --test）、Next.js 16（bizzy-website，vitest）、Supabase、Python（制作台 push_review.py，pytest）、Claude artifact（话题管理，Supabase 连接器）。

**Spec:** `docs/superpowers/specs/2026-12-08-bizzy-blog-design.md`

## Global Constraints

- 只有 `decision = 'agree'`、正文没有 `[L]`、`web_published_at` 不为空的文章出接口；话题管理的按钮按同样规则挡。
- (F#) → 角标，按文中第一次出现编号，同一出处同一个数字；只保留 `url` 以 `https://` 开头的出处，没网址的标记删掉。Sources 只显示网址，不出现中文。
- 正文去掉最后的 `*Bizzy Finance*` 署名行；文章自己的免责声明保留；网站通用免责声明不再重复显示。
- description = 第一段纯文本，≤160 字符（超出在词边界截断加 `…`）。
- `web_slug` 首次发布时生成后不变；撤下只清 `web_published_at`。
- Bizzy 网站不存任何 Fordexa key；接口地址写常量；读不到接口时现有 8 篇照常显示。
- Bizzy 只出英文；`/zh-hans`、`/zh-hant` 不变。
- 所有提交、推送、线上迁移、Bizzy 合并 `main` 都等 Shawn 确认；Bizzy 合并前还要 Tony 同意。

## Review Focus

1. 正文里的组合标记 `(F2, F3)` → 两个相邻角标，且括号和前面的空格一起去掉——Task 1 测试覆盖。
2. 出处全部没有网址的文章（ep15）→ 没有角标也没有 Sources 区，正文里不留空括号——Task 1 测试覆盖。
3. 接口返回坏数据或超时 → Bizzy `/resources` 仍渲染 8 篇——Task 5 测试覆盖。
4. 远程 slug 和代码里的文章重名 → 代码里的那篇赢——Task 5 测试覆盖。
5. 表格（ep04 有 `|` 表格）、`1.` 有序列表、`---`、`*斜体*` 免责声明 → 正确渲染不露原始符号——Task 6 测试覆盖。

---

### Task 1: 文章转成网站格式（promptcam-web 纯函数）

**Files:**
- Create: `src/lib/studio/web-articles.ts`
- Test: `src/lib/studio/web-articles.test.ts`

**Interfaces:**
- Produces:
  - `slugify(title: string): string`
  - `publishBlocker(a: { decision: string | null; body: string }): string | null` → `'要 Tony 同意才能发'` / `'还有 [L] 要 Bizzy 确认'` / `null`
  - `type WebArticle = { slug; title; description; category: string | null; publishedAt; updatedAt; body; sources: { n: number; url: string }[] }`
  - `toWebArticle(row: { web_slug; title; body; sources: unknown; category; web_published_at; updated_at }): WebArticle`

- [ ] Step 1: 测试——`slugify('Car Loan Balloon Payments: Are They Worth It?')` = `'car-loan-balloon-payments-are-they-worth-it'`；`publishBlocker` 三种情况；`toWebArticle`：`'a (F2, F3). b (F9). c (F2).'`（F2、F3 有网址，F9 没有）→ body `'a[^1][^2]. b. c[^1].'`，sources `[{n:1,url:F2}, {n:2,url:F3}]`；结尾 `\n\n*Bizzy Finance*` 被去掉；description 去掉 `**`、`(F#)`，长段截到 ≤160 加 `…`；全部没网址 → sources `[]` 且无 `[^`。
- [ ] Step 2: `npm test` 看到失败。
- [ ] Step 3: 实现。slug：小写，非字母数字换 `-`，合并、去首尾，最长 80（在 `-` 处截）。
- [ ] Step 4: `npm test` 通过。

### Task 2: 迁移 + 公开接口（promptcam-web）

**Files:**
- Create: `supabase/migrations/20261208_review_items_web.sql`
- Create: `src/app/api/public/articles/[org]/route.ts`

- [ ] Step 1: 迁移：`web_slug text`、`web_published_at timestamptz`，唯一索引 `(org_id, web_slug) where web_slug is not null`。线上执行等 Shawn 同意（Supabase MCP `apply_migration`）。
- [ ] Step 2: GET：org 不是 UUID → 404；用 `admin()` 查 kind=article、`web_published_at` 非空、`decision='agree'`，再用 `publishBlocker` 过滤一遍；`toWebArticle`；按 `publishedAt` 新到旧；返回 `{ articles }`，`Cache-Control: public, s-maxage=300, stale-while-revalidate=86400`。查询出错 → 502 `{ error }`，不带细节。
- [ ] Step 3: `npx tsc --noEmit`、`npm test`、本地 curl 看结果（空数组）。

### Task 3: 话题管理加「Bizzy 文章」栏（Claude artifact）

- [ ] Step 1: 侧栏加一个切换「Bizzy 文章」；列表：集号、标题、分类、Tony 表态、[L] 个数、网站状态与网址 `https://www.bizzyfinance.com.au/resources/<slug>`。
- [ ] Step 2: 「发布到网站」：`publishBlocker` 同一规则在页面里判断，挡住时按钮灰并写原因；UPDATE 自带同样的 where 条件（`decision='agree' and body !~ '\[L\]'`），首次生成 slug（同 Task 1 规则，重名加 `-2`），同时 `archived_at = coalesce(archived_at, now())`。「撤下」：`web_published_at = null`。
- [ ] Step 3: 发布到线上 artifact 前先给 Shawn 看（publish 一个新版本即可，artifact 本身只有 Shawn 能看）。

### Task 4: push_review.py 加 `web` / `unweb`（制作台）

**Files:** Modify `制作台\push_review.py`；Test `制作台\tests\test_push_review.py`

- [ ] Step 1: 测试：`web 07` 在 Tony 未同意 / 有 [L] 时报原因不写库；可发时 PATCH `web_published_at`、首次带 `web_slug`；`unweb 07` 只清 `web_published_at`。
- [ ] Step 2: 实现 `mark_web(http, cfg, numbers, on) -> dict`，slug 规则与 Task 1 一致。
- [ ] Step 3: `python -m pytest 制作台\tests -q` 通过。

### Task 5: Bizzy 读远程文章（bizzy-website，新分支 `feat/remote-articles`）

**Files:**
- Create: `src/lib/remoteArticles.ts`、`src/lib/remoteArticles.test.ts`

**Interfaces:**
- Produces: `FORDEXA_ARTICLES_URL`（常量）、`type RemoteArticle`（同 WebArticle）、`parseRemote(json: unknown): RemoteArticle[]`（zod，坏条目丢弃）、`getRemoteArticles(): Promise<RemoteArticle[]>`（`fetch(..., { next: { revalidate: 300 } })`，任何错误 → `[]` + `console.warn`）、`mergeArticles(local: Article[], remote: RemoteArticle[])`（远程在前，重名丢远程）。
- [ ] Step 1: 测试 parseRemote（缺字段丢弃、非数组 → []）、mergeArticles（重名本地赢、顺序）。
- [ ] Step 2: 实现，`npm test` 通过。

### Task 6: Markdown 渲染 + 页面（bizzy-website）

**Files:**
- Create: `src/lib/markdown.ts`、`src/lib/markdown.test.ts`、`src/components/RemoteArticleBody.tsx`
- Modify: `src/views/ResourcesView.tsx`、`src/views/ArticleView.tsx`、`src/app/(en)/resources/[slug]/page.tsx`、`src/app/(en)/resources/page.tsx`、`src/app/sitemap.ts`

**Interfaces:**
- Produces: `toBlocks(md: string): Block[]`，Block = `h2|h3|p|ul|ol|table|hr`，行内 = `text|strong|em|footnote(n)|link`。
- [ ] Step 1: 测试：`##`/`###`、段落、`- `、`1. `、表格（表头 + 行）、`---`、`**x**`、`*x*`、`[^2]`、`[a](https://…)`；不认识的语法按纯文本。
- [ ] Step 2: 实现 + 组件：角标 `<sup><a href="#source-n">n</a></sup>`，文末「Sources」有序列表，网址显示去掉 `https://`。
- [ ] Step 3: 页面：英文 `/resources` 和 `/resources/[slug]` 变成 async，`revalidate = 300`，`dynamicParams = true`（中文路由不动）；远程文章页显示发布日期，articleLd 带 published/updated，不显示网站通用免责声明；sitemap 加远程 slug。
- [ ] Step 4: `npx tsc --noEmit && npx eslint src && npm test && npm run build`；本地起服务看 `/resources` 和一篇文章。
