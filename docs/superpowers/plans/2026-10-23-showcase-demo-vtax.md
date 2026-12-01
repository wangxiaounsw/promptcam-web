# 主页预览演示素材（第一家 Vtax）Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 用 Vtax 的 logo、周会计的照片和会计话题，做出 20 到 24 张统一风格的封面，连同主页信息一起导入后台 Vtax 公司的主页预览；同时把整个流程写成 skill `xhs-cover` 的流程 C「演示」。

**Architecture:**
- 封面系统（xhs-video）加一个可选的 `palette`：外框、底色、高亮、文字、图表重点、实拍封面的标签色都从这里读。没有 `palette` 的品牌（王小墨）完全不变。
- 配色由 `src/covers/palette.ts` 从主色推出 3 套。
- 人物照用 chatgpt-imagegen 生成，再用现有的 `pose_prep.py` / `photo_prep.py` 抠图。
- 封面写成 `covers.json`，用 `render_covers.mjs` 渲染。
- 导入脚本放在 promptcam-web，用 service key 写库，图片路径照 `showcasePath` 的规则。

**Tech Stack:** Remotion 4（xhs-video）、node:test、Python + Pillow + rembg、Notion MCP（话题清单）、chatgpt-imagegen skill、supabase-js。

**Spec:** `docs/superpowers/specs/2026-10-23-showcase-demo-design.md`（「演示素材怎么做」一节）

## Global Constraints

**流程**
- 两个仓库（xhs-video、promptcam-web）的改动都等 Shawn 说「提交」才 commit。
- 写线上数据库（导入）之前，先 dry-run 给 Shawn 看，他同意了才真正写。

**配色与封面**
- 没写 `palette` 的品牌，渲染结果必须和改动前完全一样（王小墨）。
- 封面上不放网址和域名；不印「样例」（`draft: false`），因为分享页上已经有「效果预览 · 非真实账号」。
- 字体只用思源黑体、思源宋体、阿里妈妈数黑体；英文和数字可以用 Geist（开源）。

**Vtax 素材**
- 主色 `#b19453`，渐变到 `#c2aa6d`。
- logo：`C:/Users/habit/Local Sites/vtax/public/logo.png`。
- 周会计照片：`C:/Users/habit/Local Sites/vtax/public/周会计.png`（白衬衫、双臂交叉）。
- 演示文件夹：`C:/Users/habit/OneDrive/04-Obsidian项目/4.10-AU_Guide_App/76-小红书视频/演示/vtax/`。
- 原始照片放在 `76-小红书视频/素材库/周会计/`。
- 人物文件夹（xhs-video `public/covers/` 下）：
  - 动作照：`zhouyun/`、`zhouyun-sticker/`
  - 场景照：`zhouyun-real/`
  - 编号沿用 p01–p14 和 sNN 的含义（见 `xhs-cover/references/layouts.md` 的 pose 表）。

**话题与主页数据**
- 话题：Notion 话题清单 `collection://9d17e7ff-6954-4882-b6f1-077fbc5a62f8`，行业包含「会计」，状态不是「不要」，选 20–24 条。
- 视频大约七成、图文三成；相邻两条不用同一种版式；每条只出一张。
- 粉丝几百，每篇几十个赞（Shawn 2026-10-23 定）。

## Review Focus

1. **金色太浅，白字压在金色图表上看不清。** `palette.ts` 必须把渐变的深色那一端压暗，直到和白字的对比度 ≥ 3。测试：`derivePalettes('#b19453')` 每一套都满足。
2. **logo 是黑白或接近灰色。** `derivePalettes` 遇到饱和度很低的主色时，要回到中性配色，而不是推出一片灰。测试：`derivePalettes('#808080')` 返回 3 套，而且对比度都合格。
3. **导入脚本跑两次，封面翻倍。** 导入要先清掉这家公司原有的笔记行和图片。测试：`planImport` 的输出里同时有「删旧」和「插新」。
4. **公司名不唯一或者写错。** 导入时按名字查公司：找不到，或者找到多家，都要报错停下。测试：`pickOrg` 在 0 条、2 条时抛错。
5. **AI 生成的周会计脸不像她本人。** 每轮生成完都拼总览图，和原照片放在一起对比；不像就只改那一条 prompt 重来，同一条失败两次就拿给 Shawn 看（Task 5）。

