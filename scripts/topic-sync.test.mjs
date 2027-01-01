import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  COL, DATA_SOURCE_ID, ORG_ID, acquireLock, clearHalt, notionClient, parseEnv, readState, runOnce, runSync, scrubber, titleKey, topicStore,
} from './topic-sync-lib.mjs';

// 假的 Notion 和假的 Supabase：一个假 fetch，真的客户端代码照常跑，一个字节都不出这台机器。
const OTHER_ORG = '11111111-1111-1111-1111-111111111111';
const TOKEN = 'ntn_fake_token_for_tests';
const KEY = 'sb_fake_service_key_for_tests';
const DB = 'https://fake.supabase.test';

let seq = 0;
const page = (title, over = {}) => {
  seq += 1;
  const id = `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`;
  return { id, title, status: '要做', series: '实测对比', format: '长片', reason: '看的人多', number: null, created: seq, dataSource: DATA_SOURCE_ID, ...over };
};
const topic = (position, title, over = {}) => ({
  id: `row-${position}-${title}`, org_id: ORG_ID, kind: 'topic', title, position, ref: null, decision: null, decided_at: null, category: null, body: '', ...over,
});
const oldTopics = () => Array.from({ length: 67 }, (_, i) => topic(i + 1, `老题 ${i + 1}`));

function world({ pages = [], rows = [], pageCap = 100 } = {}) {
  const w = { pages, rows, calls: [], patches: [], inserts: [], fail: () => null };
  const json = (status, body) => ({ ok: status >= 200 && status < 300, status, statusText: '', json: async () => body });
  const notionPage = (p) => ({
    object: 'page', id: p.id, url: `https://app.notion.com/p/${p.id.replace(/-/g, '')}`, archived: false, in_trash: false,
    parent: { type: 'data_source_id', data_source_id: p.dataSource },
    properties: {
      [COL.title]: { type: 'title', title: [{ plain_text: p.title }] },
      [COL.status]: { type: 'select', select: p.status ? { name: p.status } : null },
      [COL.series]: { type: 'select', select: p.series ? { name: p.series } : null },
      [COL.format]: { type: 'select', select: p.format ? { name: p.format } : null },
      [COL.reason]: { type: 'rich_text', rich_text: p.reason ? [{ plain_text: p.reason }] : [] },
      [COL.number]: { type: 'number', number: p.number },
    },
  });

  w.fetch = async (url, init = {}) => {
    await new Promise((r) => setImmediate(r)); // 让两个同时跑的真的交错
    const u = new URL(url);
    const method = init.method ?? 'GET';
    const body = init.body ? JSON.parse(init.body) : undefined;
    const call = { method, host: u.host, path: u.pathname, query: u.search, body };
    w.calls.push(call);
    const forced = w.fail(call);
    if (forced) return json(forced.status, forced.body ?? {});

    if (u.host === 'api.notion.com') {
      assert.equal(init.headers.Authorization, `Bearer ${TOKEN}`);
      const q = u.pathname.match(/^\/v1\/data_sources\/([^/]+)\/query$/);
      if (q && method === 'POST') {
        assert.equal(q[1], DATA_SOURCE_ID);
        assert.deepEqual(body.filter, { and: [{ property: COL.status, select: { equals: '要做' } }, { property: COL.number, number: { is_empty: true } }] });
        const hit = w.pages.filter((p) => p.status === '要做' && p.number === null).sort((a, b) => a.created - b.created);
        const from = body.start_cursor ? Number(body.start_cursor) : 0;
        const size = Math.min(body.page_size ?? 100, pageCap);
        const more = from + size < hit.length;
        return json(200, { results: hit.slice(from, from + size).map(notionPage), has_more: more, next_cursor: more ? String(from + size) : null });
      }
      const one = u.pathname.match(/^\/v1\/pages\/([0-9a-f]+)$/);
      const found = one && w.pages.find((p) => p.id.replace(/-/g, '') === one[1]);
      if (found && method === 'GET') return json(200, notionPage(found));
      if (found && method === 'PATCH') {
        w.patches.push({ id: found.id, properties: body.properties });
        found.number = body.properties[COL.number].number;
        return json(200, notionPage(found));
      }
      return json(404, { code: 'object_not_found', message: 'Could not find it.' });
    }

    if (u.origin === DB && u.pathname === '/rest/v1/review_items') {
      assert.equal(init.headers.apikey, KEY);
      if (method === 'GET') {
        let hit = [...w.rows];
        for (const [k, v] of u.searchParams) if (v.startsWith('eq.')) hit = hit.filter((r) => String(r[k]) === v.slice(3));
        hit.sort((a, b) => a.position - b.position || String(a.id).localeCompare(String(b.id)));
        const offset = Number(u.searchParams.get('offset') ?? 0);
        return json(200, hit.slice(offset, offset + Number(u.searchParams.get('limit') ?? 1000)));
      }
      if (method === 'POST') {
        // 线上的唯一索引 review_items_ref：(org_id, kind, ref)，ref 不为空时
        if (body.ref && w.rows.some((r) => r.org_id === body.org_id && r.kind === body.kind && r.ref === body.ref)) {
          return json(409, { code: '23505', message: 'duplicate key value violates unique constraint "review_items_ref"' });
        }
        const row = { id: `new-${w.rows.length + 1}`, ...body };
        w.rows.push(row);
        w.inserts.push(row);
        return json(201, [row]);
      }
    }
    throw new Error(`假接口没有这个地址：${method} ${url}`);
  };

  w.clients = (write) => ({
    notion: notionClient({ token: TOKEN, fetch: w.fetch, readOnly: !write }),
    store: topicStore({ url: DB, key: KEY, fetch: w.fetch, readOnly: !write }),
  });
  w.writes = () => w.calls.filter((c) => c.method === 'PATCH' || (c.method === 'POST' && !c.path.endsWith('/query')));
  return w;
}

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'topic-sync-'));
let lockSeq = 0;
const lock = () => `topic-sync-test-${process.pid}-${(lockSeq += 1)}`;
const once = (w, stateDir, extra = {}) => runOnce({ ...w.clients(true), write: true, stateDir, lockName: lock(), ...extra });

