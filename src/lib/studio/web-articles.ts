/**
 * 审稿页里的文章怎么放到客户网站上（先是 Bizzy 的 /resources）：
 * 能不能发（Tony 同意、[L] 的句子 Tony 都确认了、排的上线时间到了）、网址怎么起、正文里的 (F3) 怎么换成角标、封面。
 * web_published_at = 排的上线时间，可以是将来：Shawn 先在「话题管理」排日历，Tony 同意了、日子到了才出现在网站上。
 * 公开接口 /api/public/articles/[org] 用它；规则和「话题管理」页面、制作台 push_review.py 的 web 命令一致。
 * 设计：docs/superpowers/specs/2026-12-08-bizzy-blog-design.md
 */

import { markClaims, openClaims, stripMarks } from './l-claims.ts';

export type WebSource = { n: number; url: string };
export type WebArticle = {
  slug: string; title: string; description: string; category: string | null;
  publishedAt: string; updatedAt: string;
  /** 横版封面 1200×630 的公开网址（Supabase article-images）；没有是 null */
  cover: string | null;
  /** Markdown；出处是 [^1] 这样的角标，对应 sources 里的 n */
  body: string;
  sources: WebSource[];
};

export type WebRow = {
  web_slug: string; title: string; body: string; sources: unknown; category: string | null;
  web_published_at: string; updated_at: string; web_cover: string | null;
};

const SLUG_MAX = 80;

/** Bizzy 网站认的网址格式（bizzy-website src/lib/remoteArticles.ts 同一条）；不合格的它会直接丢掉 */
export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Bizzy 网站代码里自带的 6 篇的网址：重名时网站显示自带的那篇，所以发布时要绕开（制作台、话题管理同一份） */
export const RESERVED_SLUGS = [
  'how-business-loans-work-in-australia', 'five-common-mistakes-when-applying-for-a-business-loan', 'asset-finance-vs-business-loans',
  'how-much-can-a-business-borrow', 'when-should-a-business-consider-a-loan', 'how-finance-brokers-help-businesses-access-funding',
];
const DESCRIPTION_MAX = 160;

/** 标题里冒号、问号前面那半句（至少 3 个词）就够当网址：「Chattel Mortgage vs Finance Lease: What's the Difference?」→ 前半句 */
function headPart(title: string): string {
  const m = /^(.+?)[:?]\s+\S/.exec(title.trim());
  return m && m[1].trim().split(/\s+/).length >= 3 ? m[1] : title;
}

/** 标题 → 网址：只用前半句，小写、非字母数字换成连字符，最长 80（在连字符处截） */
export function slugify(title: string): string {
  const s = headPart(title).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (s.length <= SLUG_MAX) return s;
  const cut = s.slice(0, SLUG_MAX + 1);
  return cut.slice(0, cut.lastIndexOf('-')).replace(/-+$/, '');
}

/** 还有几句 [L] 没确认：审稿页的条目带着 claims（接口算好的），数据库的行带着 l_checks */
type LState = { body: string; l_checks?: unknown; claims?: { ok: boolean | null }[] };
const openOf = (a: LState): number => (a.claims ? a.claims.filter((c) => c.ok !== true).length : openClaims(a.body, a.l_checks));

const blockerOf = (decision: string | null, open: number): string | null =>
  decision !== 'agree' ? '要 Tony 同意才能发' : open > 0 ? `还有 ${open} 句要 Tony 确认` : null;

/** 不能发的原因；null = 可以发（Tony 同意了，[L] 的句子他都点了「对」） */
export function publishBlocker(a: { decision: string | null } & LState): string | null {
  return blockerOf(a.decision, openOf(a));
}

const isLive = (blocked: string | null, at: string | null, now: number): boolean => {
  if (blocked !== null || !at) return false;
  const t = Date.parse(at);
  return Number.isFinite(t) && t <= now;
};

/** 这一篇此刻该不该出现在网站上：能发，而且排的上线时间已经到了 */
export function liveOnSite(a: { decision: string | null; web_published_at: string | null } & LState, now: number): boolean {
  return isLive(publishBlocker(a), a.web_published_at, now);
}

/** 悉尼时间的「12月15日 周二」 */
export const siteDay = (iso: string): string =>
  new Date(iso).toLocaleDateString('zh-CN', { timeZone: 'Australia/Sydney', month: 'long', day: 'numeric', weekday: 'short' });

type NoteInput = { decision: string | null; webOn: string | null } & LState;

/** 审稿页上给 Tony 看的一句：这篇排在哪天上网站、现在在不在网站上；没排是 null */
export function siteNote(a: NoteInput, now: number): string | null {
  if (!a.webOn || !Number.isFinite(Date.parse(a.webOn))) return null;
  const day = siteDay(a.webOn);
  const open = openOf(a);
  if (isLive(blockerOf(a.decision, open), a.webOn, now)) return `已在 bizzyfinance.com.au 上（${day}起）。改成别的选择，几分钟内会从网站撤下。`;
  const need = [a.decision !== 'agree' ? '选「同意」' : '', open > 0 ? `确认标出来的 ${open} 句` : ''].filter(Boolean).join('、');
  if (Date.parse(a.webOn) > now) return `排在 ${day} 上 bizzyfinance.com.au。${need ? `要先${need}，` : ''}到日子自动上网站。`;
  return `原定 ${day} 上网站，等${need}后马上上。`;
}

