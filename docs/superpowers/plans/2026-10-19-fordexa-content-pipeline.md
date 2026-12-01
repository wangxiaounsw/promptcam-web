# 话题 → 文章 + 口播（调研 / 写稿 / 审稿）实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 做一个本地 skill `fordexa-content`，让 Claude 按「选题 → 调研 → Shawn 确认事实表 → 写稿 → 审稿 → Shawn 定稿」把话题清单里的话题做成 Notion 里的文章和口播，事实表带官网截图。

**Architecture:** 本地主对话是编排者，每一步起一个单独的子 agent，只给它这一步的输入；agent 交回约定格式的 JSON，编排者校验后写 Notion。截图和数字核对是固定的程序（TypeScript，Node 24 直接跑 .ts），不让 agent 自己做。各步规则从 Notion 提示词库实时读取。

**Tech Stack:** Node 24（原生跑 TypeScript、`node:test`）、Playwright（借用 `C:\Users\habit\Local Sites\ppt\node_modules\playwright`）、Notion MCP（`notion-fetch` / `notion-create-pages` / `notion-update-page` / `notion-update-data-source` / `notion-create-file-upload`）、Agent 工具。

**Spec:** Notion「Fordexa口播助手 / 设计 · 从话题到文章和口播：调研、写稿、审稿三步（2026-10-19）」https://app.notion.com/p/3fec3a585c6581438864f0b125a11465 。执行前通读一遍。

## Global Constraints

- 不自动发布。发布永远由 Shawn 说，走现有 `fordexa-publish`。
- 话题状态不用「做稿」（云端 n8n 可能还在扫它自动起草），用新选项「调研中」。
- 出处只收一手官方来源（白名单见 Task 4）。媒体、协会、论坛只能当线索。
- 截图画面上不能出现网址或域名。
- 编号在 Shawn 确认事实表之后才分配；确认前截图放 `C:\Users\habit\OneDrive\04-Obsidian项目\4.10-AU_Guide_App\76-小红书视频\_待定\<话题短名>\素材\`。
- 工作底稿是文章页下的子页面，标题固定「工作底稿」；文章页正文只放要发布的文章。
- agent 每次运行时从 Notion 读提示词全文，skill 里不写死提示词。
- 模型：选题、调研用 `sonnet`；写稿、审稿用 `opus`。
- 日期一律按 `Australia/Melbourne`，格式 `YYYY-MM-DD`。
- `~/.claude/skills/fordexa-content/` 不在 git 里，不 commit。本计划文件在 promptcam-web 里，提交前要 Shawn 确认。
- 用户可见文字（Notion 内容、SKILL.md）用中文，白话。

## Notion ID

| 东西 | ID |
|---|---|
| Fordexa口播助手（父页面） | `3f5c3a585c6580b8a054d96c8fcfe29d` |
| 话题清单 data source | `collection://9d17e7ff-6954-4882-b6f1-077fbc5a62f8` |
| 文章 data source | `collection://cc3c631a-87cd-46ed-a14a-cf46faf5641a` |
| 口播稿 data source | `collection://c2d5c9f2-2d22-47ca-839b-44ae900914ab` |
| 提示词 data source | `collection://6901b841-0856-4e7f-a24b-140abeab669d` |
| 拆口播 · 通用（提示词页） | `3f8c3a585c65818fa20bf13c565060d9` |
| 试做 · 事实表截图（MES）——工作底稿事实表的格式样板 | `3fec3a585c65813db20ecdbcf4f4e014` |
| 交接记录页 | `3f8c3a585c65812eb102fecb67759041` |

## Review Focus

