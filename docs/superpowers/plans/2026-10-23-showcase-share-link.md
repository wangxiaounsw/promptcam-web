# 主页预览分享链接 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 管理员在主页预览里生成「链接 + 6 位密码」，潜在客户不注册就能只读地看到那台手机里的主页。

**Architecture:**
- 新建一张表 `xhs_showcase_shares`，一家公司同一时间只有一条有效链接。
- 纯逻辑放在 `src/lib/studio/share.ts`，用 node:test 测：token、密码、状态、失败锁定、访问 cookie。
- 管理员接口 `/api/studio/showcase/share`。
- 公开页 `/p/[token]`：服务端组件读 cookie，密码对了才渲染。密码提交走 `/api/share/[token]`。
- 访问 cookie 的值等于 `sha256(token:password_hash)`。重新生成密码时，旧 cookie 自动失效，所以不需要新的环境变量。

**Tech Stack:** Next.js 15（app router）、Supabase（service key，开 RLS 但不加策略）、node:crypto（scrypt、sha256、timingSafeEqual）、node:test。

**Spec:** `docs/superpowers/specs/2026-10-23-showcase-demo-design.md`（「分享链接怎么做」一节和「Claude 自己做的决定」）

## Global Constraints

**链接与密码**
- 链接：`https://app.fordexa.com/p/<token>`。路径里不能出现 `rednote` / `xiaohongshu`。
- token：至少 128 位随机数，URL 安全。
- 密码：6 位数字，只在生成时显示一次；库里只存哈希。
- 到期：可选 7 / 30 / 90 天，默认 30。
- 同一条链接连续输错 10 次，锁 1 小时。

**客户能看到的页面**
- token 不对、过期、被关闭、被锁，一律只显示「链接无效或已过期」。
- 分享页 `noindex`，不被搜索引擎收录。只读，没有工作台导航，图片用一小时有效的签名链接。
- 手机画面里面印「效果预览 · 非真实账号」（工作台预览和分享页都印）；分享页手机下方加 Fordexa 署名。
- 不用任何小红书 logo、字标、App 图标。

**权限**
- 「分享给客户」只有管理员能用（`StudioUser.isAdmin`）。
- 主页预览页面本身的权限不变。
- 公司开通时不自动关闭链接。

**流程**
- 改动等 Shawn 说「提交」才 commit；迁移先给 Shawn 看，再执行。

## Review Focus

1. **重新生成密码后，旧 cookie 必须进不去。** 测试：`accessCookieValue` 用旧哈希算出的值，在新哈希下校验失败。
2. **cookie 还有效，但链接已过期或已关闭，必须拦住。** 测试：`shareState` 返回 `expired` / `revoked` 时，页面不渲染手机。
3. **第 10 次输错要锁，锁到期要能解，锁住期间输对也不行。** 测试：`recordFailure` 和 `shareState` 的边界。
4. **非管理员调分享接口要返回 403。** 测试：手动 curl，见 Task 3 Step 4。
5. **公司下面一张封面都没有时，分享页不能崩。** 测试：Task 4 手动验证空公司，显示空的主页。

---

### Task 1: 分享的纯逻辑 + 迁移

**Files:**
- Create: `src/lib/studio/share.ts`
- Create: `src/lib/studio/share.test.ts`
- Create: `supabase/migrations/20261023_showcase_shares.sql`

**Interfaces:**
- Produces（全部从 `src/lib/studio/share.ts` 导出）:
  - `SHARE_BASE = 'https://app.fordexa.com/p/'`
  - `SHARE_DAYS = [7, 30, 90] as const`，`DEFAULT_SHARE_DAYS = 30`
  - `MAX_FAILURES = 10`，`LOCK_MINUTES = 60`
  - `INVALID_LINK = '链接无效或已过期'`
  - `type ShareRow = { org_id: string; token: string; password_hash: string; expires_at: string; revoked_at: string | null; failed_count: number; locked_until: string | null; open_count: number; last_opened_at: string | null }`
  - `newToken(): string`：32 字节随机数，base64url 编码
  - `newPassword(): string`：6 位数字，补前导零，用拒绝采样避免偏差
  - `hashPassword(pw: string): Promise<string>`：存成 `scrypt$<saltB64>$<hashB64>`
  - `verifyPassword(pw: string, stored: string): Promise<boolean>`：用 timingSafeEqual 比较
  - `shareState(row: ShareRow | null, now: Date): 'ok' | 'missing' | 'expired' | 'revoked' | 'locked'`
  - `recordFailure(row: ShareRow, now: Date): Pick<ShareRow, 'failed_count' | 'locked_until'>`：第 `MAX_FAILURES` 次失败时，设 `locked_until = now + 60 分钟`，并把 `failed_count` 归零
  - `accessCookieName(token: string): string`：返回 `fx_share_<token 前 8 位>`
  - `accessCookieValue(token: string, passwordHash: string): string`：`sha256(token + ':' + passwordHash)` 的 hex
  - `hasAccess(cookie: string | undefined, row: ShareRow): boolean`：用 timingSafeEqual 比较
  - `parseDays(v: unknown): number`：不在 `SHARE_DAYS` 里就返回 30

