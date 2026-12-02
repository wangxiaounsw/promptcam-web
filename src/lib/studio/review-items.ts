/**
 * 审稿页上除口播稿以外的两类：话题（要不要做这一集）和文章。
 * 每条客户可以选 同意 / 不同意 / 以后再说，可以留多条意见。纯函数和类型，前后端和测试共用。
 */

export const ITEM_KINDS = ['topic', 'article'] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];
export const KIND_NAME: Record<ItemKind, string> = { topic: '话题', article: '文章' };

export const DECISIONS = ['agree', 'disagree', 'later'] as const;
export type Decision = (typeof DECISIONS)[number];
export const DECISION_NAME: Record<Decision, string> = { agree: '同意', disagree: '不同意', later: '以后再说' };

export const ITEM_LIMITS = { title: 200, body: 40000, note: 2000, batch: 30 };

export type ItemNote = { id: string; body: string; createdAt: string; author: string; mine: boolean };
export type ReviewItem = {
  id: string; kind: ItemKind; title: string; body: string;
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
