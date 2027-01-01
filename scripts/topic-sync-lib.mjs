// topic-sync 的逻辑：Notion 选题库里「要做」、还没有制作台编号的题 → 制作台「话题管理」（review_items，kind='topic'）→ 编号写回 Notion。
// 网络都走传进来的 fetch，测试里换成假的（scripts/topic-sync.test.mjs）。命令行入口在 topic-sync.mjs。
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';

/** 只给 Doesworks 建话题，写死，不从参数和环境变量里拿 */
export const ORG_ID = '6cb69ab7-be74-44c1-9dd7-03ffed68d8af';
/** Fordexa 的 Supabase 项目；~/.env 里的网址不是它就不跑 */
export const PROJECT_REF = 'nmgzcdeavkahegrbcrix';
/** Notion「选题库」的 data source（库 447c3a585c65811aa3ccd0b3cb8fccdb 下面唯一的一个） */
export const DATA_SOURCE_ID = '447c3a58-5c65-81e7-af6d-000bbae508a4';
/** Shawn 在网站上的账号（Doesworks 已表态的话题 decided_by 都是它）。他在 Notion 点「要做」，这里记成他选的「同意」 */
export const SHAWN_ID = '3c178da0-bebe-46a3-b1ab-1977ffd36226';
export const COL = { title: '题目', status: '状态', series: '系列', format: '形式', reason: '一句话理由', number: '制作台编号' };
export const STATUS_GO = '要做';
/** 连续失败几次就停住 */
export const MAX_FAILS = 3;
const LIMITS = { title: 200, body: 40000 }; // 和 src/lib/studio/review-items.ts 的 ITEM_LIMITS 一样
const NOTION = 'https://api.notion.com/v1';
const NOTION_VERSION = '2025-09-03';
const TIMEOUT_MS = 30000;

/** Notion 说没有权限（或者看不到这个库）：立刻停，不重试，也不去改权限 */
export class PermissionError extends Error {}
/** 数据库说这个 ref 已经有了（另一个进程刚建的） */
export class ConflictError extends Error {}

// ───────── 密钥 ─────────

/** 从 ~/.env 的内容里只取要用的几项，别的不读进来 */
export function parseEnv(text, keys) {
  const out = {};
  for (const line of String(text).split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && keys.includes(m[1])) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return out;
}

/** 把密钥从要打印、要存盘的字里抹掉。所有输出都过一遍 */
export function scrubber(secrets) {
  const list = secrets.filter((s) => typeof s === 'string' && s.length >= 6).sort((a, b) => b.length - a.length);
  return (text) => list.reduce((t, s) => t.split(s).join('***'), String(text));
}

// ───────── Notion ─────────

const plain = (arr) => (Array.isArray(arr) ? arr.map((t) => t?.plain_text ?? '').join('') : '');
const bareId = (id) => String(id ?? '').replace(/-/g, '').toLowerCase();

function readPage(p) {
  const props = p.properties ?? {};
  return {
    id: p.id,
    url: p.url ?? '',
    title: plain(props[COL.title]?.title).trim(),
    status: props[COL.status]?.select?.name ?? null,
    series: props[COL.series]?.select?.name ?? null,
    format: props[COL.format]?.select?.name ?? null,
    reason: plain(props[COL.reason]?.rich_text).trim(),
    number: props[COL.number]?.number ?? null,
    inLibrary: bareId(p.parent?.data_source_id) === bareId(DATA_SOURCE_ID) && !p.archived && !p.in_trash,
  };
}

/**
 * 只会三件事：查选题库、读一行、写一行的「制作台编号」。
 * 写只有 setNumber 一个口子，而且只认这一轮从选题库查出来的行，所以别的栏、别的库写不到。
 */
