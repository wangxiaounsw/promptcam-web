# Bizzy 网站文章从 Fordexa 的 Supabase 发布

日期：2026-12-08　状态：Shawn 已确认（2026-12-08）

## 要做什么，为什么

Shawn 给 Bizzy 写的 15 篇英文文章已经在 Fordexa 的 Supabase（`nmgzcdeavkahegrbcrix`，`review_items` 表，kind = article，ref ep01–ep15），Tony 在 app.fordexa.com/admin/review 上审。现在要把它们放到 bizzyfinance.com.au 的 `/resources`（网站上叫 Guides）。

Shawn 要的是：以后发一篇、撤一篇，在桌面的「话题管理」里点一下就行，不用改 Bizzy 网站代码、不用部署。

## 目标

- Bizzy 网站 `/resources` 列表和文章页显示 Shawn 发布的文章，和现有 6 篇放在一起。
- 在「话题管理」里点「发布」，几分钟内网站上出现；点「撤下」，几分钟内消失。
- 只有 Tony 同意过的文章能发。

## 不做

- 不往 Bizzy 自己的数据库（`bizzy-crm`）里写东西，我们没有它的权限，也不该有。
- 不在网站上做编辑器。文章还是在制作台写、用 `push_review.py` 推进 Supabase。
- 不做中文版。这批文章只出英文，`/zh-hans/resources`、`/zh-hant/resources` 不变。
- 不做封面图（Bizzy 现有的文章卡片也没有图）。以后要加另说。
- 现有 6 篇写在代码里的文章不动、不搬家。

## 不能出的事（做到了也算失败）

- 没经 Tony 同意的稿子出现在客户网站上。
- 带 [L] 标记（要 Bizzy 确认的句子）的文章上线。
- 文章页露出中文内部笔记（出处里的 `fact` 字段、中文日期）。
- Fordexa 接口挂了，Bizzy 的 `/resources` 跟着打不开，或者已发布的文章变成 404。
- Bizzy 网站需要存任何 Fordexa 的 key。

## 考虑过的做法

| 做法 | 好处 | 问题 | 结论 |
|---|---|---|---|
| **A. Fordexa 出一个公开只读接口，Bizzy 网站定时去读** | 文章留在原地；发布不用部署；Bizzy 不需要 key | Bizzy 网站要改一次代码 | **选这个**（Shawn 2026-12-08 同意） |
| B. 每次把文章粘进 Bizzy 的 `articles.ts` | 不用新接口 | 每篇都要改代码、部署、找 Tony 批准；不是用 Supabase 管 | 不要 |
| C. 写进 Bizzy 自己的数据库 | Bizzy 网站读自己的库 | 我们没有权限 | 做不了 |

## 怎么做

### 1. Supabase（Fordexa）

`review_items` 加两列（迁移，线上执行要 Shawn 同意）：

- `web_slug text`：网址里的那段，如 `car-loan-balloon-payments`。第一次发布时从标题生成，之后不再变（标题改了网址也不变，免得旧链接失效）。同一家公司内唯一。
- `web_published_at timestamptz`：发布时间；null = 没发布。

为什么不用昨天加的 `archived_at`（「已发布」归档）：`push_review.py` 推新版本时会清空 `archived_at` 让 Tony 重审，用它当开关的话，一改稿网站上的文章就会消失。两件事分开：网站发布另记一列。发布到网站时，如果 `archived_at` 还是空的，顺手填上，审稿页照样归到「已发布」。

### 2. 公开接口（promptcam-web，app.fordexa.com）

`GET /api/public/articles/<org id>`，不用登录，只返回同时满足这几条的文章：

- kind = article，`web_published_at` 不为空；
- `decision = 'agree'`（Tony 同意过）；
- 正文里没有 `[L]`。

即使有人在库里把一篇没同意的文章标成发布，接口也不会给出去。