test('a new topic is created with the next number and the number goes back to Notion', async () => {
  const p = page('以前教 AI 的哪些做法，现在可以不做了？', { reason: '看的人多，能当场查你自己的文件' });
  const w = world({ pages: [p], rows: oldTopics() });
  const r = await runSync({ ...w.clients(true), write: true, now: () => new Date('2026-12-31T01:02:03Z') });

  assert.equal(r.ok, true);
  assert.deepEqual(r.created.map((x) => [x.position, x.title]), [[68, p.title]]);
  assert.equal(w.inserts.length, 1);
  const { id, ...row } = w.inserts[0];
  assert.deepEqual(row, {
    title: p.title, category: '实测对比',
    body: `看的人多，能当场查你自己的文件\n形式：长片\nNotion：https://app.notion.com/p/${p.id.replace(/-/g, '')}`,
    decision: 'agree', decided_by: '3c178da0-bebe-46a3-b1ab-1977ffd36226', decided_at: '2026-12-31T01:02:03.000Z', position: 68, ref: p.id, org_id: ORG_ID, kind: 'topic',
  });
  assert.equal(p.number, 68);
  assert.deepEqual(w.patches, [{ id: p.id, properties: { [COL.number]: { number: 68 } } }]);
});

test('a dry run lists what it would create and writes nothing', async () => {
  const w = world({ pages: [page('题 A'), page('题 B')], rows: oldTopics() });
  const out = await runOnce({ ...w.clients(false), write: false, stateDir: tmp(), lockName: lock() });
  assert.equal(out.status, 'ok');
  assert.equal(out.result.mode, 'dry-run');
  assert.deepEqual(out.result.created.map((x) => [x.position, x.title]), [[68, '题 A'], [69, '题 B']]);
  assert.deepEqual(w.writes(), []);
  assert.equal(w.rows.length, 67);
  assert.equal(out.state, null);
});

test('read-only clients refuse to write even when asked', async () => {
  const w = world({ pages: [page('题 A')], rows: oldTopics() });
  const r = await runSync({ ...w.clients(false), write: true });
  assert.match(r.errors[0].error, /试跑不写/);
  assert.deepEqual(w.writes(), []);
});

test('when the write-back fails, the next run only fills in the number', async () => {
  const p = page('写回会失败的题');
  const w = world({ pages: [p], rows: oldTopics() });
  const dir = tmp();
  w.fail = (c) => (c.method === 'PATCH' ? { status: 502, body: { message: 'bad gateway' } } : null);
  const first = await once(w, dir);
  assert.equal(first.status, 'failed');
  assert.match(first.error, /写回编号失败（502）/);
  assert.equal(first.state.fails, 1);
  assert.equal(w.inserts.length, 1);
  assert.equal(p.number, null);

  w.fail = () => null;
  const second = await once(w, dir);
  assert.equal(second.status, 'ok');
  assert.deepEqual(second.result.created, []);
  assert.deepEqual(second.result.backfilled.map((x) => [x.position, x.title]), [[68, p.title]]);
  assert.equal(w.inserts.length, 1, '没有再建一条');
  assert.equal(p.number, 68);
  assert.equal(second.state.fails, 0);
});

