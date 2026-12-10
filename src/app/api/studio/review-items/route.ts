import type { NextRequest } from 'next/server';
import { admin } from '@/lib/auth';
import { mailReviewItem } from '@/lib/mail';
import { PRIVATE_BUCKET } from '@/lib/studio/audio';
import { cleanItemBody,
  ARCHIVED_ERROR, DECISION_NAME, KIND_NAME, archiveReason, cleanDecision, cleanNote, cleanStars, cleanSources, isKind, parseTopics,
  type Decision, type ItemKind, type ReviewItem,
} from '@/lib/studio/review-items';
import { json, peopleById, requireStudioUser, type StudioUser } from '@/lib/studio/server';
import { coverOf } from '@/lib/studio/web-articles';
import { claimsOf, cleanChecks, type Checks } from '@/lib/studio/l-claims';

export const runtime = 'nodejs';

/**
 * 审稿页的话题和文章：
 *   GET                                         → 正在看的这家公司的全部条目，带各自的意见
 *   POST { action: 'decide', id, decision }     → 同意 / 不同意 / 以后再说；decision 传 null 是撤回
 *   POST { action: 'note', id, body }           → 加一条意见（可以加很多条）
 *   POST { action: 'stars', id, stars }         → 话题打星 1-5（有多感兴趣）；0 或 null 清掉。不发信
 *   POST { action: 'check', id, key, ok, note } → 文章里一句 [L]：ok true「对」、false「不对」（note 写哪里不对，也记成一条意见）、null 撤回
 *   POST { action: 'add', topics }              → 管理员加话题，一行一个（标题｜说明）
 *   POST { action: 'remove', id }               → 管理员删一条
 *   POST { action: 'restore', id }              → 管理员把归档的一条拿回来（清掉 done_ref / archived_at；不做的话题撤回表态）
 * 归档（lib/studio/review-items.ts 的 archiveReason）的条目客户只能看：decide / note 返回 400。
 * 文章由制作台推过来（制作台\push_review.py）。都走 service key，所以每次都按 user.orgId 查。
 * 客户表态或留意见时给 Fordexa 发一封信。
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ITEM = 'id, kind, title, body, body_zh, sources, images, decision, decided_at, decided_by, position, created_at, category, done_ref, archived_at, ref, web_published_at, web_cover, web_cover_tall, l_checks, stars';

type Row = {
  id: string; kind: ItemKind; title: string; body: string; body_zh: string | null; sources: unknown; images: unknown; decision: Decision | null;
  decided_at: string | null; decided_by: string | null; position: number; created_at: string;
  category: string | null; done_ref: string | null; archived_at: string | null; ref: string | null;
  web_published_at: string | null; web_cover: string | null; web_cover_tall: string | null; l_checks: unknown;
  stars: number | null;
};

const reasonOf = (r: Row, latestDirectionId: string | null) =>
  archiveReason({ id: r.id, kind: r.kind, decision: r.decision, decidedAt: r.decided_at, doneRef: r.done_ref, archivedAt: r.archived_at }, Date.now(), latestDirectionId);

/** 最新的一条近期方向（和列表同样的排法：position，再按放进来的先后，取最后一条） */
async function latestDirection(orgId: string): Promise<string | null> {
  const { data } = await admin().from('review_items').select('id').eq('org_id', orgId).eq('kind', 'direction')
    .order('position', { ascending: false }).order('created_at', { ascending: false }).limit(1).maybeSingle();
  return (data?.id as string | undefined) ?? null;
}
type NoteRow = { id: string; item_id: string; author_id: string | null; body: string; created_at: string };

async function gate(request: NextRequest): Promise<{ user: StudioUser; orgId: string } | Response> {
  const user = await requireStudioUser(request);
  if (!user) return json({ error: 'Not authorised.' }, 403);
  if (!user.orgId) return json({ error: '先选一家公司' }, 400);
  return { user, orgId: user.orgId };
}

