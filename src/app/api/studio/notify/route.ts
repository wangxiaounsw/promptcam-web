import type { NextRequest } from 'next/server';
import { admin } from '@/lib/auth';
import { mailReady, mailRecordList } from '@/lib/mail';
import { NOTIFY_COLUMNS, contentHash, pendingNotify, type NotifyItem, type NotifyRow } from '@/lib/studio/notify';
import { json, orgOwner, requireStudioUser } from '@/lib/studio/server';

export const runtime = 'nodejs';

/**
 * 日历「通知客户」，只给管理员，只给已开通的公司。
 *   GET  → 这家公司现在该提醒的稿子 + 收件人（公司最早注册的成员，App 里看得到稿子的就是他）
 *   POST { ids } → 只发 ids 里仍然该提醒的那几条，一封信。
 *     先在库里「占位」（写上这一版的指纹，只有指纹还不同的行才写得进），只发占到的；
 *     两个人同时点、网络重试，后到的占不到，就不会重复发。发信失败再把占位撤回。
 */

type Ctx = { orgId: string; to: string; company: string; rows: NotifyRow[] };

async function load(request: NextRequest): Promise<Ctx | Response> {
  const user = await requireStudioUser(request);
  if (!user) return json({ error: 'Not authorised.' }, 403);
  if (!user.isAdmin) return json({ error: '只有管理员能通知客户' }, 403);
  if (!user.orgId) return json({ error: '先选一家公司' }, 400);
  const orgId = user.orgId;
  const db = admin();

  const [owner, org, list] = await Promise.all([
    orgOwner(orgId),
    db.from('organizations').select('name, is_active').eq('id', orgId).maybeSingle(),
    db.from('scripts').select(NOTIFY_COLUMNS).eq('org_id', orgId).eq('stage', 'final').eq('kind', 'video').neq('status', 'archived'),
  ]);
  if (list.error || org.error) {
    console.error('notify load', list.error ?? org.error);
    return json({ error: '读取失败，刷新一下再试' }, 502);
  }
  const o = org.data as { name: string; is_active: boolean } | null;
  if (!o?.is_active) return json({ error: '这家公司还没开通，不发信' }, 400);
  if (!owner) return json({ error: '这家公司还没有人登录过，没有收件人' }, 400);
  const { data: u } = await db.auth.admin.getUserById(owner);
  const to = u?.user?.email ?? '';
  if (!to) return json({ error: '收件人没有邮箱' }, 400);
  return { orgId, to, company: o.name, rows: (list.data ?? []) as NotifyRow[] };
}

export async function GET(request: NextRequest) {
  const c = await load(request);
  if (c instanceof Response) return c;
  return json({ to: c.to, items: pendingNotify(c.rows), mailReady });
}

function parseIds(raw: unknown): string[] | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const ids = (raw as { ids?: unknown }).ids;
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 100) return null;
  return ids.every((x) => typeof x === 'string') ? (ids as string[]) : null;
}

/** 占位：只有指纹还不是这一版的行才写得进。返回占到的 id */
async function claim(orgId: string, rows: NotifyRow[], now: string): Promise<Set<string>> {
  const got = await Promise.all(
    rows.map(async (r) => {
      const hash = contentHash(r.title, r.body);
      const { data, error } = await admin()
        .from('scripts')
        .update({ notified_at: now, notified_hash: hash })
        .eq('id', r.id)
        .eq('org_id', orgId)
        .or(`notified_hash.is.null,notified_hash.neq.${hash}`)
        .select('id');
      if (error) console.error('notify claim', r.id, error);
      return !error && (data?.length ?? 0) > 0 ? r.id : null;
    }),
  );
  return new Set(got.filter((x): x is string => x !== null));
}

/** 发信失败：把占到的几条撤回原来的通知记录 */
async function release(orgId: string, rows: NotifyRow[]): Promise<void> {
  const results = await Promise.all(
    rows.map((r) =>
      admin()
        .from('scripts')
        .update({ notified_at: r.notified_at, notified_hash: r.notified_hash })
        .eq('id', r.id)
        .eq('org_id', orgId),
    ),
  );
  const failed = results.filter((x) => x.error);
  if (failed.length) console.error('notify release', failed.map((x) => x.error));
}

export async function POST(request: NextRequest) {
  const c = await load(request);
  if (c instanceof Response) return c;
  let ids: string[] | null;
  try {
    ids = parseIds(await request.json());
  } catch {
    ids = null;
  }
  if (!ids) return json({ error: 'Bad request.' }, 400);
  if (!mailReady) return json({ error: '网站没配发信，发不了' }, 503);

  // 只发勾选的、而且现在仍该提醒的：预览之后改了进度或别人已经通知过，就不再发
  const wanted = new Set(ids);
  const pending = pendingNotify(c.rows).filter((x) => wanted.has(x.id));
  const byId = new Map(c.rows.map((r) => [r.id, r]));
  const claimed = await claim(c.orgId, pending.map((x) => byId.get(x.id)!), new Date().toISOString());
  const items: NotifyItem[] = pending.filter((x) => claimed.has(x.id));
  if (items.length === 0) return json({ error: '这些稿子刚通知过或不再是定稿，刷新一下' }, 409);

  const sent = await mailRecordList({ to: c.to, company: c.company, items });
  if (!sent) {
    await release(c.orgId, items.map((x) => byId.get(x.id)!));
    return json({ error: '邮件可能没发出去。先问一下客户收到没有，再决定要不要重发' }, 502);
  }
  return json({ ok: true, to: c.to, count: items.length });
}
