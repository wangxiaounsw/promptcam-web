// 发布记录：发完一条，记下「哪家、哪个平台、哪个账号、链接」。skill「social-publish」用它。写的是线上库。
//   node --env-file=.env.local scripts/publish-log.mjs find <公司> <标题里的字>          找内容的 id（口播稿、文章、图文）
//   node --env-file=.env.local scripts/publish-log.mjs list <公司>                       发过什么、发在哪
//   node --env-file=.env.local scripts/publish-log.mjs gaps <公司>                       哪条漏发了哪个平台
//   node --env-file=.env.local scripts/publish-log.mjs add  <公司> --platform youtube --account @doesworks --date 2026-12-23
//        (--script <id> | --item <id> | --title <标题>)  (--url <链接> | --submitted)
// 同一条内容、同一个平台、同一个账号再 add 一次 = 补链接，不会多出一行。
import { createClient } from '@supabase/supabase-js';
import { PLATFORMS, checkDay, checkUrl, findGaps } from './publish-log-lib.mjs';

const env = process.env;
const missingEnv = ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY'].filter((k) => !env[k]);
if (missingEnv.length) {
  console.error(`缺环境变量：${missingEnv.join('、')}（用 --env-file=.env.local）`);
  process.exit(2);
}
const db = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY, { auth: { persistSession: false } });
const [cmd, company, ...rest] = process.argv.slice(2);
const opt = (name) => {
  const i = rest.indexOf(name);
  return i >= 0 && rest[i + 1] && !rest[i + 1].startsWith('--') ? rest[i + 1] : undefined;
};

async function must(q, what) {
  const { data, error } = await q;
  if (error) throw new Error(`${what}失败：${error.message}`);
  return data;
}

/** 公司名一字不差才算（库里有大小写不同的重名公司，不能模糊找） */
async function orgOf(name) {
  const rows = await must(db.from('organizations').select('id, name').eq('name', name ?? ''), '查公司');
  if (rows.length === 1) return rows[0];
  const all = await must(db.from('organizations').select('name').order('name'), '查公司');
  throw new Error(`没有叫「${name ?? ''}」的公司。现有：${all.map((o) => o.name).join('、')}`);
}

const records = (org) =>
  must(db.from('publications').select('*').eq('org_id', org.id).order('published_on', { ascending: false }), '查发布记录');

async function find(org) {
  const like = `%${(rest[0] ?? '').replace(/[%_\\]/g, '\\$&')}%`;
  const scripts = await must(db.from('scripts').select('id, title, stage').eq('org_id', org.id).neq('status', 'archived').ilike('title', like).limit(20), '查口播稿');
  const items = await must(db.from('review_items').select('id, title, kind, decision').eq('org_id', org.id).in('kind', ['article', 'carousel']).is('archived_at', null).ilike('title', like).limit(20), '查文章');
  for (const s of scripts) console.log(`--script ${s.id}  口播  ${s.stage}  ${s.title}`);
  for (const i of items) console.log(`--item ${i.id}  ${i.kind === 'article' ? '文章' : '图文'}  ${i.decision ?? '客户还没看'}  ${i.title}`);
  if (!scripts.length && !items.length) console.log('没找到');
}

async function add(org) {
  const platform = opt('--platform') ?? '';
  const account = opt('--account')?.trim();
  if (!(platform in PLATFORMS)) checkUrl(platform, '');
  if (!account) throw new Error('要写 --account：发在哪个账号上');
  const day = checkDay(opt('--date') ?? '');
  const submitted = rest.includes('--submitted');
  if (submitted === Boolean(opt('--url'))) throw new Error('--url 和 --submitted 选一个：有链接给链接，还在审核用 --submitted');
  const url = submitted ? null : checkUrl(platform, opt('--url'));

  const picks = ['--script', '--item', '--title'].filter((k) => opt(k));
  if (picks.length !== 1) throw new Error('--script、--item、--title 只能给一个，也必须给一个');
  const table = picks[0] === '--script' ? 'scripts' : picks[0] === '--item' ? 'review_items' : null;
  let content = null;
  if (table) {
    const cols = table === 'scripts' ? 'id, title, stage, publish_on, published_url' : 'id, title';
    content = await must(db.from(table).select(cols).eq('id', opt(picks[0])).eq('org_id', org.id).maybeSingle(), '查内容');
    if (!content) throw new Error(`${org.name} 没有这一条：${opt(picks[0])}`);
  }
  const link = { script_id: table === 'scripts' ? content.id : null, review_item_id: table === 'review_items' ? content.id : null };

  let same = null;
  if (content) {
    const key = table === 'scripts' ? 'script_id' : 'review_item_id';
    same = await must(db.from('publications').select('id, url').eq(key, content.id).eq('platform', platform).eq('account', account).maybeSingle(), '查重');
  }
  if (same?.url && submitted) throw new Error(`这条已经记过链接了：${same.url}`);
  const row = { org_id: org.id, ...link, title: content?.title ?? opt('--title'), platform, account, url, status: submitted ? 'submitted' : 'live', published_on: day, updated_at: new Date().toISOString() };
  await must(same ? db.from('publications').update(row).eq('id', same.id) : db.from('publications').insert(row), '写发布记录');

  // 口播稿顺手推到「已发布」，日历上就对了。日历只有一个链接的位置：有小红书的放小红书
  if (table === 'scripts' && url && (content.stage !== 'published' || (platform === 'xiaohongshu' && content.published_url !== url))) {
    const [me] = await must(db.from('profiles').select('id').eq('is_admin', true).order('created_at').limit(1), '查管理员');
    const patch = { published_url: url, edited_by: me?.id ?? null };
    if (content.stage !== 'published') Object.assign(patch, { stage: 'published', published_at: `${day}T00:00:00Z`, publish_on: content.publish_on ?? day });
    await must(db.from('scripts').update(patch).eq('id', content.id).eq('org_id', org.id), '改口播稿状态');
  }
  console.log(`${same ? '更新' : '记下'}：${org.name} · ${platform} · ${account} · ${row.title} · ${url ?? '等链接'}`);
}

const run = {
  find,
  add,
  list: async (org) => {
    for (const r of await records(org)) console.log(`${r.published_on}  ${r.platform} · ${r.account}  ${r.title}  ${r.url ?? '等链接'}`);
  },
  gaps: async (org) => {
    const gaps = findGaps(await records(org));
    for (const g of gaps) console.log(`${g.title}  还没发：${g.missing.join('、')}`);
    if (!gaps.length) console.log('没有漏发的');
  },
};

try {
  if (!Object.hasOwn(run, cmd ?? '')) throw new Error('用法见文件开头：find / list / gaps / add');
  await run[cmd](await orgOf(company));
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