async function load(orgId: string, userId: string): Promise<ReviewItem[] | null> {
  const db = admin();
  const { data, error } = await db.from('review_items').select(ITEM).eq('org_id', orgId).order('position').order('created_at');
  if (error) {
    console.error('review-items load', error);
    return null;
  }
  const rows = (data as Row[] | null) ?? [];
  const ids = rows.map((r) => r.id);
  const { data: noteData } = ids.length
    ? await db.from('review_item_notes').select('id, item_id, author_id, body, created_at').in('item_id', ids).order('created_at')
    : { data: [] };
  const notes = (noteData as NoteRow[] | null) ?? [];
  const checks = new Map(rows.map((r) => [r.id, r.kind === 'article' ? claimsOf(r.body, cleanChecks(r.l_checks)) : []]));
  const checkers = [...checks.values()].flat().map((c) => c.by);
  const people = await peopleById([...rows.map((r) => r.decided_by), ...notes.map((n) => n.author_id), ...checkers]);
  const name = (id: string | null) => (id ? people.get(id)?.name ?? '' : '');
  // 出处的截图：一次签完。签不出来就当没有截图，不挡文章
  const srcs = new Map(rows.map((r) => [r.id, cleanSources(r.sources)]));
  const pics = new Map(rows.map((r) => [r.id, Array.isArray(r.images) ? r.images.filter((x): x is string => typeof x === 'string' && x.startsWith('review/')).slice(0, 20) : []]));
  const paths = [...[...srcs.values()].flat().map((x) => x.shot).filter((x): x is string => Boolean(x)), ...[...pics.values()].flat()];
  const signed = paths.length ? (await db.storage.from(PRIVATE_BUCKET).createSignedUrls(paths, 3600)).data ?? [] : [];
  const directions = rows.filter((r) => r.kind === 'direction');
  const latestDir = directions.length ? directions[directions.length - 1].id : null;
  const shotUrl = (path: string | null) => (path ? signed.find((x) => x.path === path)?.signedUrl ?? null : null);
  return rows.map((r) => ({
    id: r.id, kind: r.kind, title: r.title, body: r.body, bodyZh: r.body_zh,
    sources: (srcs.get(r.id) ?? []).map(({ shot, ...rest }) => ({ ...rest, shotUrl: shotUrl(shot) })),
    images: (pics.get(r.id) ?? []).map((p) => shotUrl(p)).filter((x): x is string => Boolean(x)),
    decision: r.decision, decidedAt: r.decided_at, decidedBy: name(r.decided_by) || null,
    notes: notes.filter((n) => n.item_id === r.id).map((n) => ({ id: n.id, body: n.body, createdAt: n.created_at, author: name(n.author_id) || 'Shawn', mine: n.author_id === userId })),
    claims: (checks.get(r.id) ?? []).map((c) => ({ ...c, by: name(c.by) || null })),
    no: r.position, stars: r.stars ?? null,
    category: r.category, doneRef: r.done_ref, ref: r.ref, webOn: r.kind === 'article' ? r.web_published_at : null,
    covers: r.kind === 'article' ? { wide: coverOf(r.web_cover), tall: coverOf(r.web_cover_tall) } : null, archived: reasonOf(r, latestDir),
  }));
}

async function respond(g: { user: StudioUser; orgId: string }): Promise<Response> {
  const items = await load(g.orgId, g.user.id);
  return items ? json({ items, isAdmin: g.user.isAdmin }) : json({ error: '暂时取不到，刷新一下再试' }, 502);
}

export async function GET(request: NextRequest) {
  const g = await gate(request);
  return g instanceof Response ? g : respond(g);
}

/** 客户动了才发信；管理员自己操作不用通知自己。发不出去不影响保存 */
async function tell(g: { user: StudioUser; orgId: string }, item: Row, what: string, note: string | null) {
  if (g.user.isAdmin) return;
  const { data: org } = await admin().from('organizations').select('name').eq('id', g.orgId).maybeSingle();
  await mailReviewItem({ company: (org?.name as string) ?? '客户', by: g.user.email, kind: KIND_NAME[item.kind], title: item.title, what, note }).catch(() => false);
}