test('a read-back that does not match is an error', async () => {
  const p = page('读回对不上');
  const w = world({ pages: [p], rows: oldTopics() });
  const real = w.fetch;
  w.fetch = async (url, init) => {
    const res = await real(url, init);
    if (init?.method === 'PATCH') p.number = 999; // 刚写完就有人改了
    return res;
  };
  const r = await runSync({ ...w.clients(true), write: true });
  assert.match(r.errors[0].error, /读回来是 999，应该是 68/);
});

test('two runs at the same time: only one gets the lock', async () => {
  const w = world({ pages: [page('同时跑')], rows: oldTopics() });
  const dir = tmp();
  const name = lock();
  const [a, b] = await Promise.all([once(w, dir, { lockName: name }), once(w, dir, { lockName: name })]);
  assert.deepEqual([a.status, b.status].sort(), ['busy', 'ok']);
  assert.equal(w.inserts.length, 1);
  assert.equal(w.pages[0].number, 68);
  const again = await acquireLock(name);
  assert.equal(typeof again, 'function', '跑完锁放掉了');
  await again();
});

test('two runs at the same time without the lock still create one topic', async () => {
  const p = page('同时跑，没有锁');
  const w = world({ pages: [p], rows: oldTopics() });
  const [a, b] = await Promise.all([runSync({ ...w.clients(true), write: true }), runSync({ ...w.clients(true), write: true })]);
  assert.equal(a.ok && b.ok, true);
  assert.equal(w.inserts.length, 1, '唯一索引挡住了第二条');
  assert.equal(a.created.length + b.created.length, 1);
  assert.equal(a.backfilled.length + b.backfilled.length, 1);
  assert.equal(p.number, 68);
});

test('an old topic with the same title is not created again and is listed', async () => {
  const p = page('AI 老犯同一个错，提醒了还犯,怎么办?');
  const rows = oldTopics();
  rows[65] = topic(66, 'AI 老犯同一个错，提醒了还犯，怎么办？'); // 全角标点、空格不同也认得出
  const w = world({ pages: [p], rows });
  const r = await runSync({ ...w.clients(true), write: true });
  assert.equal(r.ok, true);
  assert.deepEqual(r.created, []);
  assert.deepEqual(r.sameTitle.map((x) => [x.title, x.existing.map((e) => e.position)]), [[p.title, [66]]]);
  assert.deepEqual(w.writes(), []);
  assert.equal(p.number, null, '老题的编号不替人填');
  assert.equal(titleKey(' Ａ b？'), 'ab?');
});

test('two Notion rows with the same title create only one topic', async () => {
  const w = world({ pages: [page('重名'), page('重名')], rows: oldTopics() });
  const r = await runSync({ ...w.clients(true), write: true });
  assert.equal(r.created.length, 1);
  assert.equal(r.sameTitle.length, 1);
  assert.equal(w.inserts.length, 1);
});

test('the Notion query is followed to the last page', async () => {
  const pages = Array.from({ length: 7 }, (_, i) => page(`翻页 ${i + 1}`));
  pages.push(page('已有编号', { number: 12 }), page('不做的', { status: '不做' }));
  const w = world({ pages, rows: oldTopics(), pageCap: 3 });
  const r = await runSync({ ...w.clients(true), write: true });
  assert.equal(w.calls.filter((c) => c.path.endsWith('/query')).length, 3);
  assert.deepEqual(r.created.map((x) => x.position), [68, 69, 70, 71, 72, 73, 74]);
  assert.deepEqual(pages.map((p) => p.number), [68, 69, 70, 71, 72, 73, 74, 12, null]);
});

test('the topic list is read page by page too', async () => {
  const w = world({ pages: [page('话题也翻页')], rows: oldTopics() });
  const store = topicStore({ url: DB, key: KEY, fetch: w.fetch, readOnly: false, pageSize: 25 });
  assert.equal((await store.listTopics()).length, 67);
  const r = await runSync({ notion: w.clients(true).notion, store, write: true });
  assert.equal(r.created[0].position, 68);
});