1. **官网原句和 agent 交的原句有细小差别**：弯引号 `’` 对直引号 `'`、不换行空格、句子中间夹着链接 `<a>` 或加粗。应当照样找到并标亮整句 → Task 3 测试 `curly quote`、`spans inline link`。
2. **原句藏在折叠块里**（Services Australia 的 "After you apply" 就在卡片里，很多官网用 `<details>` / 手风琴）。应当先展开再截，而不是报「找不到」→ Task 3 测试 `inside collapsed details`。
3. **调研 agent 交回的 JSON 缺字段、链接不在白名单、日期格式不对**。应当被拦下并说清是哪条哪个字段，而不是把半截数据写进 Notion → Task 2 测试。
4. **口语数字**：「2 万 8」= 28000（MES 口播里就有「2 万 8」）。现有网站版 `figures.ts` 算成 20008，会误标 → Task 1 测试 `colloquial 2 万 8`。
5. **英文原句里的数字带英文单位**（`8 weeks`）而口播写「8 周」。核对时把事实的中文说法一起当依据，就不会误标 → Task 1 测试 `facts text includes zh`。

---

### Task 0: 让云端确认发布会不会带上子页面（并行，不阻塞 Task 1–5）

本地连不到云端（`~/.ssh/config` 里没有 Vultr），所以这一步交给云端。

**Files:** 无（Notion 操作）

- [ ] **Step 1: 建测试文章**：在文章库建一页「【测试】工作底稿子页面」，状态 = 草稿，正文一段「这是正文」，下面建子页面「工作底稿」（正文一行「这是底稿，不应发布」）。
- [ ] **Step 2: 建云端待办页**：在 Fordexa口播助手下建「云端待办 · 发布脚本是否跳过子页面（2026-10-19）」，写明：在 `~/projects/fordexa-pipeline` 跑 `python3 publish.py preview "【测试】工作底稿子页面"`；看预览里是否出现「这是底稿」；出现了就在 `publish.py` 取正文的地方跳过 `child_page` 类型的块，改完给 Shawn 看再提交；结果写回这页。
- [ ] **Step 3: 告诉 Shawn**：请他在云端那台电脑的会话里执行这页。Task 6 试跑的稿子发布前必须有结论。

---

### Task 1: 数字核对（从网站 `figures.ts` 移植并修口语数字）

**Files:**
- Create: `~/.claude/skills/fordexa-content/package.json`（`{"type":"module","private":true,"scripts":{"test":"node --test \"scripts/**/*.test.ts\""}}`）
- Create: `~/.claude/skills/fordexa-content/scripts/lib/figures.ts`（复制 `C:\Users\habit\Local Sites\promptcam-web\src\lib\studio\figures.ts`，文件头加一行「移植自 promptcam-web src/lib/studio/figures.ts（2026-10-19），已修口语『2 万 8』」）
- Create: `~/.claude/skills/fordexa-content/scripts/lib/figures.test.ts`（复制网站版 `figures.test.ts` 全部用例，再加下面的）
- Create: `~/.claude/skills/fordexa-content/scripts/check_figures.ts`

**Interfaces:**
- Produces: `normalizeFigure(raw: string): string | null`、`unsupportedFigures(script: string, sourceText: string): string[]`（与网站版同名同签名）
- Produces: CLI `node scripts/check_figures.ts --draft <file> --facts <file>` → stdout `{"missing": string[]}`，退出码 0；文件读不到退出码 2 并在 stderr 说哪个文件。

- [ ] **Step 1: 写失败的测试**（加在 `figures.test.ts` 末尾）

```ts
test('colloquial 2 万 8 means 28000', () => {
  assert.equal(normalizeFigure('2 万 8'), 'n:28000');
  assert.equal(normalizeFigure('1万5'), 'n:15000');
  assert.equal(normalizeFigure('50 万 9000'), 'n:509000'); // 多位余数照旧
});

test('facts text includes zh: 8 周 is supported when the zh line says 8 周', () => {
  const facts = '七月到十一月申请的，最长要等 8 周\nIt may take up to 8 weeks to process';
  assert.deepEqual(unsupportedFigures('最长要等 8 周', facts), []);
});
```

另建 `scripts/check_figures.test.ts`：把 `'收入不到 2 万 8'` 和 `'免缴门槛 28000'` 写进两个临时文件，`execFileSync('node', ['scripts/check_figures.ts', '--draft', a, '--facts', b])` 的输出 `JSON.parse` 后 `missing` 为 `[]`；`--draft` 指向不存在的文件时退出码为 2。