- [ ] **Step 1: 写测试** `src/lib/studio/share.test.ts`（照 `showcase.test.ts` 的写法，import `./share.ts`）
  - `newToken` 返回值匹配 `/^[A-Za-z0-9_-]{43}$/`；两次调用结果不同。
  - `newPassword` 调 200 次，每次都匹配 `/^\d{6}$/`。
  - `hashPassword('123456')` 之后：`verifyPassword('123456', h)` 为 true，`verifyPassword('123457', h)` 为 false；同一个密码两次哈希结果不同。
  - `shareState`：
    - `null` → `'missing'`
    - `revoked_at` 有值 → `'revoked'`（即使没过期也一样）
    - `expires_at` 早于 now → `'expired'`
    - `locked_until` 晚于 now → `'locked'`
    - `locked_until` 早于 now → `'ok'`
  - `recordFailure`：
    - `failed_count` 为 8 时，返回 `{ failed_count: 9, locked_until: null }`
    - `failed_count` 为 9 时，返回 `{ failed_count: 0, locked_until: now + 60 分钟 }`（ISO 字符串）
  - `hasAccess`：
    - `accessCookieValue(t, h1)` 在 `password_hash = h1` 的 row 上为 true，换成 `h2` 后为 false
    - `undefined` 为 false
  - `parseDays`：`7 → 7`，`'90' → 90`，`5 → 30`，`undefined → 30`。

- [ ] **Step 2: 运行，确认失败**
  Run: `npm test`
  Expected: share.test.ts 报找不到模块。

- [ ] **Step 3: 实现 `src/lib/studio/share.ts`**
  - 用 `node:crypto` 的 `randomBytes` / `scrypt`（promisify）/ `createHash` / `timingSafeEqual`。
  - 文件头注释写明：只能在服务端用。

- [ ] **Step 4: 运行，确认通过**
  Run: `npm test`
  Expected: 全部 PASS。

- [ ] **Step 5: 写迁移** `supabase/migrations/20261023_showcase_shares.sql`
  - 新建表 `xhs_showcase_shares`：
    - `org_id uuid primary key references public.organizations(id) on delete cascade`
    - `token text not null unique`
    - `password_hash text not null`
    - `expires_at timestamptz not null`
    - `revoked_at timestamptz`
    - `failed_count integer not null default 0`
    - `locked_until timestamptz`
    - `open_count integer not null default 0`
    - `last_opened_at timestamptz`
    - `created_by uuid`
    - `created_at timestamptz not null default now()`
  - `enable row level security`，不加任何策略。
  - 头部注释照 `20261021b_xhs_showcase.sql` 的写法：说明用途、只走 service key。

- [ ] **Step 6: 停下，把迁移给 Shawn 看。** 他同意之后，由他（或在他的指示下）对 Supabase 执行。没执行之前，Task 3 和 Task 4 都没法在线上验证。

- [ ] **Step 7: Commit（等 Shawn 说「提交」）**
  ```bash
  git add src/lib/studio/share.ts src/lib/studio/share.test.ts supabase/migrations/20261023_showcase_shares.sql
  git commit -m "feat: 主页预览分享链接的 token、密码和锁定规则"
  ```

### Task 2: 读主页数据的函数搬出接口文件

**Files:**
- Create: `src/lib/studio/showcase-server.ts`
- Modify: `src/app/api/studio/showcase/route.ts`（把 `Row`、`NoteRow`、`toProfile`、`load` 搬出去）

**Interfaces:**
- Produces: `loadShowcase(orgId: string): Promise<ShowcaseData>`（`src/lib/studio/showcase-server.ts`）。
  - 行为和原来的 `load` 完全一样：签名链接 3600 秒；签不出来就抛错。
- `toProfile` 也一起导出：`route.ts` 的 PATCH 用不到它，但 `toRow` 留在 route 里。

- [ ] **Step 1: 搬代码。** `route.ts` 改为 `import { loadShowcase } from '@/lib/studio/showcase-server'`，`respond()` 调用它。不改任何行为。
- [ ] **Step 2: 类型检查和测试**
  Run: `npx tsc --noEmit -p . && npm test`
  Expected: 都通过。