---

### Task 1: 封面支持品牌配色 `palette`

**Files:**
- Create: `xhs-video/src/covers/palette.ts`
- Create: `xhs-video/tests/palette.test.mjs`
- Modify: `xhs-video/src/covers/spec.ts`（`CoverSpec` 加 `palette?: Palette`）
- Modify: `xhs-video/src/covers/PhotoCover.tsx`（`PhotoSpec` 加 `palette?: Palette`）
- Modify: `xhs-video/src/covers/kit.tsx`（`Page` 接收 `palette`）
- Modify: `xhs-video/src/covers/KitCover.tsx`（把 `spec.palette` 传给 `Page`）

**Interfaces:**
- Produces（`src/covers/palette.ts`，不 import 任何东西，方便 node 直接测）:
  - `type Palette = { frame: string; band: string; page: string; hot: string; mark: string; onMark: string; bar: string; card: string; node: string; tint: string; ink: string; chip: string; chipInk: string }`
  - 各字段含义：
    - `mark` 可以是 CSS 渐变，只能当填充色用；
    - `chip` 是实拍封面的标签底色、高亮字色、外框色；
    - `chipInk` 是标签上的字色。
  - `contrast(a: string, b: string): number`：WCAG 对比度，只接受 `#rrggbb`。
  - `derivePalettes(primary: string, secondary?: string): { id: 'soft' | 'white' | 'cream'; palette: Palette }[]`：总是返回 3 套。
  - `markStops(p: Palette): string[]`：从 `mark` 里取出所有 `#rrggbb`，给测试和对比度检查用。

- [ ] **Step 1: 写测试** `tests/palette.test.mjs`（`import { contrast, derivePalettes, markStops } from '../src/covers/palette.ts'`）
  - `contrast('#000000', '#ffffff')` 约等于 21（误差 0.01）；`contrast('#ffffff', '#ffffff')` 为 1。
  - 对 `'#b19453'`、`'#FEC03A'`、`'#808080'`、`'#1E3A8A'` 各跑一次 `derivePalettes`。每一套都要满足：
    - `frame` 等于 primary（灰色的回退情况除外）；
    - `contrast(ink, page) >= 7`；
    - `contrast(ink, hot) >= 4.5`；
    - `markStops` 的每一个颜色，和 `onMark` 的对比度都 `>= 3`；
    - `contrast(chipInk, chip) >= 4.5`。
  - `derivePalettes('#b19453', '#c2aa6d')` 的 `mark` 是 `linear-gradient(135deg, …)`，两个端点都来自金色系：色相和 `#b19453` 相差不超过 20°。
  - `derivePalettes('#808080')` 的 `frame` 不是 `#808080`：饱和度低于 0.12 时回退到中性的深色外框 `#33261C`。

- [ ] **Step 2: 运行，确认失败**
  Run: `cd C:/Users/habit/xhs-video && node --test tests/palette.test.mjs`
  Expected: 找不到模块。