- [ ] **Step 2: 跑测试确认失败**

Run: `cd ~/.claude/skills/fordexa-content && npm test`
Expected: `colloquial 2 万 8` FAIL（实际 `n:20008`），CLI 测试 FAIL（文件不存在）

- [ ] **Step 3: 修 `MIXED` 分支**：`万`/`亿` 后面跟**单个**数字且没有 `千`/`百` 时，余数按下一位算（`万` 后乘 1000，`亿` 后乘 1e7）；多位余数保持原样。写 `check_figures.ts`（用 `node:util` 的 `parseArgs`）。

- [ ] **Step 4: 跑测试确认通过**

Run: `npm test`
Expected: 全部 PASS（网站版原有用例也要全过）

---

### Task 2: agent 交回格式的校验

调研、写稿、审稿三个 agent 都交 JSON，编排者写 Notion 前先过这一关。

**Files:**
- Create: `~/.claude/skills/fordexa-content/scripts/lib/contracts.ts`
- Create: `~/.claude/skills/fordexa-content/scripts/lib/contracts.test.ts`
- Create: `~/.claude/skills/fordexa-content/scripts/validate.ts`（CLI）
- Create: `~/.claude/skills/fordexa-content/references/official-domains.txt`（一行一个，Task 4 的白名单）

**Interfaces:**
- Produces 类型和函数：

```ts
type Fact = { zh: string; quoteEn: string; sourceTitle: string; url: string; checked: string /* YYYY-MM-DD */; key: boolean };
type Research = { facts: Fact[]; coreMissing: string[]; peers: string /* markdown */; peersMissing?: string };
type Draft = { articleMd: string; scriptMd: string; hooks: [string, string, string]; gaps: string[] };
type Issue = { where: 'article' | 'script'; sentence: string; reason: string };
type Review = { factIssues: Issue[]; structureIssues: Issue[]; verdict: 'pass' | 'revise' };
type Result<T> = { ok: true; value: T } | { ok: false; errors: string[] };
function validateResearch(input: unknown, officialDomains: string[]): Result<Research>;
function validateDraft(input: unknown): Result<Draft>;
function validateReview(input: unknown): Result<Review>;
```

- CLI `node scripts/validate.ts <research|draft|review> <file.json>` → 通过时 stdout `ok`、退出码 0；不通过时每条错误一行、退出码 1。

- [ ] **Step 1: 写失败的测试**，至少这些用例：
  - 合格的 research 通过；
  - `facts[2].url` 是 `https://www.abc.net.au/...` → 错误信息含 `facts[2].url` 和「不在官方白名单」；
  - `facts[0].checked = '19/10/2026'` → 错误含 `facts[0].checked`；
  - 缺 `quoteEn` → 错误含 `facts[1].quoteEn`；
  - 白名单按域名后缀匹配：`www.ato.gov.au` 和 `ato.gov.au` 都通过，`fakeato.gov.au.evil.com` 不通过；
  - `hooks` 不是正好 3 条 → 错误；三条里有两条完全相同 → 错误「钩子重复」；
  - review 的 `verdict` 不是 `pass`/`revise` → 错误；
  - 输入不是对象（字符串、`null`）→ 错误，不抛异常。

- [ ] **Step 2: 跑测试确认失败**：`npm test` → contracts 用例 FAIL
- [ ] **Step 3: 实现**，手写校验，不引入新依赖。
- [ ] **Step 4: 跑测试确认通过**：`npm test` → 全 PASS

---

### Task 3: 官网原文截图程序

**Files:**
- Create: `~/.claude/skills/fordexa-content/scripts/lib/shot.ts`
- Create: `~/.claude/skills/fordexa-content/scripts/shot_fact.ts`（CLI）
- Create: `~/.claude/skills/fordexa-content/scripts/lib/shot.test.ts`
- Create: `~/.claude/skills/fordexa-content/scripts/fixtures/*.html`（测试用本地页面）

