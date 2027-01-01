// Notion 选题库 → 制作台「话题管理」。只给 Doesworks 建，只管新建：建完之后 Notion 再改，这里不跟。
//   node scripts/topic-sync.mjs                 试跑（默认）：只列出会建什么，Notion 和制作台都不写
//   node scripts/topic-sync.mjs --write --one   真写，只处理一条（正式打开前试写用）
//   node scripts/topic-sync.mjs --write         真写，处理全部
//   node scripts/topic-sync.mjs --status        看失败次数、是不是停住了（不连网）
//   node scripts/topic-sync.mjs --clear-halt    清掉「停住」和失败次数（查清原因之后手动跑）
// 做什么：选题库里 状态=要做、制作台编号为空 的行 → review_items 新建一条话题（decision=agree，ref=Notion 页面 id，
//         position=Doesworks 话题里最大的 +1）→ 把 position 写回那一行的「制作台编号」并读回来核对。
//         Notion 只写「制作台编号」这一栏。按 ref 认已经建过的（只补编号），同名的老题不新建、列出来。
// 密钥运行时从 ~/.env 读（NOTION_API_KEY、FORDEXA_SUPABASE_URL、FORDEXA_SUPABASE_SERVICE_KEY），所有输出先抹掉密钥。
// 真写时：同一时间只跑一个；连续失败 3 次、或 Notion 说没有权限，就停住，之后每次直接退出，直到 --clear-halt。
// stdout 是一份 JSON，stderr 是中文摘要。退出码：0 正常，1 这一轮失败，2 用法或环境不对，3 停住了，4 已经有一个在跑。
// 状态在 ~/logs/topic-sync-state.json，停住时另写 ~/logs/topic-sync-HALTED.txt（给人和 cron 脚本看）。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PROJECT_REF, clearHalt, notionClient, parseEnv, readState, runOnce, scrubber, topicStore } from './topic-sync-lib.mjs';

const KNOWN = ['--write', '--one', '--limit', '--status', '--clear-halt'];
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const stateDir = path.join(os.homedir(), 'logs');
const haltNote = path.join(stateDir, 'topic-sync-HALTED.txt');

const unknown = args.filter((a, i) => !KNOWN.includes(a) && args[i - 1] !== '--limit');
if (unknown.length) {
  console.error(`不认识的参数：${unknown.join(' ')}。用法见文件头`);
  process.exit(2);
}
let limit = Infinity;
if (flag('--one')) limit = 1;
if (flag('--limit')) {
  limit = Number(args[args.indexOf('--limit') + 1]);
  if (!Number.isInteger(limit) || limit < 1) {
    console.error('--limit 后面要跟一个正整数');
    process.exit(2);
  }
}

if (flag('--clear-halt')) {
  clearHalt(stateDir);
  fs.rmSync(haltNote, { force: true });
  fs.rmSync(path.join(stateDir, 'topic-sync-HALTED.sent'), { force: true });
  console.error('已清掉停住状态和失败次数');
  process.exit(0);
}
if (flag('--status')) {
  const state = readState(stateDir);
  console.log(JSON.stringify(state, null, 2));
  console.error(state.halted ? `停住了：${state.reason}（${state.haltedAt}）` : `没停住，已连续失败 ${state.fails} 次`);
  process.exit(state.halted ? 3 : 0);
}

const NEED = ['NOTION_API_KEY', 'FORDEXA_SUPABASE_URL', 'FORDEXA_SUPABASE_SERVICE_KEY'];
let env = {};
try {
  env = parseEnv(fs.readFileSync(path.join(os.homedir(), '.env'), 'utf8'), NEED);
} catch {
  console.error('读不到 ~/.env');
  process.exit(2);
}
const missing = NEED.filter((k) => !env[k]);
if (missing.length) {
  console.error(`~/.env 里缺：${missing.join('、')}`);
  process.exit(2);
}
const scrub = scrubber([env.NOTION_API_KEY, env.FORDEXA_SUPABASE_SERVICE_KEY]);
let host = '';
try {
  host = new URL(env.FORDEXA_SUPABASE_URL).host;
} catch { /* 下面一起报 */ }
if (!host.startsWith(`${PROJECT_REF}.`)) {
  console.error('FORDEXA_SUPABASE_URL 不是 Fordexa 的项目，不跑');
  process.exit(2);
}

const write = flag('--write');
const say = (line) => console.error(scrub(line));

const out = await runOnce({
  notion: notionClient({ token: env.NOTION_API_KEY, readOnly: !write }),
  store: topicStore({ url: env.FORDEXA_SUPABASE_URL, key: env.FORDEXA_SUPABASE_SERVICE_KEY, readOnly: !write }),
  write, limit, stateDir, scrub,
  onHalt: async (state) => {
    // 这里只留下一张条子；发给会长由 topic-sync-cron.sh 做（见那边的说明）
    fs.writeFileSync(haltNote, scrub(`选题同步停住了：${state.reason}。\n最后一次的错：${state.lastError}\n查清后在 promptcam-web 里跑：node scripts/topic-sync.mjs --clear-halt\n`));
    return '条子已写，等 cron 脚本发';
  },
});

console.log(scrub(JSON.stringify(out, null, 2)));

if (out.status === 'halted') {
  say(`停住了，没跑：${out.state.reason}（${out.state.haltedAt}）。查清后跑 --clear-halt`);
  process.exit(3);
}
if (out.status === 'busy') {
  say('已经有一个在跑，这次不跑');
  process.exit(4);
}
const r = out.result;
if (r) {
  const did = write ? ['新建了', '补了编号'] : ['会新建', '会补编号'];
  say(`${write ? '真写' : '试跑（什么都没写）'}：${did[0]} ${r.created.length} 条，${did[1]} ${r.backfilled.length} 条，同名没建 ${r.sameTitle.length} 条，跳过 ${r.skipped.length} 条，出错 ${r.errors.length} 条${r.notProcessed ? `，这次没轮到 ${r.notProcessed} 条` : ''}`);
  for (const x of r.created) say(`  ${did[0]}　${x.position}　${x.title}`);
  for (const x of r.backfilled) say(`  ${did[1]}　${x.position}　${x.title}`);
  for (const x of r.sameTitle) say(`  同名没建　${x.title}　← 制作台已有编号 ${x.existing.map((e) => e.position).join('、')}`);
  for (const x of r.skipped) say(`  跳过　${x.title || '（没有题目）'}　${x.reason}`);
  for (const x of r.errors) say(`  出错　${x.title}　${x.error}`);
}
if (out.status === 'failed') {
  say(`这一轮失败：${out.error}`);
  if (out.state) say(out.state.halted ? `已停住：${out.state.reason}。之后不再跑，直到 --clear-halt` : `已连续失败 ${out.state.fails} 次，到 3 次停住`);
  process.exit(1);
}
