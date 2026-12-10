/**
 * 审稿页上除口播稿以外的两类：话题（要不要做这一集）和文章。
 * 每条客户可以选 同意 / 不同意 / 以后再说，可以留多条意见。纯函数和类型，前后端和测试共用。
 */

import type { Claim } from './l-claims.ts';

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
  /** 文章的分类（车贷 / 生意用车和 GST / 生意贷款），左边列表按它筛；没有是 null */
  category: string | null;
  /** 话题的编号（数据库里的 position），和制作台「话题管理」里的编号一致 */
  no: number;
  /** 话题打的星（1-5，有多感兴趣）；没打是 null */
  stars: number | null;
  /** 话题写成了哪一集（如 ep07） */
  doneRef: string | null;
  /** 文章、图文是哪一集（如 ep07），制作台推的时候写的 */
  ref: string | null;
  /** 文章排的上网站时间（Shawn 在「话题管理」排的，可以是将来）；没排是 null */
  webOn: string | null;
  /** 文章的封面（公开网址）：wide 横版 1200×630 上网站，tall 竖版 1080×1350 发社媒；别的类型是 null */
  covers: { wide: string | null; tall: string | null } | null;
  /** 文章里 [L] 开头、要 Tony 确认的句子（l-claims.ts），带他点过的结果；别的类型是空的 */
  claims: Claim[];
  /** 归档的原因（「已写成第 07 集」「不做」「已发布」「已被新方向替代」）；null = 还在列表里。归档的客户只能看 */
  archived: string | null;
};

/** 选了「不同意」的话题过多久归档：留一天给点错的人改回来 */
export const DISAGREE_GRACE_MS = 24 * 60 * 60 * 1000;

export const ARCHIVED_ERROR = '这一条已经归档了，有想法请联系 Shawn';

type ArchiveInput = {
  id: string; kind: ItemKind; decision: Decision | null; decidedAt: string | null;
  doneRef: string | null; archivedAt: string | null;
};

/** 'ep07' → '07'；认不出就原样 */
const episodeOf = (ref: string): string => /^ep(\d+)$/i.exec(ref.trim())?.[1] ?? ref.trim();

/**
 * 这一条归档了没有，归档了是什么原因。
 * latestDirectionId：这家公司最新的一条近期方向，别的近期方向都算被替代了。
 */
export function archiveReason(item: ArchiveInput, now: number, latestDirectionId: string | null): string | null {
  if (item.kind === 'topic') {
    if (item.doneRef) return `已写成第 ${episodeOf(item.doneRef)} 集`;
    if (item.decision === 'disagree' && item.decidedAt && now - Date.parse(item.decidedAt) >= DISAGREE_GRACE_MS) return '不做';
    return null;
  }
  if (item.kind === 'direction') return latestDirectionId !== null && item.id !== latestDirectionId ? '已被新方向替代' : null;
  return item.archivedAt ? '已发布' : null;
}

/** 左边列表顶上的状态筛选 */
export const FILTERS = ['waiting', 'agree', 'disagree', 'later', 'all'] as const;
export type Filter = (typeof FILTERS)[number];
export const FILTER_NAME: Record<Filter, string> = { waiting: '等你看', agree: '同意', disagree: '不同意', later: '以后再说', all: '全部' };

type Stateful = { decision: Decision | null; claims?: { ok: boolean | null }[] };

/** 文章里还有几句 [L] 没点「对」 */
export const openCount = (item: { claims?: { ok: boolean | null }[] }): number => (item.claims ?? []).filter((c) => c.ok !== true).length;

/** 同意了但还有句子没确认的，算「等你看」，不算「同意」 */
export function matchesFilter(item: Stateful, f: Filter): boolean {
  if (f === 'all') return true;
  const pending = item.decision === 'agree' && openCount(item) > 0;
  if (f === 'waiting') return item.decision === null || pending;
  if (f === 'agree') return item.decision === 'agree' && !pending;
  return item.decision === f;
}

/** 每个筛选下有几条（只算没归档的） */
export function filterCounts(items: (Stateful & { archived: string | null })[]): Record<Filter, number> {
  const live = items.filter((i) => i.archived === null);
  return Object.fromEntries(FILTERS.map((f) => [f, live.filter((i) => matchesFilter(i, f)).length])) as Record<Filter, number>;
}

/** 打开时停在哪个筛选：有等着看的就停在「等你看」，没有就「全部」 */
export const defaultFilter = (counts: Record<Filter, number>): Filter => (counts.waiting > 0 ? 'waiting' : 'all');

/** 这一栏有哪些分类（按出现的先后，去重） */
export const categoriesOf = (items: { category: string | null }[]): string[] =>
  [...new Set(items.map((i) => i.category).filter((c): c is string => Boolean(c)))];

type Result<T> = { value: T; error: null } | { value: null; error: string };

export const isKind = (v: unknown): v is ItemKind => (ITEM_KINDS as readonly unknown[]).includes(v);

/** 话题栏的排序 */
export const SORTS = ['no', 'stars', 'new'] as const;
export type Sort = (typeof SORTS)[number];
export const SORT_NAME: Record<Sort, string> = { no: '按编号', stars: '星多的在前', new: '新加的在前' };

/** 话题排序：星级相同（或都没打）时按编号 */
export function sortTopics<T extends { no: number; stars: number | null }>(items: T[], s: Sort): T[] {
  const out = [...items];
  if (s === 'no') return out.sort((a, b) => a.no - b.no);
  if (s === 'new') return out.sort((a, b) => b.no - a.no);
  return out.sort((a, b) => (b.stars ?? 0) - (a.stars ?? 0) || a.no - b.no);
}

/** 星级：1-5 的整数；null 或 0 = 清掉 */
export function cleanStars(v: unknown): Result<number | null> {
  if (v === null || v === 0 || v === '') return { value: null, error: null };
  return Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 5 ? { value: v as number, error: null } : { value: null, error: '星级只能是 1 到 5' };
}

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

/** 还没表态、也没归档的有几条（「以后再说」算表过态；同意了但还有句子没确认的也算） */
export const waitingCount = (items: (Stateful & { archived?: string | null })[]): number =>
  items.filter((i) => !i.archived && matchesFilter(i, 'waiting')).length;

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
