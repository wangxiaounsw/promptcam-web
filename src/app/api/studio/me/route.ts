import type { NextRequest } from 'next/server';
import { admin } from '@/lib/auth';
import { ORG_REF_COLUMNS, ownAndViewing } from '@/lib/studio/me';
import { json, peopleById, requireStudioUser } from '@/lib/studio/server';

export const runtime = 'nodejs';

/**
 * 进工作台先问这个:我是谁、自己属于哪家公司、正在看哪家公司;管理员多一份公司列表给切换按钮用。
 * 403 = 工作台没对你开放。
 */
export async function GET(request: NextRequest) {
  const user = await requireStudioUser(request);
  if (!user) return json({ error: 'Not authorised.' }, 403);
  const db = admin();
  const [people, { ownOrg, viewing }, sent] = await Promise.all([
    peopleById([user.id]),
    ownAndViewing(user, (id) => db.from('organizations').select(ORG_REF_COLUMNS).eq('id', id).maybeSingle()),
    // 这家有没有制作台送审的稿子：有，就是「由 Fordexa 代写」的公司，菜单只给审稿那一套
    user.orgId
      ? db.from('scripts').select('id', { count: 'exact', head: true }).eq('org_id', user.orgId).not('review_base', 'is', null).then((r) => r.count ?? 0)
      : Promise.resolve(0),
  ]);

  let orgs: { id: string; name: string; is_active: boolean; members: number }[] | undefined;
  if (user.isAdmin) {
    const [{ data: list }, { data: members }] = await Promise.all([
      db.from('organizations').select('id, name, is_active').order('created_at'),
      db.from('profiles').select('org_id').not('org_id', 'is', null),
    ]);
    const count = new Map<string, number>();
    for (const m of members ?? []) count.set(m.org_id as string, (count.get(m.org_id as string) ?? 0) + 1);
    orgs = (list ?? []).map((o) => ({
      id: o.id as string,
      name: o.name as string,
      is_active: Boolean(o.is_active),
      members: count.get(o.id as string) ?? 0,
    }));
  }

  return json({
    me: people.get(user.id) ?? { id: user.id, name: user.email.split('@')[0], avatarUrl: null, isAdmin: user.isAdmin },
    ownOrgId: user.ownOrgId,
    ownOrg,
    reviewOnly: sent > 0,
    viewing,
    ...(orgs ? { orgs } : {}),
  });
}