参考 scratchpad 里试做过的 `shot_fact.cjs`（逻辑见下面各步，试做文件不必找）。

**Interfaces:**
- Produces:

```ts
type ShotOk = { ok: true; files: { mark: string; plain: string; context: string } };
type ShotFail = { ok: false; reason: 'quote-not-found' | 'load-failed'; detail: string };
function shotFact(opts: { url: string; quote: string; outDir: string; name: string }): Promise<ShotOk | ShotFail>;
```

- 文件名：`<outDir>/<name>-mark.png`、`-plain.png`、`-context.png`。
- CLI：`node scripts/shot_fact.ts --url <u> --quote "<q>" --out-dir <d> --name <n>` → stdout 一行 JSON（上面的结果），退出码恒 0（失败也用 JSON 表达）。
- Playwright 引用：`createRequire(import.meta.url)(process.env.FORDEXA_PLAYWRIGHT ?? 'C:/Users/habit/Local Sites/ppt/node_modules/playwright')`。

固定参数（照试做定下的效果）：视口宽 760、`deviceScaleFactor: 3`、留白 32（上 64、下 32）、标黄 `#FFE14D`、页头截顶部 520 高。截图前隐藏 cookie / feedback / back-to-top 类元素，以及原句所在块里的 `svg`（去掉试做时露出的半个箭头）。

- [ ] **Step 1: 写失败的测试**（fixture 用 `file://` 打开，不联网）：
  - `plain sentence`：找到 → `ok: true`，三个文件都存在且大小 > 0；
  - `curly quote`：页面是 `We’ll process`，quote 传 `We'll process` → 找到；
  - `spans inline link`：句子中间有 `<a>` → 找到，`mark` 图和 `plain` 图字节不同（说明标亮了）；
  - `inside collapsed details`：原句在未展开的 `<details>` 里 → 找到并截到；
  - `missing`：页面上没有这句 → `{ ok:false, reason:'quote-not-found' }`，`outDir` 里不留文件；
  - `load-failed`：不存在的 `file://` 路径 → `reason:'load-failed'`。

- [ ] **Step 2: 跑测试确认失败**：`npm test` → shot 用例 FAIL
- [ ] **Step 3: 实现**。找句子：对候选块（`main p, main li, main td, main dd`，没有 `main` 就用 `body`）的 `innerText` 做归一化（弯引号→直引号、所有空白→单个空格）后查找；命中后把对应的字符区间映射回各个文本节点，逐段包 `<mark>`。查找前先把页面上所有 `<details>` 设为 `open`、`[aria-expanded="false"]` 的按钮点开。
- [ ] **Step 4: 跑测试确认通过**：`npm test` → 全 PASS
- [ ] **Step 5: 真页面验收**：

Run: `node scripts/shot_fact.ts --url "https://www.servicesaustralia.gov.au/how-to-get-medicare-entitlement-statement" --quote "It may take up to 8 weeks to process your application if you apply between July and November." --out-dir %TEMP%/shot-check --name mes`
Expected: `{"ok":true,...}`；打开 `mes-mark.png`：小标题 "After you apply" 完整，原句标黄，右侧没有箭头。

---

### Task 4: Notion 结构 + 四条提示词

**Files:** 无代码文件（Notion 操作），白名单同步写进 Task 2 的 `references/official-domains.txt`。

- [ ] **Step 1: 改结构**（`notion-update-data-source`）：
  - 文章库加单选「进度」，选项依次：`待调研`、`事实待确认`、`事实已确认`、`已写稿`、`待你审`；
  - 话题清单「状态」加选项 `调研中`；
  - 提示词库「用在哪一步」加选项 `选题`、`调研`、`审稿`。
