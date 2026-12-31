/**
 * 「我的」页上那行「所属公司」的数据：自己的公司，和正在看的公司，是两回事。
 * 管理员能切换正在看的（orgId）；自己属于哪家（ownOrgId）不跟着变。
 * 纯逻辑，查库的那一步由接口传进来。
 */

/** 给浏览器的公司信息只有这两项。公司表里还有内部备注、风格提示词等，一律不带出去 */
export type OrgRef = { id: string; name: string };
export const ORG_REF_COLUMNS = 'id, name';

type Row = { data: unknown; error: unknown };
export type FindOrg = (id: string) => PromiseLike<Row>;

/** 只留 id 和 name；查库出错、没查到、形状不对都算 null */
export function orgRef(row: Row): OrgRef | null {
  if (row.error || !row.data || typeof row.data !== 'object') return null;
  const { id, name } = row.data as { id?: unknown; name?: unknown };
  return typeof id === 'string' && typeof name === 'string' ? { id, name } : null;
}

/**
 * ownOrg：自己的公司。null = 没挂公司；undefined（JSON 里就是没有这一项）= 挂了公司但名字没查到，
 * 页面上这一行先不显示 —— 不能把有公司的人写成「未加入」。
 * viewing：正在看的公司，查不到是 null（和原来一样）。
 */
export async function ownAndViewing(
  user: { ownOrgId: string | null; orgId: string | null },
  findOrg: FindOrg,
): Promise<{ ownOrg: OrgRef | null | undefined; viewing: OrgRef | null }> {
  const lookup = async (id: string | null): Promise<OrgRef | null> => {
    if (!id) return null;
    try {
      return orgRef(await findOrg(id));
    } catch {
      return null;
    }
  };
  // 绝大多数人正在看的就是自己的公司：只查一次
  const same = user.orgId === user.ownOrgId;
  const [own, viewing] = await Promise.all([lookup(user.ownOrgId), same ? null : lookup(user.orgId)]);
  return {
    ownOrg: user.ownOrgId === null ? null : (own ?? undefined),
    viewing: same ? own : viewing,
  };
}
