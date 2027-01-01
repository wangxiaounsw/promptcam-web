# promptcam-web（app.fordexa.com）

Fordexa 口播助手的网站和接口。手机 App 在 `~/projects/prompter`（Flutter），两边共用同一个 Supabase 和同一套设计令牌（`src/app/globals.css` 对齐 App 的 `lib/theme.dart`）。

- 技术栈：Next.js 15（App Router）+ React 19 + Tailwind CSS 4 + TypeScript，`@supabase/supabase-js`
- GitHub：`wangxiaounsw/promptcam-web`，分支 `main`
- 客户公司也在用。各家公司的东西互相看不到，这一条不能破

## 目录

```
src/app/(site)/        公开网站：首页、/ideas、/login、/apply、/review、条款
src/app/admin/         登录后的工作台，全部在 /admin 下（2026-12-01 把 /studio、/confirm 并进来，旧地址在 next.config.ts 里跳转）
  StudioShell.tsx        外壳：左侧菜单（手机是底部标签），先问 /api/studio/me
  me/                    「我的」：ProfileCard、PromptCard、VoiceCard
  manage/                管理员的后台
src/app/api/studio/    工作台接口
src/app/api/admin/     后台接口（只给管理员）
src/app/api/camera/    手机 App 用的接口（转写令牌、删号等）
src/lib/               服务端公共件；src/lib/studio/ 是工作台的纯逻辑和 server.ts
src/components/        公开网站的页头、登录框等
scripts/               命令行工具（agent-sync、review、library-upload…）
supabase/migrations/   数据库改动的 SQL。早期的表在 prompter/supabase/ 里
```

## 权限怎么查

- 工作台接口都用 service key 查库，**没有 RLS 兜底**。每个接口先过 `requireStudioUser`（`src/lib/studio/server.ts`），再自己核对数据是不是这家公司的。
- 公司表 `organizations` 里有内部备注 `note`、风格提示词等。给浏览器的公司信息只带需要的列，不要 `select('*')`。

## 自己的公司 和 正在看的公司

两回事，别混：

- `ownOrgId`：这个人属于哪家公司（`profiles.org_id`）。一人最多一家，可以没有。
- `orgId`：正在看哪家公司。普通成员永远等于 `ownOrgId`；管理员可以用请求头 `x-studio-org` 切到别家（规则在 `src/lib/studio/scope.ts` 的 `pickViewingOrg`，非管理员带了也不认）。
- `/api/studio/me` 返回 `ownOrg`（自己的，「我的」页显示「所属公司」用）和 `viewing`（正在看的，顶上提醒条用）。`ownOrg` 是 null = 没挂公司；没有这一项 = 名字没查到，页面先不显示那一行。逻辑在 `src/lib/studio/me.ts`。
- 没挂公司、或公司没开通的人进不了工作台，只有管理员例外。

## 跑测试

```bash
npm test            # node 自带的测试，跑 src/**/*.test.ts 和 scripts/**/*.test.mjs
npx tsc --noEmit    # 类型检查
```

- 测试只能测不依赖 `@/` 路径别名的纯逻辑文件（用相对路径加 `.ts` 后缀引入）。所以要测的逻辑从接口里拆到 `src/lib/` 下的纯函数里。
- 类型检查报「找不到 react-dom 的声明」之类，多半是 `node_modules` 旧了，`npm ci` 一下。

## 本地跑

- `.env.local` 里是**线上**的配置（变量名：`SUPABASE_URL`、`SUPABASE_PUBLISHABLE_KEY`、`SUPABASE_SERVICE_KEY`、`HOOK_SECRET`、`RESEND_API_KEY`、`GEMINI_API_KEY`、`DEEPSEEK_API_KEY`、`FISH_API_KEY`、`NOTION_TOKEN`）。直接 `npm run dev` 会连线上数据库。
- 只想看界面：启动时把这些变量换成假值（命令行里的环境变量优先于 `.env.local`），再在浏览器里把 `/api/**` 用假数据拦住。
- 这个文件夹是活的：crontab 每小时从这里跑 `scripts/agent-sync-cron.sh`（悉尼 06 点那次真跑）；这台机器上可能还有别人开着的 `next dev`。切分支、动 `node_modules` 之前想一下。
- 机器只有 8GB 内存，`next build` 吃紧时不跑。

## 选题同步（Notion 选题库 → Doesworks 话题管理，2027-01-01）

- crontab 每 10 分钟跑 `scripts/topic-sync-cron.sh`：选题库里 状态=要做、制作台编号为空 的行，建成 Doesworks 的话题（`review_items`，`ref` = Notion 页面 id），编号写回 Notion。只管新建，之后 Notion 再改不跟。
- 看状态：`node scripts/topic-sync.mjs --status`；日志 `~/logs/topic-sync.log`。先看会建什么：`node scripts/topic-sync.mjs`（默认试跑，不写）。
- 关掉：从 crontab 删掉那一行。
- 连续失败 3 次或 Notion 没权限会自己停住并通知会长，之后不再跑。查清原因后 `node scripts/topic-sync.mjs --clear-halt`。
- 密钥运行时从 `~/.env` 读（不是 `.env.local`）。

## 上线

- 推到 `main` 就由 Vercel 自动上线（Shawn 的说法，仓库里只有 `vercel.json` 指定了区域），客户马上看到。**没有 Shawn 同意不提交、不推送。**
- 云端这份的本地 `main` 没配上游分支：更新用 `git fetch` 再 `git merge --ff-only origin/main`。

## 工作台里两处容易踩的（2026-12-31）

**离开前提醒「不保存就离开？」**（`src/app/admin/leave.tsx`）
- 哪里有没保存的字，就在那个组件里调 `useUnsaved(有没有改动)` 登记；组件关了自动注销。
- 页面内换内容（点另一篇、切页签）之前先 `await leaveOk()`，返回 false 就别换。
- `<LeaveGuard />` 挂在 `StudioShell.tsx`，统一拦：点 `<a>` 链接、浏览器后退（有改动时往历史里垫一格）、刷新和关页面（只能用浏览器自带的提示，字改不了）。
- 自己处理点击、不真跳转的 `<a>` 要加 `data-no-guard`，否则会被当成离开再问一遍。
- 保存失败不要关编辑框：`useScriptEditor` 的 `save()` 返回有没有存上，存上了才收起。

**撤销「标为已录」要退回原来那一档**（`useScripts.ts` 的 `markRecorded` / `undoRecorded`）
- 触发器 `scripts_before_update`（`supabase/migrations/20261029_scripts_calendar.sql`）：status 改成 recorded 时把 stage 推到 recorded；只把 status 改回 ready 时，stage 一律落到 final，原来是 draft、refining 的回不去。
- 所以撤销不改 status，而是用日历接口 `PATCH /api/studio/posts/{id}`、`{edit:{stage: 点之前的 stage}}`：触发器看到只动了 stage，会自己把 status 带回 ready。不用动数据库。
- 稿子接口 `PATCH /api/studio/scripts` 不收 stage。稿子页的「✓ 已录（改回待录）」开关走的还是只改 status，退回去是「定稿」。
- 「已标为已录」要等存成功、重新读过列表之后再提示，不先在本地改。