- [ ] **Step 3: 实现 `src/covers/palette.ts`**
  在 HSL 里推算。`mix(a, b, t)` 表示按 t 在两个颜色之间线性插值。
  - **文字颜色 `ink`**：色相取主色的色相，饱和度 0.35，亮度 0.15。
  - **图表重点 `mark`**：从 `darken(primary)` 渐变到 `secondary ?? lighten(primary, 0.12)`。两端分别逐步把亮度降 0.04，直到和 `#fff` 的对比度 ≥ 3。`onMark` 用 `#fff`。
  - **3 套配色**：

    | 套 | page | band | hot | tint | bar | card | node |
    |---|---|---|---|---|---|---|---|
    | soft | `mix(primary, #fff, .80)` | `#fff` | `#fff` | `primary` 透明度 .35 | `rgba(255,255,255,.6)` | `rgba(255,255,255,.55)` | `#fff` |
    | white | `#fff` | `mix(primary, #fff, .85)` | `mix(primary, #fff, .55)` | `mix(primary, #fff, .85)` | `#D3D3D3` | `#F0F0F0` | `#fff` |
    | cream | `mix(primary, #fff, .90)` | `#fff` | `mix(primary, #fff, .55)` | `mix(primary, #fff, .75)` | `mix(primary, #fff, .65)` | `#fff` | `#fff` |

  - **对比度不够的修正**：`contrast(ink, hot) < 4.5` 时，把 `hot` 往白色方向逐步调亮，直到达标。
  - **标签色**：`chip = primary`，`chipInk` 在 `ink` 和 `#fff` 中选对比度高的那个。如果两个都不到 4.5，就把 `chip` 调亮，直到 `ink` 在上面达到 4.5。

- [ ] **Step 4: 运行，确认通过**
  Run: `node --test tests/palette.test.mjs`
  Expected: PASS。

- [ ] **Step 5: 接进 `Page`**
  - `Page({ …, palette })`：有 `palette` 时，主题完全用 palette 里的值：`--kit-ink = palette.ink`，外层背景用 `palette.frame`，`band`、`page`、`tint`、`hot`、`mark` 等都从 palette 取。此时忽略 `page`、`mark`、`ink` 这几个参数。
  - 没有 `palette` 时，代码路径和现在完全一样。
  - 带 `palette` 时，只支持 `blobs` 和 `none` 两种纹理（其余几种纹理把黄色写死了），在注释里写清楚。
  - `KitCover` 把 `spec.palette` 传给 `Page`。

- [ ] **Step 6: 接进 `PhotoCover`**
  - 原来写死 `YELLOW` 的五处改成 `spec.palette?.chip ?? YELLOW`：外框背景、高亮词、`bigColor: "yellow"`、标签、`front` 第二行。
  - 标签和 `front` 第二行的字色改成 `spec.palette?.chipInk ?? INK`。

- [ ] **Step 7: 王小墨回归检查**
  - 改代码之前先渲染一遍基准：`node scripts/render_covers.mjs tmp/skill-test/covers.json`，把 `out/` 复制成 `out-before/`。
  - 改完再渲染一遍，用 Pillow 逐张比：`ImageChops.difference` 的最大值 ≤ 2（JPEG 允许一点点误差）。
  Expected: 8 张全部一样。
  Run: `npx tsc --noEmit -p .`

- [ ] **Step 8: Commit（等 Shawn 确认）**
  `git add src/covers/palette.ts tests/palette.test.mjs src/covers/spec.ts src/covers/kit.tsx src/covers/KitCover.tsx src/covers/PhotoCover.tsx`
  `git commit -m "feat: 封面支持品牌配色 palette，王小墨不变"`

### Task 2: 从 logo 取色 + 3 套配色样张

**Files:**
- Create: `xhs-video/scripts/logo_colors.py`
- Create: `xhs-video/tests/test_logo_colors.py`
- Create: `xhs-video/scripts/palette_samples.mjs`

**Interfaces:**
- Consumes: `derivePalettes`（Task 1）。
- Produces:
  - `python scripts/logo_colors.py <logo.png>`：打印 JSON `{"colors": ["#rrggbb", …]}`。
    - 最多 3 个颜色，按像素占比从高到低排；
    - 跳过透明像素、接近白色（亮度 > 0.92）和接近灰色（饱和度 < 0.12）的像素。
  - `node scripts/palette_samples.mjs <primary> [secondary] <outDir>`：写出 `<outDir>/covers.json`。
    - 3 套配色 × 3 张样张，id 形如 `soft-bignum`；
    - 3 张样张是 bignum、compare、steps，都 `pose: null`，内容从 `src/covers/samples.ts` 里各借一张，`draft: false`；
    - palette 直接写在每张封面的 props 里；
    - 写完后打印下一步要跑的渲染命令。