export async function POST(request: NextRequest) {
  const g = await gate(request);
  if (g instanceof Response) return g;
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return json({ error: 'Bad request.' }, 400);
  }
  const db = admin();

  if (body.action === 'add') {
    if (!g.user.isAdmin) return json({ error: 'Not authorised.' }, 403);
    const topics = parseTopics(body.topics);
    if (topics.error !== null) return json({ error: topics.error }, 400);
    const { data: last } = await db.from('review_items').select('position').eq('org_id', g.orgId).eq('kind', 'topic').order('position', { ascending: false }).limit(1).maybeSingle();
    const from = ((last?.position as number | undefined) ?? -1) + 1;
    const { error } = await db.from('review_items').insert(
      topics.value.map((t, i) => ({ org_id: g.orgId, kind: 'topic', title: t.title, body: t.body, position: from + i, created_by: g.user.id })),
    );
    if (error) return json({ error: '没加上，稍后再试' }, 502);
    return respond(g);
  }

  const id = String(body.id ?? '');
  if (!UUID.test(id)) return json({ error: '找不到这一条' }, 404);
  const { data: found } = await db.from('review_items').select(ITEM).eq('id', id).eq('org_id', g.orgId).maybeSingle();
  const item = (found as Row | null) ?? null;
  if (!item || !isKind(item.kind)) return json({ error: '找不到这一条，刷新一下再试' }, 404);

  if (body.action === 'remove') {
    if (!g.user.isAdmin) return json({ error: 'Not authorised.' }, 403);
    const { error } = await db.from('review_items').delete().eq('id', id).eq('org_id', g.orgId);
    if (error) return json({ error: '没删掉，稍后再试' }, 502);
    return respond(g);
  }

  if (body.action === 'restore') {
    if (!g.user.isAdmin) return json({ error: 'Not authorised.' }, 403);
    const undecide = item.kind === 'topic' && item.decision === 'disagree' ? { decision: null, decided_by: null, decided_at: null } : {};
    const { error } = await db
      .from('review_items')
      .update({ done_ref: null, archived_at: null, ...undecide, updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('org_id', g.orgId);
    if (error) return json({ error: '没拿回来，稍后再试' }, 502);
    return respond(g);
  }

  // 归档的客户只能看，不能再表态、留意见、改正文；管理员不受限
  if (!g.user.isAdmin && reasonOf(item, item.kind === 'direction' ? await latestDirection(g.orgId) : null)) {
    return json({ error: ARCHIVED_ERROR }, 400);
  }

  // 近期方向可以整篇改（客户和管理员都行）。第一次改之前的原文留在 body_first，方便对比。
  if (body.action === 'edit') {
    if (item.kind !== 'direction') return json({ error: '这一条不能直接改，有想法请留意见' }, 400);
    const text = cleanItemBody(body.body);
    if (text.error !== null) return json({ error: text.error }, 400);
    if (text.value === item.body) return respond(g);
    const { data: kept } = await db.from('review_items').select('body_first').eq('id', id).maybeSingle();
    const { error } = await db
      .from('review_items')
      .update({ body: text.value, body_first: (kept?.body_first as string | null) ?? item.body, updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('org_id', g.orgId);
    if (error) return json({ error: '没保存上，稍后再试' }, 502);
    await tell(g, item, '改了正文', null);
    return respond(g);
  }

  if (body.action === 'decide') {
    const d = cleanDecision(body.decision);
    if (d.error !== null) return json({ error: d.error }, 400);
    const now = new Date().toISOString();
    const { error } = await db
      .from('review_items')
      .update({ decision: d.value, decided_by: d.value ? g.user.id : null, decided_at: d.value ? now : null, updated_at: now })
      .eq('id', id)
      .eq('org_id', g.orgId);
    if (error) return json({ error: '没保存上，稍后再试' }, 502);
    await tell(g, item, d.value ? `选了「${DECISION_NAME[d.value]}」` : '撤回了之前的选择', null);
    return respond(g);
  }

  if (body.action === 'check') {
    if (item.kind !== 'article') return json({ error: '只有文章有要确认的句子' }, 400);
    const ok = body.ok === true ? true : body.ok === false ? false : body.ok === null ? null : undefined;
    if (ok === undefined) return json({ error: 'Bad request.' }, 400);
    const kept = cleanChecks(item.l_checks);
    const claims = claimsOf(item.body, kept);
    const claim = claims.find((c) => c.key === body.key);
    if (!claim) return json({ error: '这句已经改过了，刷新一下再看' }, 409);
    let note: string | null = null;
    if (ok === false && String(body.note ?? '').trim()) {
      const n = cleanNote(body.note);
      if (n.error !== null) return json({ error: n.error }, 400);
      note = n.value;
    }
    const now = new Date().toISOString();
    // 只留正文里现在还有的句子：改过的旧句子的记录没用了
    const next: Checks = Object.fromEntries(
      claims.filter((c) => c.key !== claim.key && kept[c.key]).map((c) => [c.key, kept[c.key]]),
    );
    if (ok !== null) next[claim.key] = { ok, note, by: g.user.id, at: now };
    const { error } = await db.from('review_items').update({ l_checks: next, updated_at: now }).eq('id', id).eq('org_id', g.orgId);
    if (error) return json({ error: '没保存上，稍后再试' }, 502);
    if (ok === false) {
      const said = `第 ${claim.n} 句标出来的不对：「${claim.text}」${note ? `\n${note}` : ''}`;
      await db.from('review_item_notes').insert({ item_id: id, author_id: g.user.id, body: said.slice(0, 4000) });
      await tell(g, item, `说第 ${claim.n} 句不对`, said);
    } else if (ok === true && claims.every((c) => c.key === claim.key || next[c.key]?.ok === true)) {
      await tell(g, item, `确认完了标出来的 ${claims.length} 句`, null);
    }
    return respond(g);
  }

  if (body.action === 'stars') {
    if (item.kind !== 'topic') return json({ error: '只有话题能打星' }, 400);
    const st = cleanStars(body.stars);
    if (st.error !== null) return json({ error: st.error }, 400);
    const { error } = await db.from('review_items').update({ stars: st.value, updated_at: new Date().toISOString() }).eq('id', id).eq('org_id', g.orgId);
    if (error) return json({ error: '没保存上，稍后再试' }, 502);
    return respond(g);
  }

  if (body.action === 'note') {
    const n = cleanNote(body.body);
    if (n.error !== null) return json({ error: n.error }, 400);
    const { error } = await db.from('review_item_notes').insert({ item_id: id, author_id: g.user.id, body: n.value });
    if (error) return json({ error: '没发出去，稍后再试' }, 502);
    await tell(g, item, '留了一条意见', n.value);
    return respond(g);
  }

  return json({ error: 'Bad request.' }, 400);
}