export function notionClient({ token, fetch: doFetch = fetch, readOnly = true }) {
  const seen = new Set();

  async function call(method, pathname, body, what) {
    let res;
    try {
      res = await doFetch(`${NOTION}${pathname}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, 'Notion-Version': NOTION_VERSION, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (e) {
      throw new Error(`Notion ${what}连不上：${e?.name === 'TimeoutError' ? '超时' : e?.message ?? e}`);
    }
    if (res.ok) return res.json();
    const detail = await res.json().catch(() => null);
    const why = `（${res.status}${detail?.code ? ` ${detail.code}` : ''}）${detail?.message ?? ''}`;
    // 没分享给这个集成的库和页面，Notion 回的是 404 object_not_found，一样算没有权限
    if ([401, 403, 404].includes(res.status)) throw new PermissionError(`Notion ${what}没有权限${why}`);
    throw new Error(`Notion ${what}失败${why}`);
  }

  return {
    /** 状态 = 要做 且 制作台编号为空，翻到底，按放进库的先后排 */
    async queryPending() {
      const pages = [];
      let cursor;
      do {
        const res = await call('POST', `/data_sources/${DATA_SOURCE_ID}/query`, {
          page_size: 100,
          filter: { and: [{ property: COL.status, select: { equals: STATUS_GO } }, { property: COL.number, number: { is_empty: true } }] },
          sorts: [{ timestamp: 'created_time', direction: 'ascending' }],
          ...(cursor ? { start_cursor: cursor } : {}),
        }, '查选题库');
        for (const p of res.results ?? []) {
          const page = readPage(p);
          if (page.inLibrary) seen.add(bareId(page.id));
          pages.push(page);
        }
        cursor = res.has_more && res.next_cursor ? res.next_cursor : undefined;
      } while (cursor);
      return pages;
    },

    async getNumber(pageId) {
      return readPage(await call('GET', `/pages/${bareId(pageId)}`, undefined, '读回编号')).number;
    },

    async setNumber(pageId, number) {
      if (readOnly) throw new Error('试跑不写 Notion');
      if (!seen.has(bareId(pageId))) throw new Error('这一行不是这一轮从选题库查出来的，不写');
      if (!Number.isInteger(number)) throw new Error('编号不是整数，不写');
      await call('PATCH', `/pages/${bareId(pageId)}`, { properties: { [COL.number]: { number } } }, '写回编号');
    },
  };
}

// ───────── 制作台（Supabase）─────────

const TOPIC_COLS = 'id,title,position,ref';

/** 只读写 Doesworks 的话题：每个查询都带 org_id 和 kind，新建时这两项也由这里填 */
export function topicStore({ url, key, fetch: doFetch = fetch, readOnly = true, pageSize = 1000 }) {
  const base = `${String(url).replace(/\/+$/, '')}/rest/v1/review_items`;
  const scope = `org_id=eq.${ORG_ID}&kind=eq.topic`;

  async function call(method, query, body, what) {
    let res;
    try {
      res = await doFetch(`${base}?${query}`, {
        method,
        headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(body ? { Prefer: 'return=representation' } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (e) {
      throw new Error(`制作台${what}连不上：${e?.name === 'TimeoutError' ? '超时' : e?.message ?? e}`);
    }
    if (res.ok) return res.json();
    const detail = await res.json().catch(() => null);
    if (res.status === 409 || detail?.code === '23505') throw new ConflictError(`制作台${what}：已经有了`);
    throw new Error(`制作台${what}失败（${res.status}${detail?.code ? ` ${detail.code}` : ''}）${detail?.message ?? ''}`);
  }

  return {
    async listTopics() {
      const rows = [];
      for (let offset = 0; ; offset += pageSize) {
        const page = await call('GET', `${scope}&select=${TOPIC_COLS}&order=position.asc,id.asc&limit=${pageSize}&offset=${offset}`, undefined, '读话题');
        rows.push(...page);
        if (page.length < pageSize) return rows;
      }
    },

    async insertTopic(row) {
      if (readOnly) throw new Error('试跑不写制作台');
      const [made] = await call('POST', `select=${TOPIC_COLS}`, { ...row, org_id: ORG_ID, kind: 'topic' }, '新建话题');
      if (!made) throw new Error('制作台新建话题：没有返回新建的那一行');
      return made;
    },
  };
}

// ───────── 一轮同步 ─────────

/** 认同名用：全角半角、大小写、空白不算差别 */
export const titleKey = (s) => String(s ?? '').normalize('NFKC').replace(/\s+/g, '').toLowerCase();

/** 话题的说明：一句话理由，末尾另起两行 */
export const topicBody = (page) => [page.reason, `形式：${page.format ?? '没填'}`, `Notion：${page.url}`].filter(Boolean).join('\n');

const brief = (page) => ({ title: page.title, notion: page.url, pageId: page.id });

/**
 * 跑一轮。write=false 只列出会做什么，一个字都不写。limit 是最多处理几条（新建和补编号都算）。
 * 返回 { created, backfilled, sameTitle, skipped, errors, notProcessed, ok }；试跑时 created / backfilled 是「会新建」「会补编号」。
 * Notion 没权限、整轮查不出来这类错直接抛出去，由 runOnce 记账。
 */
export async function runSync({ notion, store, write = false, limit = Infinity, now = () => new Date() }) {
  const out = { mode: write ? 'write' : 'dry-run', created: [], backfilled: [], sameTitle: [], skipped: [], errors: [], notProcessed: 0, ok: true };
  const pages = await notion.queryPending();
  let topics = await store.listTopics();
  let handled = 0;

  const alone = (position) => topics.filter((t) => t.position === position).length === 1;
  const writeBack = async (page, position) => {
    await notion.setNumber(page.id, position);
    const got = await notion.getNumber(page.id);
    if (got !== position) throw new Error(`编号写回 Notion 后读回来是 ${got ?? '空'}，应该是 ${position}`);
  };

  for (const page of pages) {
    // 查询已经按条件筛过；这里再核一遍，筛选条件万一失效也不会乱建
    if (!page.inLibrary) { out.skipped.push({ ...brief(page), reason: '不在选题库里（或已删除）' }); continue; }
    if (page.status !== STATUS_GO || page.number !== null) { out.skipped.push({ ...brief(page), reason: '状态不是「要做」或已有编号' }); continue; }
    if (!page.title) { out.skipped.push({ ...brief(page), reason: '没有题目' }); continue; }
    if (page.title.length > LIMITS.title) { out.skipped.push({ ...brief(page), reason: `题目超过 ${LIMITS.title} 个字` }); continue; }

    const mine = topics.find((t) => t.ref && bareId(t.ref) === bareId(page.id));
    const twins = mine ? [] : topics.filter((t) => titleKey(t.title) === titleKey(page.title));
    if (twins.length) {
      // 同名的老题（或另一行 Notion 建的同名题）：不新建，也不替人决定编号，列出来等人看
      out.sameTitle.push({ ...brief(page), existing: twins.map((t) => ({ position: t.position, title: t.title, hasRef: Boolean(t.ref) })) });
      continue;
    }
    if (handled >= limit) { out.notProcessed += 1; continue; }
    handled += 1;

    try {
      if (mine) {
        // 上次建好了、编号没写回去：只补编号
        if (!alone(mine.position)) throw new Error(`编号 ${mine.position} 在制作台里不止一条，没写回 Notion，要人看一下`);
        if (write) await writeBack(page, mine.position);
        out.backfilled.push({ ...brief(page), position: mine.position });
        continue;
      }
      const position = topics.reduce((max, t) => Math.max(max, Number.isInteger(t.position) ? t.position : 0), 0) + 1;
      const row = {
        title: page.title, category: page.series, body: topicBody(page).slice(0, LIMITS.body),
        decision: 'agree', decided_by: SHAWN_ID, decided_at: now().toISOString(), position, ref: page.id,
      };
      if (!write) {
        topics.push({ id: `dry-${position}`, title: row.title, position, ref: row.ref });
        out.created.push({ ...brief(page), position, category: row.category, body: row.body, decision: row.decision });
        continue;
      }
      let made;
      try {
        made = await store.insertTopic(row);
      } catch (e) {
        if (!(e instanceof ConflictError)) throw e;
        made = null; // 另一个进程刚建了同一条，下面按它的编号补
      }
      topics = await store.listTopics();
      const saved = topics.find((t) => t.ref && bareId(t.ref) === bareId(page.id));
      if (!saved) throw new Error('建完在制作台里找不到这一条');
      if (!alone(saved.position)) throw new Error(`编号 ${saved.position} 和别的话题撞了（多半是同时有人在网页上加话题），没写回 Notion，要人看一下`);
      await writeBack(page, saved.position);
      (made ? out.created : out.backfilled).push({ ...brief(page), position: saved.position, ...(made ? { category: row.category, body: row.body, decision: row.decision } : {}) });
    } catch (e) {
      if (e instanceof PermissionError) throw e;
      out.errors.push({ ...brief(page), error: e?.message ?? String(e) });
    }
  }
  out.ok = out.errors.length === 0;
  return out;
}

// ───────── 记失败次数、停住、同一时间只跑一个 ─────────

const EMPTY = { fails: 0, halted: false, reason: null, haltedAt: null, lastError: null, lastRunAt: null, notified: null };
const stateFile = (dir) => path.join(dir, 'topic-sync-state.json');

export function readState(dir) {
  try {
    return { ...EMPTY, ...JSON.parse(fs.readFileSync(stateFile(dir), 'utf8')) };
  } catch (e) {
    if (e?.code === 'ENOENT') return { ...EMPTY };
    // 状态文件坏了就当停住：宁可不跑，也不在不知道失败过几次的情况下接着跑
    return { ...EMPTY, halted: true, reason: '状态文件读不出来', haltedAt: new Date().toISOString() };
  }
}

function saveState(dir, state) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(stateFile(dir), `${JSON.stringify(state, null, 2)}\n`);
}

/** 手动清掉「停住」和失败次数 */
export function clearHalt(dir) {
  saveState(dir, { ...EMPTY });
}

/**
 * 进程级的锁：Linux 的抽象 socket。进程一死系统就放掉，不会留下过期的锁文件。
 * 拿到返回释放用的函数，已经有人在跑返回 null。
 */
export function acquireLock(name = 'fordexa-topic-sync') {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.once('error', (e) => (e.code === 'EADDRINUSE' ? resolve(null) : reject(e)));
    server.listen(`\0${name}`, () => resolve(() => new Promise((done) => server.close(() => done()))));
  });
}

/**
 * 命令行跑的就是这个：先看是不是停住了 → 拿锁 → 跑一轮 → 记账。
 * 试跑（write=false）不拿锁、不看也不改失败次数。
 * 返回 { status: 'ok' | 'failed' | 'halted' | 'busy', result?, error?, state }。
 * onHalt(state) 只在「刚停住」的那一次叫一遍，用来通知人；它自己出错不影响停住。
 */
export async function runOnce({ notion, store, write = false, limit = Infinity, stateDir, lockName, onHalt = async () => 'off', now = () => new Date(), scrub = (s) => s }) {
  if (!write) {
    try {
      const result = await runSync({ notion, store, write: false, limit, now });
      return { status: 'ok', result, state: null };
    } catch (e) {
      return { status: 'failed', error: scrub(e?.message ?? String(e)), state: null };
    }
  }

  const before = readState(stateDir);
  if (before.halted) return { status: 'halted', state: before };
  const release = await acquireLock(lockName);
  if (!release) return { status: 'busy', state: before };
  try {
    let result = null;
    let error = null;
    let denied = false;
    try {
      result = await runSync({ notion, store, write: true, limit, now });
      if (result.errors.length) error = result.errors.map((x) => `「${x.title}」${x.error}`).join('；');
    } catch (e) {
      denied = e instanceof PermissionError;
      error = e?.message ?? String(e);
    }
    if (result) for (const x of result.errors) x.error = scrub(x.error);
    const at = now().toISOString();
    if (!error) {
      const state = { ...EMPTY, lastRunAt: at };
      saveState(stateDir, state);
      return { status: 'ok', result, state };
    }
    const fails = before.fails + 1;
    const halted = denied || fails >= MAX_FAILS;
    const state = {
      ...EMPTY, fails, halted, lastError: scrub(error), lastRunAt: at,
      reason: halted ? (denied ? 'Notion 没有权限' : `连续失败 ${fails} 次`) : null,
      haltedAt: halted ? at : null,
    };
    saveState(stateDir, state); // 先存「停住」，通知发不出去也已经停了
    if (halted) {
      state.notified = await Promise.resolve().then(() => onHalt(state)).catch((e) => `没发出去：${scrub(e?.message ?? String(e))}`);
      saveState(stateDir, state);
    }
    return { status: 'failed', result, error: scrub(error), state };
  } finally {
    await release();
  }
}