- [ ] **Step 1: 写测试** `tests/test_logo_colors.py`
  - 用 Pillow 画一张 100×100 的图：60% 是 `#b19453`、30% 是白色、10% 是 `#2F6FD6`。
  - 结果的第一个颜色和 `#b19453` 每个通道相差 ≤ 12，第二个颜色接近 `#2F6FD6`，结果里没有白色。

- [ ] **Step 2: 运行，确认失败；实现（量化成 16 色，再按占比排序）；运行，确认通过**
  Run: `python -m pytest tests/test_logo_colors.py -q`

- [ ] **Step 3: 在 Vtax 的 logo 上跑一遍**
  Run: `python scripts/logo_colors.py "C:/Users/habit/Local Sites/vtax/public/logo.png"`
  Expected: 第一个颜色是金色系，和 Shawn 定的 `#b19453` 接近。演示一律用 `#b19453` 和 `#c2aa6d`。

- [ ] **Step 4: 出样张**
  1. `node scripts/palette_samples.mjs "#b19453" "#c2aa6d" "<演示文件夹>/palette"`
  2. `node scripts/render_covers.mjs "<演示文件夹>/palette/covers.json"`
  3. 用 Pillow 拼一张 3×3 总览图 `palette/sheet.jpg`，每行是一套配色，行首写套名。

- [ ] **Step 5: 自己先看一遍总览图。** 字要清楚，金色不能发脏。然后把 `sheet.jpg` 给 Shawn。**停下，等他挑一套。**

- [ ] **Step 6: 写品牌文件** `xhs-video/src/covers/brands/vtax.json`
  ```json
  { "id": "vtax", "name": "Vtax", "note": "金 #b19453→#c2aa6d（官网按钮），<Shawn 挑的套名>；人物周会计（AI 照，签约后换实拍）", "aiPerson": true,
    "kit":   { "palette": { …挑中的那套… }, "texture": "blobs", "person": "zhouyun", "edge": true },
    "photo": { "photoSet": "zhouyun-real", "palette": { …同一套… } } }
  ```

- [ ] **Step 7: Commit（等 Shawn 确认）**
  `git commit -m "feat: logo 取色、配色样张，Vtax 品牌文件"`

### Task 3: 挑话题、定版式

**Files:**
- Create: `<演示文件夹>/topics.md`

**Interfaces:**
- Produces（Task 4 和 Task 5 要用）: `topics.md` 里一张表，每行一条，按在主页上的顺序（最新的在最前）排。列：

  | # | 话题 | 话题清单链接 | 形式 | 视频/图文 | 讲观点/事实 | 版式（kit kind 或 photo） | pose 或场景 | 标题两行 |
  |---|---|---|---|---|---|---|---|---|

  表下面列出用到的动作编号（p01–p14 的子集）和场景编号（s01…），每个附一句说明它在什么场景里。

- [ ] **Step 1: 查话题**
  用 Notion SQL 查 `collection://9d17e7ff-6954-4882-b6f1-077fbc5a62f8`：
  - 条件：`行业` 包含 `会计`，`状态 != '不要'`；
  - 取出列：`url`、`话题`、`形式`、`热度`、`钩子`、`要点`、`角度`、`出处`。

- [ ] **Step 2: 挑 22 条**
  - 热度高的优先；
  - 「形式」错开：操作、避坑、数据、时效都要有；
  - 视频大约 15 条、图文大约 7 条；
  - 观点类 3–5 条，用实拍封面；
  - 话题清单里的「出处」可以给数字。

