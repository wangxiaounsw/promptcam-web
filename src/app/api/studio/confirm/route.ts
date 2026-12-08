import { createHash } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { admin } from '@/lib/auth';
import {
  approvalState, blankZhLine, carryZh, cleanBody, countChanged, replaceLine, reviewable, toBlocks, wasRecorded,
  type ReviewScript,
} from '@/lib/studio/review';
import { json, peopleById, requireStudioUser, type StudioUser } from '@/lib/studio/server';

export const runtime = 'nodejs';

/**
 * 审稿页（/confirm）。客户对着中英对照看口播稿：改某一句、点「确认这篇」。意见走备注接口（posts/[id]/notes）。
 * （/api/studio/review 是稿子页的「核对」，和这里无关。）
 *   GET   → 这家公司里制作台送来审的（review_base 有值）、还没录的视频口播稿，切成一句一句；
 *           另外 recorded 是送审过、已经录了的（只读，页面底部「已录 N 篇」）。已录的不在 loadOne 里，所以改不了
 *   PATCH { id, body }                  → 整篇改（一句一行）。没变的句子中文留着，改过和新加的清空，等制作台重翻
 *   PATCH { id, line, text }            → 换掉第 line 行英文（那一行中文清空，等制作台重翻）
 *   POST  { id, action: approve|unapprove } → 确认 / 取消确认。确认不锁稿
 * 都走 service key，所以每次都按 user.orgId 查；管理员切到这家公司时看到的和客户一样。
 */

const COLUMNS =
  'id, org_id, title, body, body_zh, review_base, series, episode, record_by, stage, status, kind, approved_at, approved_hash, created_at';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NOT_READY = '审稿页还没开通，联系 Shawn';

type Row = {
  id: string; org_id: string; title: string; body: string; body_zh: string | null; review_base: string | null;
  series: string | null; episode: number | null; record_by: string | null; stage: string; status: string;
  kind: string; approved_at: string | null; approved_hash: string | null; created_at: string;
};

const bodyHash = (body: string) => createHash('sha256').update(body).digest('hex');

function view(r: Row): ReviewScript {
  const blocks = toBlocks(r.body, r.body_zh, r.review_base);
  return {
    id: r.id,
    title: r.title,
    episode: r.episode,
    recordBy: r.record_by,
    state: approvalState(r.approved_at, r.approved_hash, bodyHash(r.body)),
    approvedAt: r.approved_at,
    blocks,
    lines: blocks.reduce((n, b) => n + b.lines.length, 0),
    changed: countChanged(blocks),
  };
}

/** 按集号排（没集号的放后面），同集号按放进来的先后 */
function byEpisode(a: Row, b: Row): number {
  const x = a.episode ?? Number.MAX_SAFE_INTEGER;
  const y = b.episode ?? Number.MAX_SAFE_INTEGER;
  return x !== y ? x - y : a.created_at.localeCompare(b.created_at);
}

async function gate(request: NextRequest): Promise<{ user: StudioUser; orgId: string } | Response> {
  const user = await requireStudioUser(request);
  if (!user) return json({ error: 'Not authorised.' }, 403);
  if (!user.orgId) return json({ error: '先选一家公司' }, 400);
  return { user, orgId: user.orgId };
}

/** 这家公司的这条稿子，而且还在审稿范围里（没录、没归档的视频稿） */
async function loadOne(orgId: string, id: unknown): Promise<Row | null | 'error'> {
  if (typeof id !== 'string' || !UUID.test(id)) return null;
  const { data, error } = await admin().from('scripts').select(COLUMNS).eq('id', id).eq('org_id', orgId).maybeSingle();
  if (error) {
    console.error('review load one', error);
    return 'error';
  }
  const row = data as Row | null;
  return row && reviewable(row) ? row : null;
}