/** 文章列表卡片上的一小行网站状态：已上线 / 排在哪天 / 过了日子还在等；没排是 null */
export function siteBadge(a: NoteInput, now: number): { text: string; live: boolean } | null {
  if (!a.webOn || !Number.isFinite(Date.parse(a.webOn))) return null;
  const day = new Date(a.webOn).toLocaleDateString('zh-CN', { timeZone: 'Australia/Sydney', month: 'numeric', day: 'numeric' });
  if (isLive(publishBlocker(a), a.webOn, now)) return { text: `已在网站上 · ${day}起`, live: true };
  return { text: Date.parse(a.webOn) > now ? `排在 ${day} 上网站` : `原定 ${day} 上网站，还在等`, live: false };
}

/** 封面只认 https 的图片网址，别的当没有 */
export const coverOf = (url: string | null): string | null =>
  url && /^https:\/\/\S+\.(jpe?g|png|webp)$/i.test(url.trim()) ? url.trim() : null;

/** 出处 id → 网址（只要 https 的） */
function webAddresses(raw: unknown): Map<string, string> {
  const out = new Map<string, string>();
  if (!Array.isArray(raw)) return out;
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue;
    const { id, url } = r as Record<string, unknown>;
    if (typeof id === 'string' && typeof url === 'string' && /^https:\/\/\S+$/.test(url.trim())) out.set(id.trim(), url.trim());
  }
  return out;
}

/**
 * 「 (F2, F3)」→「[^1][^2]」，按第一次出现编号；没网址的标记连同前面的空格一起去掉。
 * 编号跟网址走：两个 F 指向同一页，就是同一个数字，Sources 里也只列一次。
 */
function footnotes(body: string, urls: Map<string, string>): { body: string; sources: WebSource[] } {
  const numberOf = new Map<string, number>();
  const sources: WebSource[] = [];
  const text = body.replace(/[ \t]*\((F\d+(?:\s*,\s*F\d+)*)\)/g, (_m, list: string) => {
    const ns = list.split(/\s*,\s*/).flatMap((id) => {
      const url = urls.get(id);
      if (!url) return [];
      if (!numberOf.has(url)) {
        numberOf.set(url, sources.length + 1);
        sources.push({ n: sources.length + 1, url });
      }
      return [numberOf.get(url)!];
    });
    return [...new Set(ns)].map((n) => `[^${n}]`).join('');
  });
  return { body: text, sources };
}

/** 去掉结尾的「*Bizzy Finance*」署名 */
const dropSignature = (body: string) => body.replace(/\s*\n\*Bizzy Finance\*\s*$/, '').trim();

/** 第一段纯文本，最多 160 字符（超了在词边界截断加 …） */
function describe(body: string): string {
  const first = body.split(/\n{2,}/).map((b) => b.trim()).find((b) => b && !/^(#|-|\||\d+\.)/.test(b)) ?? '';
  const plain = first
    .replace(/\[\^\d+\]/g, '')
    .replace(/[ \t]*\(F\d+(?:\s*,\s*F\d+)*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[*_`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (plain.length <= DESCRIPTION_MAX) return plain;
  const cut = plain.slice(0, DESCRIPTION_MAX);
  return `${cut.slice(0, cut.lastIndexOf(' ')).replace(/[\s,.;:]+$/, '')}…`;
}

export function toWebArticle(row: WebRow): WebArticle {
  // [L] 是写稿和审稿用的记号（Tony 确认过才发得出来），网站上不出现
  const raw = dropSignature(hideL(row.body.replace(/\r\n/g, '\n')));
  const { body, sources } = footnotes(raw, webAddresses(row.sources));
  return {
    slug: row.web_slug, title: row.title, description: describe(raw), category: row.category,
    publishedAt: row.web_published_at, updatedAt: row.updated_at, cover: coverOf(row.web_cover), body, sources,
  };
}

/** 稿子里的 [L] 记号（网站不会带着它上线） */
export const hideL = (text: string) => text.replace(/[ \t]*(\*\*)?[[［]L[\]］](\*\*)?/g, '');

/**
 * 审稿页「网站上的样子」：和公开接口给 Bizzy 网站的是同一份转换（角标编号、去署名、摘要），
 * 还没排日子的 publishedAt 是 null。[L] 换成带编号的记号（l-claims.ts 的 markClaims），页面上把要 Tony 确认的句子标出来；摘要里不标。
 */
export function sitePreview(a: { title: string; body: string; sources: unknown; webOn: string | null; cover: string | null }):
  Omit<WebArticle, 'publishedAt' | 'slug' | 'category' | 'updatedAt'> & { publishedAt: string | null } {
  const w = toWebArticle({
    web_slug: '', title: a.title, body: markClaims(a.body), sources: a.sources, category: null,
    web_published_at: a.webOn ?? '', updated_at: '', web_cover: a.cover,
  });
  return { title: w.title, description: stripMarks(w.description), cover: w.cover, body: w.body, sources: w.sources, publishedAt: a.webOn };
}