- [ ] **Step 3: 定版式。** 每条按 `xhs-cover/references/decision-tree.md` 定版式，写两行标题（每行不超过 9 个字）。
  - 动作要对得上话题，比如算钱用 p07 计算器、截止日用 p11 看手表；
  - 相邻两行的版式不能一样。

- [ ] **Step 4: 定照片清单。** 把用到的动作和场景整理成清单。目标是大约 8 个动作、4 个场景，多了就换话题或者合并。

- [ ] **Step 5: 把 `topics.md` 给 Shawn 看。** 他可以直接改。**停下，等他确认。**

### Task 4: 生成并处理周会计的照片

**Files:**
- Create: `76-小红书视频/素材库/周会计/jobs/zhouyun-poses.json`
- Create: `76-小红书视频/素材库/周会计/jobs/zhouyun-scenes.json`
- Create: `xhs-video/public/covers/zhouyun/pNN.webp`、`zhouyun-sticker/pNN.webp`、`zhouyun-real/sNN*`（只生成 Task 3 清单里的编号）

**Interfaces:**
- Consumes: Task 3 的照片清单。
- Produces: 人物文件夹 `zhouyun`、场景文件夹 `zhouyun-real`，给 Task 5 用。

- [ ] **Step 1: 确认肖像授权。** 问 Shawn：周会计知道并同意用她的照片生成 AI 图吗？**没有明确的「同意」就停在这里。**

- [ ] **Step 2: 写两份 job 文件**
  - **动作照**：照 `Shawn姿势/jobs/shawn-poses.json` 改。
    - 参考图换成 `vtax/public/周会计.png`；
    - 人物描述写她：白衬衫、领口有胸针、深色及肩卷发；
    - 灰底棚拍 `#BDBDBD`、腰部以上、两手都在画面里；
    - 每个动作编号一条，文件名 `zhouyun-pNN-<描述>.png`。
  - **场景照**：照 `Shawn实拍/jobs/shawn-real.json` 改。
    - 场景放在会计事务所：办公桌前、会议室、看文件、看电脑；
    - 人在画面正中，头顶和两边留空；
    - 文件名 `zhouyun-sNN-<描述>.png`。
  - **prompt 里提到她，一律用 she/her。**

- [ ] **Step 3: 预检**
  Run: `python ~/.claude/skills/chatgpt-imagegen/scripts/imagegen.py preflight <job>.json`（两份 job 文件各跑一次）
  Expected: 没有报错。

- [ ] **Step 4: 生成。** 按 skill `chatgpt-imagegen` 跑，每轮最多 3 个标签页。
  - 每轮生成完，拼一张总览图，和原照片放在一起对比：脸像不像、衣服对不对、手指有没有问题。
  - 不像的那张，只改它那一条 prompt 重来。同一条失败两次，拿给 Shawn 看。

- [ ] **Step 5: 抠图**
  - 动作照：`python scripts/pose_prep.py "<素材库/周会计>" zhouyun`
  - 场景照：`python scripts/photo_prep.py "<素材库/周会计/场景>" zhouyun-real`
  - 都处理完，拼一张总览图检查边缘：头发、手指、胸针。

- [ ] **Step 6: 不提交照片，等 Task 5 一起提交。**

### Task 5: 写封面、渲染、自查

**Files:**
- Create: `<演示文件夹>/covers.json`
- Create: `<演示文件夹>/out/*.jpg`（渲染出来的）

**Interfaces:**
- Consumes:
  - `topics.md`（Task 3）
  - 品牌文件 `vtax`（Task 2）
  - 照片（Task 4）
- Produces: `out/<id>.jpg`，id 按主页顺序编成 `v01`…`v22`，给 Task 6 用。