- [ ] **Step 2: 验证**：`notion-fetch` 三个 data source，选项都在；原有选项一个没少。
- [ ] **Step 3: 新建三条提示词**（提示词库，状态 `启用`，行业 `通用`，所属企业空，版本说明 `v1 2026-10-19：按设计文档起草，Shawn 用第一轮 5 篇调`，使用的脚本 `fordexa-content skill（本地）`）。正文各自写清下面这些，内容取自 spec 对应章节：
  - **选题 · 通用**：合并重复卡的规则；三条门槛（热度：30 天内 ≥2 个来源或小红书同题高赞；时效：act_now / this_year 或有截止日；以前火过）；「热度依据」写法（依据 + 链接）；输出候选表；三条都不满足不进候选。
  - **调研 · 通用**：只收官方来源 + 白名单（ATO、Home Affairs / immi、Services Australia、ABS、RBA、ASIC / Moneysmart、APRA、Fair Work、ACCC、MARA、各州政府和州税务局、Consumer Affairs、联邦和州法院、legislation.gov.au、AustLII）；英文原句逐字复制；前提写进中文说法；按重要程度排序、一般 8–15 条；`key` 标关键事实（数字、门槛、日期、规定）；核心说法缺官方依据时写进 `coreMissing`，不降级；同类内容要记的三样（开头和火的帖、评论区问题、常见错误说法）；小红书拿不到写 `peersMissing`；**交回 Task 2 定义的 `Research` JSON，不要别的文字**。
  - **审稿 · 通用**：核事实（每句对到事实表、重开出处确认原句还在）；口播结构逐条对照「拆口播 · 通用」的规则；只列问题不改稿；`verdict` 有任何结构问题即 `revise`；交回 `Review` JSON。
- [ ] **Step 4: 改「拆口播 · 通用」**（页面 `3f8c3a585c65818fa20bf13c565060d9`）：保留原文，新增 spec「3.2 口播」的 10 条规则和「钩子给 3 个候选」，并要求交回 `Draft` JSON 里的 `scriptMd` 和 `hooks`；版本说明加 `v2 2026-10-19：…`（写清新增了什么、原因是钩子弱和不连贯）。
- [ ] **Step 5: 验证**：SQL 查提示词库 `用在哪一步 IN ('选题','调研','审稿')` 且状态 `启用` → 3 行；「拆口播 · 通用」版本说明首行是 v2。

---

### Task 5: SKILL.md 和参考文件

**Files:**
- Create: `~/.claude/skills/fordexa-content/SKILL.md`
- Create: `~/.claude/skills/fordexa-content/references/workdoc-template.md`
- Create: `~/.claude/skills/fordexa-content/references/agent-briefs.md`

**Interfaces:**
- Consumes: Task 1 `check_figures.ts`、Task 2 `validate.ts` 和类型、Task 3 `shot_fact.ts`、Task 4 的 Notion 选项和提示词名。

