# 审稿页：列表筛选 + 自动归档（2026-12-07）

## 为什么

Bizzy 的审稿页内容越来越多：话题 42 个（全部表过态）、文章 15 篇（9 篇等看）、以后还会更多。
- 文章、图文、近期方向的左边列表是一长排卡片，没有筛选；手机上要先滑过整排才看到正文。
- 处理完的东西不会离开：不同意的话题、写成文章的话题、发出去的文章一直在列表里；口播稿反过来，录完就看不到了。

目标：Tony 打开任何一栏，第一眼看到的只是「还要他处理的」；处理完的收进归档，能回看，不能改。

## 不做

- 不给 Tony 加「归档」按钮，归档全部按状态自动发生。
- 不做搜索框（几十条的量，筛选就够）。
- 话题栏不改成左右两栏，还是一张张卡（话题短，一屏能看好几个）。

## 决定（Shawn 2026-12-07）

- 归档内容对客户只读：不能改表态、不能留新意见。管理员仍可操作（包括把一条拿回来）。

## 一、列表筛选（文章、图文、近期方向三栏共用 `ReviewItems`）

左边列表顶上：
1. **状态筛选**：`等你看 N · 同意 N · 不同意 N · 以后再说 N · 全部 N`（数为 0 的也显示，按钮置灰）。默认停在「等你看」；「等你看」为 0 时默认「全部」。表态之后这一篇按新状态移走，右边正文保持不动，直到点下一篇。
2. **分类下拉**：只在这一栏有两种以上分类时出现。选项来自数据（见「数据」），外加「全部分类」。
3. **手机（< md）**：整排卡片换成一个原生 `<select>`（选项文字：标题 + 状态），上面同样有状态筛选和分类下拉。桌面保持卡片列表，`sticky`。
4. 列表底部：「已归档 N 篇」，点开在列表里展开归档的几篇（灰色，标「已归档 · 原因」）。

筛选状态只放在组件 state，不进 URL、不存数据库。

## 二、自动归档

一条内容「已归档」的规则（纯函数 `archiveReason(item, now)`，放 `src/lib/studio/review-items.ts`，有测试）：

| 类型 | 归档条件 | 显示的原因 |
|---|---|---|
| 话题 | `done_ref` 有值（已写成某一集） | 已写成第 07 集 |
| 话题 | 选了「不同意」超过 24 小时 | 不做 |
| 文章 / 图文 | `archived_at` 有值（管理员标成已发布） | 已发布 |
| 近期方向 | 有更新的一条近期方向 | 已被新方向替代 |

- 「不同意」留 24 小时再归档，是给 Tony 点错时改回来的时间（我的决定，可改）。
- 「以后再说」不归档，一直留在列表里。
- 文章「同意」但没发布的，留在「同意」那一栏，不归档。

**话题栏**：只列没归档的（同意了还没写的、以后再说的、等你看的）；底部「已处理 N 个」默认折叠，展开后一行一个：标题 + 原因（「已写成第 07 集」可点，跳到文章栏的那一篇）。

**口播稿**：现在只列 `stage` 为 draft/final 且未录的稿子（`reviewable()`），这个不变。接口另外返回「已录」的稿子（`review_base` 不为空、kind=video，且 `status='recorded'` 或 `stage` 为 cut/published），左边列表底部「已录 N 篇」，展开可看全文，只读（不显示修改全文、念一遍、确认按钮和意见输入框，已有的意见照常显示）。

**只读的执行**：在接口里做，不只是藏按钮。`review-items` 的 `decide`、`note` 和 `confirm` 的 PATCH/POST 碰到已归档 / 已录的内容，客户返回 400「这一条已经归档了，有想法请联系 Shawn」；管理员不受限。

## 数据

`review_items` 加三列（一个 migration）：
- `category text null`：文章分类，例如 `车贷`、`生意用车和 GST`、`生意贷款`。
- `done_ref text null`：话题写成了哪一集，例如 `ep07`。
- `archived_at timestamptz null`：文章、图文标成已发布的时间。

不加新表，不改已有列。RLS 不变（这几张表只走 service key）。

## 制作台（`push_review.py`）

- 推文章时写 `category`：取 `集.json` 新加的字段 `review_category`（每集一个，15 集先填好：车贷 06/07/08/09/12/13，生意用车和 GST 01/02/04/10/11/14/15，生意贷款 03/05）。
- 推文章时写话题的 `done_ref`：从 `文章.md` 中文头部的「选题 N」读出编号（可以有多个，如「选题 3 和 30」），找 `kind='topic'` 且 `position = N` 的话题，设 `done_ref = epNN`。找不到就提示，不报错。现有 07–15 补一次即可（07→3、30；08→31；09→4；10→17；11→18；12→6；13→7；14→20；15→21）。
- 新命令 `python push_review.py published 07 08`：把这几篇文章的 `archived_at` 设成现在；`unpublish 07` 清掉。

## 改动的文件

- `supabase/migrations/<时间>_review_items_archive.sql`（新）
- `src/lib/studio/review-items.ts`：类型加 `category`、`doneRef`、`archivedAt`、`archive`；`archiveReason()`、`filterCounts()`
- `src/lib/studio/review-items.test.ts`：归档规则（含 24 小时边界、以后再说不归档、近期方向被替代）、各状态计数
- `src/app/api/studio/review-items/route.ts`：读新列；客户对已归档内容的 decide/note 返回 400
- `src/app/admin/review/ReviewItems.tsx`：状态筛选、分类下拉、手机下拉、归档区；话题栏的「已处理」折叠区
- `src/app/api/studio/confirm/route.ts` + `src/lib/studio/review.ts`：返回已录稿子；客户改已录稿子返回 400
- `src/app/admin/review/ConfirmPage.tsx`：「已录 N 篇」和只读视图；Tab 上的「N 个等你看」只算没归档的
- 制作台 `push_review.py`、`集.json`（在 Bizzy 项目文件夹里，不在这个仓库）

## 验证

- `npm test`（新测试）、`tsc`、`next build`。
- 本地 dev 用 Bizzy 账号看三种情况：桌面宽屏、手机宽度（390px）、管理员视角。本地连的是正式数据库，migration 要先上，所以 migration 单独确认后再跑。
- Shawn 本地看过说「推」才提交和部署。

## 顺序

1. migration（要 Shawn 确认，改的是正式数据库）
2. 纯函数 + 测试
3. 接口
4. 页面
5. 制作台补数据（07–15 的 category 和话题 done_ref）
6. 本地预览给 Shawn 看