test('--one handles a single row and leaves the rest', async () => {
  const w = world({ pages: [page('一'), page('二'), page('三')], rows: oldTopics() });
  const out = await once(w, tmp(), { limit: 1 });
  assert.equal(out.status, 'ok');
  assert.deepEqual(out.result.created.map((x) => x.title), ['一']);
  assert.equal(out.result.notProcessed, 2);
  assert.equal(w.inserts.length, 1);
  assert.deepEqual(w.pages.map((p) => p.number), [68, null, null]);
});

test('three failed runs in a row stop it until someone clears it', async () => {
  const w = world({ pages: [page('一直失败')], rows: oldTopics() });
  const dir = tmp();
  const told = [];
  const onHalt = async (state) => { told.push(state.reason); return '发了'; };
  w.fail = (c) => (c.path.endsWith('/query') ? { status: 500, body: { message: 'boom' } } : null);

  assert.equal((await once(w, dir, { onHalt })).state.halted, false);
  assert.equal((await once(w, dir, { onHalt })).state.fails, 2);
  const third = await once(w, dir, { onHalt });
  assert.equal(third.state.halted, true);
  assert.equal(third.state.notified, '发了');
  assert.deepEqual(told, ['连续失败 3 次']);

  const before = w.calls.length;
  w.fail = () => null; // 就算好了也不自己恢复
  const fourth = await once(w, dir, { onHalt });
  assert.equal(fourth.status, 'halted');
  assert.equal(w.calls.length, before, '停住之后不再连网');
  assert.deepEqual(told, ['连续失败 3 次'], '只通知一次');
  assert.equal(readState(dir).halted, true);

  clearHalt(dir);
  const fifth = await once(w, dir, { onHalt });
  assert.equal(fifth.status, 'ok');
  assert.equal(fifth.result.created.length, 1);
});

test('a good run in between resets the count', async () => {
  const w = world({ pages: [], rows: oldTopics() });
  const dir = tmp();
  const bad = (c) => (c.host !== 'api.notion.com' ? { status: 503, body: {} } : null);
  w.fail = bad;
  await once(w, dir);
  await once(w, dir);
  w.fail = () => null;
  assert.equal((await once(w, dir)).state.fails, 0);
  w.fail = bad;
  const last = await once(w, dir);
  assert.equal(last.state.fails, 1);
  assert.equal(last.state.halted, false);
});

test('a failed notification does not undo the halt', async () => {
  const w = world({ pages: [page('x')], rows: oldTopics() });
  const dir = tmp();
  w.fail = (c) => (c.host === 'api.notion.com' ? { status: 403, body: { code: 'restricted_resource', message: 'no' } } : null);
  const out = await once(w, dir, { onHalt: async () => { throw new Error('orca 没开'); } });
  assert.equal(out.state.halted, true);
  assert.match(out.state.notified, /没发出去：orca 没开/);
  assert.equal(readState(dir).halted, true);
});

for (const [status, code] of [[401, 'unauthorized'], [403, 'restricted_resource'], [404, 'object_not_found']]) {
  test(`Notion ${status} stops it at once`, async () => {
    const w = world({ pages: [page('没权限')], rows: oldTopics() });
    const dir = tmp();
    const told = [];
    w.fail = (c) => (c.host === 'api.notion.com' ? { status, body: { code, message: 'nope' } } : null);
    const out = await once(w, dir, { onHalt: async (s) => { told.push(s.reason); return '发了'; } });
    assert.equal(out.status, 'failed');
    assert.equal(out.state.halted, true);
    assert.equal(out.state.fails, 1);
    assert.deepEqual(told, ['Notion 没有权限']);
    assert.deepEqual(w.writes(), []);
    assert.equal((await once(w, dir)).status, 'halted');
  });
}

test('losing permission halfway stops the rest of the run', async () => {
  const w = world({ pages: [page('一'), page('二')], rows: oldTopics() });
  w.fail = (c) => (c.method === 'PATCH' ? { status: 403, body: { code: 'restricted_resource' } } : null);
  const out = await once(w, tmp());
  assert.equal(out.state.halted, true);
  assert.equal(w.inserts.length, 1, '第二条没有再建');
});