- [ ] **Step 1: SKILL.md**。frontmatter `name: fordexa-content`；description 写触发词：「挑选题 / 这周挑选题」「调研 X」「写 X」「定稿 X」「话题做成文章 / 口播」，以及在 Fordexa口播助手语境下提到事实表、工作底稿。正文按口令写编排步骤：
  - **挑选题**：读「选题 · 通用」→ sonnet 选题 agent → 输出候选表给 Shawn → Shawn 挑中后：话题状态 `调研中`，文章库新建页（关联话题、行业、进度 `待调研`）。
  - **调研 X**：读「调研 · 通用」→ sonnet 调研 agent（brief 见 agent-briefs.md）→ 结果存临时 JSON → `validate.ts research` 不过就把错误发回同一 agent 改，最多 2 次，仍不过停下告诉 Shawn → 对每条 `key: true` 的事实跑 `shot_fact.ts`，失败的那条在事实表标红「没截到：<reason>」→ 截图上传 Notion（`notion-create-file-upload` 拿 `upload_url` 和 headers，再 `curl -F file=@<png>` 发过去）→ 按 workdoc-template 建「工作底稿」子页面 → 进度 `事实待确认` → 告诉 Shawn 去看，`coreMissing` 不为空时第一句就说。
  - **写 X**：前提是进度 `事实已确认`，否则拒绝并说当前进度 → 读工作底稿里留下的事实（Shawn 删掉的不算）→ opus 写稿 agent → `validate.ts draft` → 文章正文写进文章页（replace 正文，保留子页面）；口播写进口播稿库（所属文章、关联话题、来源 `管线起草`、状态 `草稿`），钩子 3 选 1 放正文前的 callout；已有口播就原地替换，不新建 → 工作底稿追加「AI 原稿 · 第 N 版（写文章 vX / 拆口播 vY）」→ 进度 `已写稿` → `check_figures.ts`（draft = 文章 + 口播，facts = 每条事实的中文说法 + 英文原句）→ opus 审稿 agent（只给文章、口播、事实表、审稿提示词和数字核对结果）→ `validate.ts review` → `revise` 时起一个新写稿 agent 改一轮、再起一个新审稿 agent 查，之后不再循环 → 审稿意见写进工作底稿，最上方「需要你看的」→ 进度 `待你审`。
  - **定稿 X**：把文章页和口播页当前内容与工作底稿最新 AI 原稿逐段对比 → 改动按事实 / 结构 / 钩子 / 用词 / 长度归类 → 每类一条提示词修改建议（改哪条、加什么话、因为哪处）→ 等 Shawn 同意再写回提示词（版本说明写清）。一次性内容偏好不进提示词。
  - **重跑**：Shawn 把进度退回 `事实已确认` 后说「写 X」即可。
  - **编号**：Shawn 说「确认事实」或把进度改成 `事实已确认` 时，按交接页编号规则分配 `FX-NNNN`，建 `76-小红书视频\FX-NNNN <主题>\素材\`，把 `_待定\<话题短名>\素材\` 挪过去，填文章库「本地目录」。
  - 末尾一节「不做」：不发布、不用「做稿」、不往文章页正文写底稿。
- [ ] **Step 2: workdoc-template.md**：工作底稿的 Notion Markdown 骨架，块的顺序：`需要你看的`（审稿后才有）→ `⚠️ 核心说法缺官方依据`（有才写）→ `事实表`（每条照试做页 `3fec3a585c65813db20ecdbcf4f4e014` 的格式：中文说法 / 英文原句 / 出处 / 核实日期 / 标亮图，不标亮版和页头收进折叠块）→ `同类内容` → `审稿意见` → `AI 原稿 · 第 N 版`（每版一个折叠块）。
- [ ] **Step 3: agent-briefs.md**：三个 agent 的 brief 模板，每个写明：给它什么（逐项列）、不给它什么（审稿 agent 不给写稿过程和中间稿）、提示词全文放在哪、只交 JSON（贴 Task 2 的类型）、写稿 agent 只能用事实表里的事实、缺的写进 `gaps` 并在正文原位写【缺：…】。
- [ ] **Step 4: 自查**：通读 SKILL.md，确认每个进度值、提示词名、脚本路径都和 Task 1–4 一字不差。

---

### Task 6: 试跑一条 + 登记

- [ ] **Step 1: 选一条试跑**：从话题清单挑「BAS 10月28号就到期」或 Shawn 指定的一条，走「调研 X」，停在 `事实待确认`。
- [ ] **Step 2: 验收**：工作底稿存在且是子页面；文章页正文为空；事实表 ≥ 5 条，`key` 事实都有标亮图（或标红原因）；本地 `_待定\...\素材\` 里有对应 png；话题状态 `调研中`；文章进度 `事实待确认`。
- [ ] **Step 3: 交 Shawn 看事实表**，等他确认后再走「写 X」，验收：文章页有正文、口播稿库有一条并挂好文章、3 个钩子、工作底稿有「需要你看的」和「AI 原稿 · 第 1 版」、进度 `待你审`。
- [ ] **Step 4: 登记**：用 `skill-creator` 把 `fordexa-content` 登记到 Notion Skills 库；交接页「待办」里「写本地用的『写文章 / 拆口播』skill」勾掉并写上 skill 名和本计划路径。
- [ ] **Step 5: 报告 Shawn**：结果、试跑链接、Task 0 的结论（还没有就说还没有），以及网站 `figures.ts` 也有「2 万 8」的同一个 bug（是否修网站，等 Shawn 定）。