- [ ] **Step 3: 手动验证。** `npm run dev`，以管理员身份打开 `/studio/showcase`：主页和封面照常显示，改一个字段能保存。
- [ ] **Step 4: Commit（等 Shawn 确认）**
  `git commit -m "refactor: 主页预览读数据的函数搬到 lib，分享页也要用"`

### Task 3: 管理员分享接口

**Files:**
- Create: `src/app/api/studio/showcase/share/route.ts`

**Interfaces:**
- Consumes:
  - Task 1 的全部导出
  - `requireStudioUser`、`json`（`@/lib/studio/server`）
  - `admin`（`@/lib/auth`）
- Produces（Task 5 的面板会调用）:
  - `type ShareInfo = { url: string; expiresAt: string; active: boolean; openCount: number; lastOpenedAt: string | null }`，从 `src/lib/studio/share.ts` 导出（放回 Task 1 的文件里）。
  - `active` 在 `shareState` 为 `ok` 或 `locked` 时为 true。
  - 三个接口：
    - `GET` → `{ share: ShareInfo | null }`
    - `POST { days?: number }` → `{ share: ShareInfo, password: string }`：upsert 这一行，把 `failed_count`、`locked_until`、`open_count`、`last_opened_at`、`revoked_at` 全部清空。
    - `DELETE` → `{ share: ShareInfo | null }`：设 `revoked_at = now`。

- [ ] **Step 1: 实现。**
  - 鉴权：`requireStudioUser`。不是 `user.isAdmin` 就返回 `403 { error: 'Not authorised.' }`；没有 `orgId` 就返回 `400 { error: '先选一家公司' }`。
  - 一律按 `user.orgId` 查。
  - 数据库出错返回 `502 { error: '保存失败' }`。
- [ ] **Step 2: 类型检查**
  Run: `npx tsc --noEmit -p .`
  Expected: 通过。
- [ ] **Step 3: 手动验证（迁移已执行之后）**
  - 管理员：POST 拿到 `url` 和 6 位 `password`。
  - 再 GET：没有 `password` 字段。
  - DELETE 之后再 GET：`active: false`。
- [ ] **Step 4: 手动验证非管理员。** 用一个已开通公司的普通成员 token 请求 GET，应该返回 403。
- [ ] **Step 5: Commit（等 Shawn 确认）**
  `git commit -m "feat: 管理员生成、关闭主页预览分享链接"`

### Task 4: 公开分享页 + 密码接口 + 手机里的标记

**Files:**
- Create: `src/app/p/[token]/page.tsx`（服务端组件）
- Create: `src/app/p/[token]/PasswordForm.tsx`（client）
- Create: `src/app/p/[token]/SharedPhone.tsx`（client：算缩放比例，渲染 `Phone`）
- Create: `src/app/api/share/[token]/route.ts`
- Modify: `src/app/studio/showcase/Phone.tsx`、`phone.module.css`（加 `badge` 属性）
- Modify: `src/app/studio/showcase/page.tsx`
  - 传 `badge`；
  - 删掉手机下方原来那行「预览示意，非小红书官方页面」，因为画面里已经有标记了。
- Modify: `next.config.ts`（给 `/p/:path*` 加 `X-Robots-Tag: noindex, nofollow` 响应头）

**Interfaces:**
- Consumes:
  - `loadShowcase`（Task 2）
  - Task 1 的 `shareState`、`verifyPassword`、`recordFailure`、`accessCookieName`、`accessCookieValue`、`hasAccess`、`INVALID_LINK`
- Produces:
  - `Phone` 新增可选属性 `badge?: string`。有值时，在状态栏下面画一条半透明横条，文字居中、白字、13px。
  - 常量 `PREVIEW_BADGE = '效果预览 · 非真实账号'`，从 `src/lib/studio/showcase.ts` 导出。

- [ ] **Step 1: 改 `Phone`。** 加上 `badge` 属性和样式。工作台的预览也传 `PREVIEW_BADGE`。

- [ ] **Step 2: 写密码接口** `POST /api/share/[token]`，请求体 `{ password }`。
  - 先按 token 查出这一行，用 `shareState` 判断。不是 `ok` 就返回 `404 { error: INVALID_LINK }`。
  - 密码不对：写回 `recordFailure` 的结果。这次失败触发了锁定的话，返回 `404 { error: INVALID_LINK }`，否则返回 `401 { error: '密码不对' }`。
  - 密码对：
    - 清零 `failed_count`；
    - set-cookie：名字是 `accessCookieName(token)`，值是 `accessCookieValue(token, password_hash)`，属性 `httpOnly`、`secure`、`sameSite=lax`、`path=/p/<token>`、`expires = expires_at`；
    - 返回 `{ ok: true }`。