- [ ] **Step 1: 写 `covers.json`。** 每条一项：`{ "id": "v01", "comp": "kit" | "photo", "brand": "vtax", "props": {…} }`。
  - 字段写法照 `xhs-cover/references/layouts.md`；
  - `draft: false`；`source` 写来源机构名，比如「ATO 官网」；
  - 图文封面一律 `pose: null`。

- [ ] **Step 2: 渲染**
  Run: `cd C:/Users/habit/xhs-video && node scripts/render_covers.mjs "<演示文件夹>/covers.json"`
  Expected: 22 张 JPG。

- [ ] **Step 3: 自查。** 用 Pillow 拼一张双列总览图 `out/sheet.jpg`，排法和主页瀑布流一样，然后读图检查：
  - 没有字溢出或者互相压住；
  - 动作和话题对得上；
  - 相邻两张版式不同；
  - 金色上的白字看得清；
  - 没有网址。
  有问题就改 `covers.json`，只重渲那几张：`render_covers.mjs covers.json v03 v07`。

- [ ] **Step 4: 把总览图给 Shawn 看。** 汇报「已改好未提交，等你确认」。
  - 他同意后，提交 xhs-video：品牌文件、照片包。
  - `covers.json` 在 OneDrive 演示文件夹里，不进仓库。

### Task 6: 导入后台主页预览

**Files:**
- Create: `promptcam-web/scripts/showcase-import-lib.mjs`
- Create: `promptcam-web/scripts/showcase-import.test.mjs`
- Create: `promptcam-web/scripts/showcase-import.mjs`
- Create: `<演示文件夹>/showcase.json`

**Interfaces:**
- Consumes:
  - `validateProfile`、`validateNote`、`sniffImage`、`imageExt`、`showcasePath`、`SHOWCASE_LIMITS`（`src/lib/studio/showcase.ts`，从 .mjs 直接 import `.ts`，Node 24 支持）
  - `PRIVATE_BUCKET = 'studio-private'`
- Produces:
  - manifest 格式（`showcase.json`，里面的路径相对于 manifest 所在的文件夹）:
    ```json
    { "org": "Vtax",
      "profile": { "name": "Vtax 周会计", "redId": "…", "ip": "澳大利亚", "follows": "36", "fans": "412", "likes": "1.3千", "bio": "…", "tags": ["…"], "collections": ["…"], "frame": "silver" },
      "avatar": "C:/Users/habit/Local Sites/vtax/public/logo.png",
      "notes": [ { "file": "out/v01.jpg", "title": "…", "likes": "48", "date": "10-21", "isVideo": true } ] }
    ```
  - 三个函数：
    - `readManifest(raw: unknown, baseDir: string): { org: string; profile: ShowcaseProfile; avatar: string | null; notes: { file: string; title: string; likes: string; date: string; isVideo: boolean }[] }`：出错时抛中文错误。
    - `pickOrg(rows: { id: string; name: string }[], name: string): string`：按名字精确匹配，0 条或多条都抛错。
    - `planImport(orgId: string, existing: { id: string; image_path: string }[], notes: …[]): { removeRows: string[]; removeFiles: string[]; insert: { path: string; file: string; position: number; …meta }[] }`：路径用 `showcasePath(orgId, 'note', ext)`，只删 `showcase/<orgId>/` 下面的文件。
  - 命令行：`node --env-file=.env.local scripts/showcase-import.mjs <showcase.json> [--dry-run]`。

- [ ] **Step 1: 写测试** `scripts/showcase-import.test.mjs`
  - `readManifest`：
    - 名字为空时抛「账号名称不能为空」；
    - 笔记超过 `SHOWCASE_LIMITS.notes` 条时抛错；
    - 某张图片文件不存在时，错误里带那个文件名；
    - 相对路径按 `baseDir` 解析。
  - `pickOrg`：0 条抛「找不到公司 Vtax」；2 条抛「有 2 家叫 Vtax 的公司」；1 条返回它的 id。
  - `planImport`：
    - 原有 2 行（一行路径在 `showcase/<orgId>/` 下面，另一行不在）：`removeRows` 包含两个 id，`removeFiles` 只包含前一个路径；
    - `insert` 的 `position` 依次是 0, 1, 2…，每条 `path` 都以 `showcase/<orgId>/note-` 开头。