async function readBody(request: NextRequest): Promise<Record<string, unknown> | null> {
  try {
    const raw = (await request.json()) as unknown;
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
  const g = await gate(request);
  if (g instanceof Response) return g;
  const db = admin();
  const [list, org, people] = await Promise.all([
    db.from('scripts').select(COLUMNS).eq('org_id', g.orgId).eq('kind', 'video').neq('status', 'archived')
      .not('review_base', 'is', null),
    db.from('organizations').select('name').eq('id', g.orgId).maybeSingle(),
    peopleById([g.user.id]),
  ]);
  if (list.error) {
    console.error('review list', list.error);
    return json({ error: NOT_READY }, 502);
  }
  const all = (list.data ?? []) as Row[];
  const rows = all.filter(reviewable).sort(byEpisode);
  const recorded = all.filter(wasRecorded).sort(byEpisode);
  return json({
    company: (org.data as { name: string } | null)?.name ?? '',
    me: { name: people.get(g.user.id)?.name ?? '', isAdmin: g.user.isAdmin },
    scripts: rows.map(view),
    recorded: recorded.map(view),
  });
}

export async function PATCH(request: NextRequest) {
  const g = await gate(request);
  if (g instanceof Response) return g;
  const body = await readBody(request);
  if (!body) return json({ error: 'Bad request.' }, 400);
  const row = await loadOne(g.orgId, body.id);
  if (row === 'error') return json({ error: NOT_READY }, 502);
  if (!row) return json({ error: '找不到这条稿子，刷新一下再试' }, 404);

  const whole = typeof body.body === 'string';
  const line = typeof body.line === 'number' ? body.line : NaN;
  const next = whole ? cleanBody(body.body) : replaceLine(row.body, line, body.text);
  if (next.error !== null) return json({ error: next.error }, 400);
  if (next.value === row.body) return json({ script: view(row) });
  const zh = whole ? carryZh(row.body, row.body_zh, next.value) : blankZhLine(row.body_zh, row.body, line);

  // 只在正文还是我读到的那一版时才写：两个人同时改，后到的会被要求刷新，不会悄悄盖掉前一个
  const { data, error } = await admin()
    .from('scripts')
    .update({ body: next.value, body_zh: zh, checks: null, edited_by: g.user.id })
    .eq('id', row.id)
    .eq('org_id', g.orgId)
    .eq('body', row.body)
    .select(COLUMNS);
  if (error) {
    console.error('review save line', error);
    return json({ error: '保存失败，稍后再试' }, 502);
  }
  const saved = (data as Row[] | null)?.[0];
  if (!saved) return json({ error: '这篇刚被别人改过，刷新一下再改' }, 409);
  return json({ script: view(saved) });
}

export async function POST(request: NextRequest) {
  const g = await gate(request);
  if (g instanceof Response) return g;
  const body = await readBody(request);
  if (!body || (body.action !== 'approve' && body.action !== 'unapprove')) return json({ error: 'Bad request.' }, 400);
  const row = await loadOne(g.orgId, body.id);
  if (row === 'error') return json({ error: NOT_READY }, 502);
  if (!row) return json({ error: '找不到这条稿子，刷新一下再试' }, 404);

  const approve = body.action === 'approve';
  const patch = approve
    ? { approved_at: new Date().toISOString(), approved_by: g.user.id, approved_hash: bodyHash(row.body) }
    : { approved_at: null, approved_by: null, approved_hash: null };
  const db = admin();
  // 确认的是我看到的这一版：正文刚被改过就不算数，让人刷新后再确认
  let update = db.from('scripts').update(patch).eq('id', row.id).eq('org_id', g.orgId);
  if (approve) update = update.eq('body', row.body);
  const { data, error } = await update.select(COLUMNS);
  if (error) {
    console.error('review approve', error);
    return json({ error: '没存上，稍后再试' }, 502);
  }
  const saved = (data as Row[] | null)?.[0];
  if (!saved) return json({ error: '这篇刚被改过，刷新看一下最新的再确认' }, 409);

  // 留一条系统备注，Shawn 在备注里看得到谁、什么时候确认的
  const who = (await peopleById([g.user.id])).get(g.user.id)?.name ?? '';
  const note = await db.from('script_notes').insert({
    script_id: row.id, org_id: g.orgId, author_id: g.user.id, kind: 'system',
    body: approve ? `${who} 确认了这篇` : `${who} 取消了确认`,
  });
  if (note.error) console.error('review approve note', note.error);
  return json({ script: view(saved) });
}