- [ ] **Step 3: 写分享页** `src/app/p/[token]/page.tsx`
  - `metadata`：`robots: { index: false, follow: false, nocache: true }`，title 是「主页效果预览」。
  - Next 15 里 `params` 和 `cookies()` 都是 Promise，都要 await。
  - 查行：
    - `shareState` 不是 `ok` → 只渲染一句 `INVALID_LINK`。
    - `hasAccess((await cookies()).get(name)?.value, row)` 为 false → 渲染 `<PasswordForm token=… />`。
    - 都通过 → `open_count + 1`、`last_opened_at = now`；`loadShowcase(row.org_id)`；渲染 `<SharedPhone data=… />`，下面一行 `Fordexa 制作`。
  - `loadShowcase` 抛错时，显示「图片暂时取不到，刷新一下再试」。
  - 页面背景用浅灰，手机居中。
  - 页面套的是根 layout，不经过 `(site)` 和 `studio`。

- [ ] **Step 4: 写 `PasswordForm`**
  - 一个 6 位数字输入框（`inputMode="numeric"`、`maxLength={6}`），加一个「查看」按钮。
  - 提交到 `/api/share/<token>`。成功就 `router.refresh()`；失败就显示接口返回的 `error`。

- [ ] **Step 5: 加响应头。** `next.config.ts` 的 `headers()` 给 `/p/:path*` 加 `X-Robots-Tag: noindex, nofollow`。

- [ ] **Step 6: 检查**
  Run: `npx tsc --noEmit -p . && npm test && npm run build`
  Expected: 都通过。

- [ ] **Step 7: 手动验证（`npm run dev`，迁移已执行）**
  1. 用 Task 3 生成一条链接，在无痕窗口打开：先显示密码框；输错显示「密码不对」；输对显示手机，画面里有标记。
  2. 刷新页面，不用再输密码。
  3. 管理员重新生成之后，无痕窗口刷新：又回到密码框。
  4. 管理员关闭链接之后刷新：显示「链接无效或已过期」。
  5. 随便改一个 token：显示「链接无效或已过期」。
  6. 连续输错 10 次：第 10 次之后显示「链接无效或已过期」。
  7. 在一家一张封面都没有的公司生成链接：页面能正常打开，显示空的主页。
  8. `curl -I` 分享页：响应头里有 `X-Robots-Tag`。

- [ ] **Step 8: Commit（等 Shawn 确认）**
  `git commit -m "feat: 主页预览分享页：链接加密码查看，画面里标「效果预览」"`

### Task 5: 工作台里的「分享给客户」面板

**Files:**
- Create: `src/app/studio/showcase/SharePanel.tsx`
- Modify: `src/app/studio/showcase/page.tsx`（左栏最下面，只在 `ctx?.me.isAdmin` 为 true 时渲染 `<SharePanel />`）

**Interfaces:**
- Consumes:
  - Task 3 的接口和 `ShareInfo`
  - `studioFetch`、`send`、`errorText`（`../api`）
  - `showToast`（`../ui`）
  - `SHARE_DAYS`、`DEFAULT_SHARE_DAYS`

- [ ] **Step 1: 实现面板。** 一个 section，标题「分享给客户」，样式照 page.tsx 里「账号」那个 section 的 class。
  - **没有链接，或者链接已失效**：显示到期天数下拉框（7 / 30 / 90 天，默认 30）和按钮「生成链接和密码」。
  - **刚生成完**：
    - 显示链接和密码，各带一个「复制」按钮；
    - 下面一行提示「密码只显示这一次，链接和密码请分开发」。
  - **已有有效链接**：
    - 显示链接，带「复制」按钮；
    - 显示「X 月 X 日到期」「打开过 N 次，最近一次 …」，没打开过就显示「还没打开过」；
    - 两个按钮：「重新生成」和「关闭链接」。点「重新生成」之前要确认，用页面内的确认，不要用 `window.confirm`。
  - 当前切换的公司变了，就重新 GET 一次。
- [ ] **Step 2: 检查**
  Run: `npx tsc --noEmit -p . && npm run build`
  Expected: 通过。
- [ ] **Step 3: 手动验证**
  - 管理员能看到面板，走一遍「生成 → 复制 → 重新生成 → 关闭」。
  - 用普通成员账号看不到面板。
- [ ] **Step 4: 汇报「已改好未提交，等你确认」，停下。**
  `git commit -m "feat: 主页预览加「分享给客户」"`