- [ ] **Step 2: 运行，确认失败；实现 `showcase-import-lib.mjs`；运行，确认通过**
  Run: `npm test`

- [ ] **Step 3: 实现 `showcase-import.mjs`**
  1. 读 manifest，查 `organizations` 表，用 `pickOrg` 找到公司 id。
  2. 查这家公司已有的笔记行，用 `planImport` 算出要删和要插的内容。
  3. `--dry-run` 时，只打印公司、主页字段，以及要删几张、插几张、每张的标题。
  4. 正式运行时：
     - 先上传全部新图片（`cacheControl` 用 `31536000`）；
     - 再删旧的笔记行，插入新的笔记行；
     - 头像上传到 `showcasePath(orgId, 'avatar', ext)`，upsert `xhs_showcases`（字段名照 `route.ts` 里的 `toRow`）；
     - 最后删旧图片文件。
     - 任何一步失败就停下，打印已经完成到哪一步。

- [ ] **Step 4: 写 `showcase.json`。**
  - 主页文案根据 `vtax/material/介绍.txt` 和官网起草：名字、简介、标签、合集；
  - 数字偏低：粉丝几百，每篇几十个赞；
  - 日期从今天往前，每 2–4 天一篇；
  - 标题用 `topics.md` 里的话题标题。

- [ ] **Step 5: dry-run**
  Run: `cd "C:/Users/habit/Local Sites/promptcam-web" && node --env-file=.env.local scripts/showcase-import.mjs "<演示文件夹>/showcase.json" --dry-run`
  把输出给 Shawn 看。**停下，等他说可以写。**

- [ ] **Step 6: 正式导入（Shawn 同意后）**
  去掉 `--dry-run` 再跑一次。然后以管理员身份切到 Vtax，打开 `/studio/showcase`：22 篇按顺序显示，头像是 logo。

- [ ] **Step 7: Commit（等 Shawn 确认）**
  `git commit -m "feat: 主页预览导入脚本（演示用）"`

### Task 7: 写进 skill，留记录

**Files:**
- Modify: `~/.claude/skills/xhs-cover/SKILL.md`（加「C. 做一套演示」）
- Create: `~/.claude/skills/xhs-cover/references/demo.md`
- Modify: `~/.claude/skills/xhs-cover/references/onboarding.md`
  - 删掉「外框固定黄色、要加 frame 参数」那段；
  - 改成用 `palette`、`logo_colors.py`、`palette_samples.mjs`。
- Modify: Obsidian `76-小红书视频/素材库/封面调研/封面规范 2026-10-22.md`（加一行：演示流程、Vtax）
- Modify: memory `project_xhs_cover_skill.md`

- [ ] **Step 1: 写 `references/demo.md`。** 内容是 Task 2–6 的流程，每一步一段，写明命令和 3 个停下等 Shawn 的点：挑配色、确认话题、同意导入。还要写进去：
  - 肖像授权要先问；
  - 数字偏低；
  - 每个潜在客户先在后台建一家「未开通」的公司；
  - 导入以后在主页预览里生成分享链接（另一份计划 `2026-10-23-showcase-share-link.md`）。
- [ ] **Step 2: 改 `SKILL.md`。** 加 C 一节（3–5 行，指向 `demo.md`）；description 加触发词「做一套演示」「给客户看主页效果」。
- [ ] **Step 3: 重新发布。** 按 skill-creator 的 Publishing 流程：上传 R2 的 `references/`，更新 Notion 页面（版本 v1.1）。
- [ ] **Step 4: 汇报：** 做了什么、在哪里、哪些还没提交。
