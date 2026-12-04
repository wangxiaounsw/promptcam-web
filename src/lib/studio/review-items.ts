/**
 * 审稿页上除口播稿以外的两类：话题（要不要做这一集）和文章。
 * 每条客户可以选 同意 / 不同意 / 以后再说，可以留多条意见。纯函数和类型，前后端和测试共用。
 */

export const ITEM_KINDS = ['direction', 'topic', 'article', 'carousel'] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];
export const KIND_NAME: Record<ItemKind, string> = { direction: '近期方向', topic: '话题', article: '文章', carousel: '图文' };

export const DECISIONS = ['agree', 'disagree', 'later'] as const;
export type Decision = (typeof DECISIONS)[number];
export const DECISION_NAME: Record<Decision, string> = { agree: '同意', disagree: '不同意', later: '以后再说' };

export const ITEM_LIMITS = { title: 200, body: 40000, note: 2000, batch: 30 };

/** 文章里 (F3) 这种标记指向的出处。shotUrl 是官方页面截图（一小时有效的签名链接） */
export type ItemSource = { id: string; fact: string; source: string; date: string; url: string | null; shotUrl: string | null };
export type ItemNote = { id: string; body: string; createdAt: string; author: string; mine: boolean };
export type ReviewItem = {
  id: string; kind: ItemKind; title: string; body: string;
  /** 中文对照：和 body 一段对一段（空行分段）；没有是 null */
  bodyZh: string | null;
  sources: ItemSource[];
  /** 图文的图片，按顺序（一小时有效的签名链接）；别的类型是空的 */
  images: string[];
  decision: Decision | null; decidedAt: string | null; decidedBy: string | null;
  notes: ItemNote[];
};

type Result<T> = { value: T; error: null } | { value: null; error: string };

export const isKind = (v: unknown): v is ItemKind => (ITEM_KINDS as readonly unknown[]).includes(v);

/** null = 撤回表态 */
export function cleanDecision(v: unknown): Result<Decision | null> {
  if (v === null || v === '') return { value: null, error: null };
  return (DECISIONS as readonly unknown[]).includes(v) ? { value: v as Decision, error: null } : { value: null, error: '只能选同意、不同意或以后再说' };
}

export function cleanNote(v: unknown): Result<string> {
  const text = String(v ?? '').trim();
  if (!text) return { value: null, error: '意见是空的' };
  if (text.length > ITEM_LIMITS.note) return { value: null, error: `意见太长了（最多 ${ITEM_LIMITS.note} 个字）` };
  return { value: text, error: null };
}

/**
 * 一次加多个话题：一行一个。一行里用「｜」或「|」隔开标题和一句说明（说明可以没有）。
 * 空行跳过，最多 30 个。
 */
/** 客户整篇改「近期方向」时交上来的正文：去掉首尾空白，不能空，不能超长 */
export function cleanItemBody(v: unknown): Result<string> {
  const text = typeof v === 'string' ? v.replace(/\r\n/g, '\n').trim() : '';
  if (!text) return { value: null, error: '内容不能是空的' };
  if (text.length > ITEM_LIMITS.body) return { value: null, error: `太长了，最多 ${ITEM_LIMITS.body} 个字` };
  return { value: text, error: null };
}

export function parseTopics(raw: unknown): Result<{ title: string; body: string }[]> {
  const rows = String(raw ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!rows.length) return { value: null, error: '一行写一个话题' };
  if (rows.length > ITEM_LIMITS.batch) return { value: null, error: `一次最多加 ${ITEM_LIMITS.batch} 个` };
  const out = rows.map((row) => {
    const at = row.search(/[|｜]/);
    return at < 0 ? { title: row, body: '' } : { title: row.slice(0, at).trim(), body: row.slice(at + 1).trim() };
  });
  if (out.some((t) => !t.title)) return { value: null, error: '有一行没有标题' };
  if (out.some((t) => t.title.length > ITEM_LIMITS.title)) return { value: null, error: `标题最多 ${ITEM_LIMITS.title} 个字` };
  return { value: out, error: null };
}

/** 还没表态的有几条（「以后再说」算表过态） */
export const waitingCount = (items: { decision: Decision | null }[]): number => items.filter((i) => i.decision === null).length;

/** 正文按空行切成段 */
export const toParas = (text: string): string[] => text.replace(/\r\n/g, '\n').split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);

/** 一段英文配一段中文；段数对不上就不配（宁可没有中文，也不能配错段）。'…' 是还没翻的段 */
export function pairParas(body: string, zh: string | null): { en: string; zh: string }[] {
  const en = toParas(body);
  const cn = zh ? toParas(zh) : [];
  const ok = cn.length === en.length;
  return en.map((block, i) => ({ en: block, zh: ok && cn[i] !== '…' ? cn[i] : '' }));
}

/** 数据库里存的出处（制作台推过来的 json）收拾成能用的样子；shot 是存储路径，由接口换成签名链接 */
export function cleanSources(raw: unknown): (Omit<ItemSource, 'shotUrl'> & { shot: string | null })[] {
  if (!Array.isArray(raw)) return [];
  const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  return raw
    .map((r) => (r && typeof r === 'object' ? (r as Record<string, unknown>) : {}))
    .filter((r) => /^F\d+$/.test(text(r.id)))
    .map((r) => ({
      id: text(r.id), fact: text(r.fact), source: text(r.source), date: text(r.date),
      url: /^https:\/\//.test(text(r.url)) ? text(r.url) : null,
      shot: text(r.shot) || null,
    }));
}
