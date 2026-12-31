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

## 上线

- 推到 `main` 就由 Vercel 自动上线（Shawn 的说法，仓库里只有 `vercel.json` 指定了区域），客户马上看到。**没有 Shawn 同意不提交、不推送。**
- 云端这份的本地 `main` 没配上游分支：更新用 `git fetch` 再 `git merge --ff-only origin/main`。