返回每篇：`slug`、`title`、`description`、`category`、`publishedAt`、`updatedAt`、`body`（处理后的 Markdown）、`sources`（只含英文能用的部分）。

处理规则：

- **description**：正文第一段，去掉 Markdown 和 (F#)，截到 160 字以内（用在列表卡片和搜索结果摘要）。
- **正文结尾**：去掉最后的署名行 `*Bizzy Finance*`；文章自己的免责声明保留（每篇写法不同，有的提到税务师）。
- **出处**：接口把 (F#) 换成 `[^n]` 角标，`sources` 按编号给出 `{ n, url }`，见下面「Shawn 定的」第 2 条。

缓存：响应带 `Cache-Control: s-maxage=60, stale-while-revalidate=60`（撤下要在一两分钟内生效，所以不能长缓存）。

网址规则（审查后加的）：必须符合 Bizzy 网站认的格式 `^[a-z0-9]+(-[a-z0-9]+)*$`，不合格的接口不给出去；避开 Bizzy 自带 6 篇的网址（重名时网站会显示自带那篇），撞了就加 `-2`；标题里没有英文字母数字的不能发。

### 3. 话题管理（Claude 桌面页面）

加一栏「Bizzy 文章」，直接读 `review_items`（和现在读 `topic_cards` 一样走 Supabase 连接器）：

- 每篇一行：集号、标题、分类、Tony 的表态、有没有 [L]、网站状态（未发布 / 已发布于某日 + 网址）。
- 按钮「发布到网站」：只有 Tony 同意且没有 [L] 时能点，否则灰着并写明原因。点了执行一条 UPDATE（填 `web_published_at`，第一次发布时生成 `web_slug`）。
- 按钮「撤下」：清空 `web_published_at`，`web_slug` 保留（再发布还是原网址）。
- 「话题管理」原来标着「草图 · 只读」，改完之后只有这一栏会写数据库，话题那几栏照旧只读。连接器第一次写库时可能会让 Shawn 点允许。

`push_review.py` 加一条同样作用的命令作为备用：`python push_review.py web 07`、`python push_review.py unweb 07`。

### 4. Bizzy 网站（bizzy-website 仓库）

- 新文件 `src/lib/remoteArticles.ts`：在服务器上读 Fordexa 接口（地址写成常量，不加环境变量，免得要动 Bizzy 的 Vercel 设置），`revalidate: 60`。格式不对的条目丢掉。读不到接口时：构建阶段当作没有远程文章（构建不依赖 Fordexa）；线上运行时抛错，让 Next 继续用上一次生成好的页面，已发布的文章不会变 404。自带的 6 篇永远不受影响。
- 把 Markdown 正文转成网站现有的排版：`##` / `###` 标题、段落、`- ` 列表、`**粗体**`、链接、出处角标。自己写一个小转换器（正文格式很简单，不加依赖），有测试。
- `ResourcesView`：新文章排在前面（按发布时间新到旧），然后是原来的 8 篇。slug 和原有文章重名时原有的优先。
- `ArticleView` 和 `/resources/[slug]`：除了代码里的文章，也认得远程文章；`dynamicParams` 改为允许，页面每分钟重新生成。撤下的文章一两分钟后变 404（很久没人访问时，第一个访客可能还看到一次旧页面）。中文路径 `/zh-hans|zh-hant/resources/<slug>` 也能打开这篇英文文章（选过中文的访客会被自动转过去），canonical 指向英文页。
- 文章页显示发布日期；结构化数据（Article）加 `datePublished`、`dateModified`。这批文章有真实日期，符合 Bizzy CLAUDE.md「有真实日期才放日期」。
- `sitemap.ts` 加上远程文章（只列英文，带最后更新时间）。
- `public/llms.txt` 是静态文件，第一版不动；以后需要再改成动态。
- 跑 Bizzy 规定的检查：`npx tsc --noEmit && npx eslint src && npm test && npm run build`。

## 上线顺序

1. Fordexa：迁移 + 接口 + 话题管理那一栏。本地看过，Shawn 说「推」再提交、部署。
2. 先发 1 篇（建议 ep01，Tony 已同意），用接口确认返回的内容。
3. Bizzy：在新分支上改，本地跑起来给 Shawn 看（本地读线上接口）。
4. Bizzy 的 `main` 一推就上 bizzyfinance.com.au，而且它的 CLAUDE.md 写明动线上网站要 Tony 明确同意。所以合并到 `main` 之前要 Tony 点头，由 Shawn 去问。推分支和合并都要 Shawn 确认。

## Shawn 定的（2026-12-08）

1. **[L] 标记：带 [L] 的不能发布。** Tony 确认过那句话后，Shawn 在制作台把 [L] 去掉、重推，才能发。话题管理里的按钮、接口都按这条挡。
2. **出处：放到网站上，改成角标。** 正文里的 (F3) 换成上标数字 [1][2]（按在文中第一次出现的顺序编号，同一出处再出现用同一个数字），点了跳到文末「Sources」。Sources 只列有网址的出处，显示网址（如 moneysmart.gov.au/loans/car-loans，可点），不放中文说明和日期；没有网址的出处（如法条）角标去掉。

## 实现时定的（Claude 的决定）

- 角标显示成 [1] 这种带方括号的上标，免得贴在金额后面看成数字（$6,353¹⁰）。
- 编号跟网址走：两个 F 指向同一页，同一个数字，Sources 只列一次。
- 网址只用标题冒号/问号前半句（至少 3 个词），如 `car-loan-balloon-payments`。
- 已发布的文章改稿重推：Tony 的表态被清空，文章先从网站下来；Tony 再次同意（且没有 [L]）后自动回到网站，不用再点发布。

## 留给实现时定的

- slug 生成规则（小写、连字符、去掉问号和 "in Australia" 这类尾巴与否）。
- Markdown 转换器的具体写法和测试用例。
- 接口出错时的日志格式。

## 第二轮（2026-12-08，Shawn 定）：排日历、封面、改名 Blog

- **排日历**：Shawn 在「话题管理」给每篇排上网站的日子，Tony 在 app.fordexa.com 审稿页看到「排在 X 月 X 日上 bizzyfinance.com.au」再表态。日子到了 + Tony 同意 + 没有 [L]，网站自动显示；只发网站，不碰社交平台（Shawn：「只发网站」）。
  - 不加字段也不加定时任务：`web_published_at` 改成「排的上线时间」，可以是将来；公开接口只给 `web_published_at <= now()` 的。网站每分钟读一次，日子一到就出来。
  - 上线时间 = 当天悉尼时间早上 7 点（Claude 的决定）。
  - 排期不等 Tony，也不再碰 `archived_at`：Tony 在审稿页一直看得到这篇，上线后改成别的选择，一分钟内从网站撤下。
  - 过了日子还没同意：不发，等他同意的那一刻上；话题管理标红。
  - 制作台：`python push_review.py web 07 08 2026-12-15`（不带日期 = 现在），`unweb 07`。
- **封面**：`封面样稿/文章封面/epNN-wide.png`（1200×630）转 JPEG 传到公开桶 `article-images/web/<org>/epNN-<hash>.jpg`，地址存 `review_items.web_cover`（`python push_review.py web-covers 07`）。网站列表卡片、文章页顶部、分享图（og:image）都用它；网站只认 Fordexa 存储上的图片地址。自带 6 篇没有封面，卡片上是品牌黄色块。
- **改名 Blog**：页面显示的名字改成 Blog（中文「博客」），网址仍是 `/resources`——自带 6 篇已经在这个网址下，旧站的 `/blog` 也已经 308 跳到这里（Claude 的决定）。
- 上线顺序：先在线上数据库加 `web_slug`、`web_published_at`、`web_cover` 三列，再部署 Fordexa；反过来审稿页会读不到。
