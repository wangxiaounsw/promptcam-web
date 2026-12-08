import type { NextRequest } from 'next/server';
import { admin } from '@/lib/auth';
import { SLUG_RE, liveOnSite, toWebArticle, type WebRow } from '@/lib/studio/web-articles';

export const runtime = 'nodejs';

/**
 * 公开、不用登录：这家公司发布到网站上的文章（Bizzy 网站每分钟读一次，放在 /resources）。
 *   GET /api/public/articles/<org id> → { articles: WebArticle[] }，发布时间新到旧
 * 只给 Tony 同意过、[L] 的句子 Tony 都点了「对」、排的上线时间（web_published_at）已经到了的；其它一概不出。
 * 排在将来的不用定时任务：网站每分钟来读一次，日子一到这里就会给出去。
 * 发布、撤下在「话题管理」或 制作台 push_review.py web/unweb 里做。
 * 设计：docs/superpowers/specs/2026-12-08-bizzy-blog-design.md
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Short on purpose: taking an article down must show on the client's site within a couple of minutes.
const CACHE = 'public, s-maxage=60, stale-while-revalidate=60';

export async function GET(_req: NextRequest, { params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  if (!UUID.test(org)) return Response.json({ error: 'not found' }, { status: 404 });

  const { data, error } = await admin()
    .from('review_items')
    .select('web_slug, title, body, sources, category, web_published_at, updated_at, web_cover, decision, l_checks')
    .eq('org_id', org)
    .eq('kind', 'article')
    .eq('decision', 'agree')
    .lte('web_published_at', new Date().toISOString())
    .not('web_slug', 'is', null)
    .order('web_published_at', { ascending: false });
  if (error) {
    console.error('public articles: query failed', error.code);
    return Response.json({ error: 'unavailable' }, { status: 502 });
  }

  const rows = (data ?? []) as (WebRow & { decision: string | null; l_checks: unknown })[];
  const bad = rows.filter((r) => !SLUG_RE.test(r.web_slug));
  if (bad.length) console.warn('public articles: skipped, address the site would not accept', bad.map((r) => r.web_slug));
  const now = Date.now();
  const articles = rows
    .filter((r) => SLUG_RE.test(r.web_slug) && liveOnSite(r, now))
    .map(toWebArticle);
  return Response.json({ articles }, { headers: { 'Cache-Control': CACHE } });
}