test('only Doesworks topics are read or written', async () => {
  const p = page('只碰 Doesworks');
  const others = [
    topic(500, p.title, { id: 'other-same-title', org_id: OTHER_ORG }),
    topic(501, '别家的', { id: 'other-same-ref', org_id: OTHER_ORG, ref: p.id }),
    topic(900, p.title, { id: 'dw-article', kind: 'article' }),
  ];
  const snapshot = JSON.stringify(others);
  const w = world({ pages: [p], rows: [...oldTopics(), ...others] });
  const r = await runSync({ ...w.clients(true), write: true });

  assert.deepEqual(r.created.map((x) => x.position), [68], '别家的 500、文章的 900 不算进最大编号；别家同名、同 ref 都不算已有');
  assert.deepEqual(r.sameTitle, []);
  const dbCalls = w.calls.filter((c) => c.host === 'fake.supabase.test');
  assert.ok(dbCalls.length >= 3);
  for (const c of dbCalls.filter((x) => x.method === 'GET')) {
    assert.ok(c.query.includes(`org_id=eq.${ORG_ID}`) && c.query.includes('kind=eq.topic'), c.query);
  }
  assert.deepEqual(dbCalls.filter((c) => c.method !== 'GET').map((c) => [c.method, c.body.org_id, c.body.kind]), [['POST', ORG_ID, 'topic']]);
  assert.equal(JSON.stringify(w.rows.filter((x) => others.some((o) => o.id === x.id))), snapshot, '别家的行和文章没被动过');
  assert.ok(w.calls.filter((c) => c.host === 'api.notion.com' && c.method === 'POST').every((c) => c.path === `/v1/data_sources/${DATA_SOURCE_ID}/query`));
});

test('Notion is only ever written in the number column of rows from the library', async () => {
  const stray = page('别的库的行', { dataSource: 'ffffffff-ffff-4fff-8fff-ffffffffffff' });
  const w = world({ pages: [page('正常的'), stray], rows: oldTopics() });
  const r = await runSync({ ...w.clients(true), write: true });
  assert.deepEqual(r.skipped.map((x) => x.reason), ['不在选题库里（或已删除）']);
  assert.equal(stray.number, null);
  for (const patch of w.patches) assert.deepEqual(Object.keys(patch.properties), [COL.number]);

  const { notion } = w.clients(true);
  await notion.queryPending();
  await assert.rejects(notion.setNumber(stray.id, 5), /不是这一轮从选题库查出来的/);
  await assert.rejects(notion.setNumber('00000000-0000-4000-8000-999999999999', 5), /不是这一轮/);
});

test('a number that collides in the workbench is not written back', async () => {
  const p = page('撞号');
  const w = world({ pages: [p], rows: oldTopics() });
  const real = w.fetch;
  w.fetch = async (url, init) => {
    const res = await real(url, init);
    if (init?.method === 'POST' && String(url).includes('/rest/v1/')) w.rows.push(topic(68, '网页上同时加的')); // 有人同一刻在网页上加了话题
    return res;
  };
  const r = await runSync({ ...w.clients(true), write: true });
  assert.match(r.errors[0].error, /编号 68 和别的话题撞了/);
  assert.equal(p.number, null);
});

test('rows without a title are skipped, not created', async () => {
  const w = world({ pages: [page('  '), page('好的')], rows: oldTopics() });
  const r = await runSync({ ...w.clients(true), write: true });
  assert.deepEqual(r.skipped.map((x) => x.reason), ['没有题目']);
  assert.deepEqual(r.created.map((x) => x.title), ['好的']);
});

test('secrets are read from the env text and never reach the output', async () => {
  const env = parseEnv(`# c\nOTHER=1\nNOTION_API_KEY=${TOKEN}\nexport FORDEXA_SUPABASE_SERVICE_KEY="${KEY}"\n`, ['NOTION_API_KEY', 'FORDEXA_SUPABASE_SERVICE_KEY']);
  assert.deepEqual(env, { NOTION_API_KEY: TOKEN, FORDEXA_SUPABASE_SERVICE_KEY: KEY });
  const scrub = scrubber([TOKEN, KEY]);
  assert.equal(scrub(`Bearer ${TOKEN} / ${KEY}`), 'Bearer *** / ***');

  // 就算对面把密钥原样写在报错里，存下来的状态和返回的错里也没有
  const w = world({ pages: [page('x')], rows: oldTopics() });
  const dir = tmp();
  w.fail = (c) => (c.path.endsWith('/query') ? { status: 500, body: { message: `bad token ${TOKEN} ${KEY}` } } : null);
  const out = await once(w, dir, { scrub });
  const everything = JSON.stringify(out) + fs.readFileSync(path.join(dir, 'topic-sync-state.json'), 'utf8');
  assert.ok(!everything.includes(TOKEN) && !everything.includes(KEY));
  assert.match(out.error, /bad token \*\*\* \*\*\*/);
});

test('a broken state file counts as halted', async () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'topic-sync-state.json'), '{oops');
  const w = world({ pages: [page('x')], rows: oldTopics() });
  assert.equal((await once(w, dir)).status, 'halted');
  assert.equal(w.calls.length, 0);
});
