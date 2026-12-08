/**
 * 审稿页的纯函数：把一篇口播稿切成「一句英文 + 一句中文」，换掉其中一句，判断确认状态。
 * 不 import 任何只能在服务端用的东西。
 *
 * 行号约定：正文按 \n 切开后的下标，空行也占一个下标（空行是段和段之间的分隔）。
 * body_zh、review_base 和正文行数一样时才一行对一行地用，对不上就当没有。
 */

import { diffSeq } from './prompt-diff.ts';

type Result<T> = { value: T; error: null } | { value: null; error: string };

export const REVIEW_LINE_MAX = 500;
export const REVIEW_BODY_MAX = 20000;

export type ReviewLine = {
  /** 这句在正文里的行号 */
  i: number;
  en: string;
  /** 中文对照；还没有（或客户刚改过、等重翻）是 '' */
  zh: string;
  /** 客户改过这句：推过来时的原句；'' = 这句是后来加的；没改过是 null */
  before: string | null;
};

export type ReviewBlock = { lines: ReviewLine[] };

const split = (text: string): string[] => text.replace(/\r\n/g, '\n').split('\n');

/** 行数对得上才用，对不上回 null */
function aligned(other: string | null | undefined, count: number): string[] | null {
  if (typeof other !== 'string') return null;
  const lines = split(other);
  return lines.length === count ? lines : null;
}

/**
 * 每一句「改之前」是什么：拿推过来时的那一版和现在逐句对比（整篇改以后句子会增减，不能按行号比）。
 * 一处改动里，删掉的和加上的按先后配对：配上的是「改过」，多出来的加句是 ''。没变的句子不在结果里。
 */
function beforeByLine(lines: string[], base: string | null): Map<number, string> {
  const out = new Map<number, string>();
  if (typeof base !== 'string') return out;
  const now = lines.map((l, i) => ({ i, text: l.trim() })).filter((l) => l.text);
  const was = split(base).map((l) => l.trim()).filter(Boolean);
  let at = 0; // 走到现在这一版的第几句
  let gone: string[] = [];
  let added: number[] = [];
  const flush = () => {
    added.forEach((i, k) => out.set(i, gone[k] ?? ''));
    gone = [];
    added = [];
  };
  for (const d of diffSeq(was, now.map((l) => l.text))) {
    if (d.kind === 'del') gone.push(d.text);
    else if (d.kind === 'add') added.push(now[at++].i);
    else {
      flush();
      at++;
    }
  }
  flush();
  return out;
}

/** 正文切成段（空行分段），每句带上中文和「改之前」 */
export function toBlocks(body: string, zh: string | null, base: string | null): ReviewBlock[] {
  const lines = split(body);
  const zhLines = aligned(zh, lines.length);
  const before = beforeByLine(lines, base);
  const blocks: ReviewBlock[] = [];
  let current: ReviewLine[] = [];
  lines.forEach((raw, i) => {
    const en = raw.trim();
    if (!en) {
      if (current.length) blocks.push({ lines: current });
      current = [];
      return;
    }
    current.push({ i, en, zh: zhLines ? zhLines[i].trim() : '', before: before.has(i) ? (before.get(i) as string) : null });
  });
  if (current.length) blocks.push({ lines: current });
  return blocks;
}

export function countChanged(blocks: ReviewBlock[]): number {
  return blocks.reduce((n, b) => n + b.lines.filter((l) => l.before !== null).length, 0);
}

/** 换掉第 i 行。新句子压成一行（换行变空格），不能空，不能太长；只能换有字的行 */
export function replaceLine(body: string, i: number, raw: unknown): Result<string> {
  if (typeof raw !== 'string') return { value: null, error: '句子不能为空' };
  const text = raw.replace(/\s+/g, ' ').trim();
  if (!text) return { value: null, error: '句子不能为空。想删掉这句，在下面的意见里告诉 Shawn' };
  if ([...text].length > REVIEW_LINE_MAX) return { value: null, error: `一句最多 ${REVIEW_LINE_MAX} 个字符` };
  const lines = split(body);
  if (!Number.isInteger(i) || i < 0 || i >= lines.length || !lines[i].trim()) {
    return { value: null, error: '找不到这一句，刷新一下再试' };
  }
  lines[i] = text;
  return { value: lines.join('\n'), error: null };
}

/** 第 i 行英文改了：那一行中文清空（等制作台重翻）。中文对不上行数就整个不要了 */
export function blankZhLine(zh: string | null, body: string, i: number): string | null {
  const zhLines = aligned(zh, split(body).length);
  if (!zhLines) return null;
  zhLines[i] = '';
  return zhLines.join('\n');
}

/** 整篇改：收拾成「一句一行、段和段之间空一行」。不能空，不能太长 */
export function cleanBody(raw: unknown): Result<string> {
  if (typeof raw !== 'string') return { value: null, error: '没收到正文' };
  const lines = split(raw).map((l) => l.replace(/\s+/g, ' ').trim());
  const out: string[] = [];
  for (const l of lines) {
    if (l || (out.length && out[out.length - 1])) out.push(l);
  }
  while (out.length && !out[out.length - 1]) out.pop();
  const text = out.join('\n');
  if (!text) return { value: null, error: '正文不能是空的' };
  if (text.length > REVIEW_BODY_MAX) return { value: null, error: `正文太长了（最多 ${REVIEW_BODY_MAX} 个字符）` };
  if (out.some((l) => l.length > REVIEW_LINE_MAX)) return { value: null, error: `有一句超过 ${REVIEW_LINE_MAX} 个字符了：一句一行，长的拆成两句` };
  return { value: text, error: null };
}

/** 整篇改以后的中文：没变的句子带着原来的中文走，改过和新加的句子留空（等制作台重翻）。原来没有中文就还是没有 */
export function carryZh(oldBody: string, oldZh: string | null, newBody: string): string | null {
  const old = split(oldBody);
  const zhLines = aligned(oldZh, old.length);
  if (!zhLines) return null;
  const known = new Map<string, string>();
  old.forEach((l, i) => {
    const en = l.trim();
    if (en && zhLines[i].trim() && !known.has(en)) known.set(en, zhLines[i].trim());
  });
  return split(newBody).map((l) => known.get(l.trim()) ?? '').join('\n');
}

export type ApprovalState = 'pending' | 'approved' | 'changed';

/** approved：确认的就是现在这一版；changed：确认过，之后正文又变了 */
export function approvalState(approvedAt: string | null, approvedHash: string | null, bodyHash: string): ApprovalState {
  if (!approvedAt) return 'pending';
  return approvedHash === bodyHash ? 'approved' : 'changed';
}

/**
 * 审稿页只列「制作台送来审的」稿子：review_base 有值（push.py 推送时写的），还没录的视频口播稿，有正文。
 * 别的稿子（客户自己写的、工作台里生成的）正文不是一句一行，切开会乱，所以不进这一页。
 */
export function reviewable(row: { kind: string; status: string; stage: string; body: string; review_base: string | null }): boolean {
  return row.review_base !== null && row.kind === 'video' && row.status === 'ready'
    && (row.stage === 'draft' || row.stage === 'final') && row.body.trim() !== '';
}

/**
 * 送审过、已经录了的稿子：审稿页底部「已录 N 篇」，客户只能看。
 * 标成已录（status=recorded）或进度到了 已录 / 已剪 / 已发布 都算；移出口播库的（archived）不算。
 */
export function wasRecorded(row: { kind: string; status: string; stage: string; body: string; review_base: string | null }): boolean {
  if (row.review_base === null || row.kind !== 'video' || row.status === 'archived' || row.body.trim() === '') return false;
  return row.status === 'recorded' || row.stage === 'recorded' || row.stage === 'cut' || row.stage === 'published';
}

/** 审稿页上的一篇（接口回给页面的样子） */
export type ReviewScript = {
  id: string; title: string; episode: number | null; recordBy: string | null;
  state: ApprovalState; approvedAt: string | null; blocks: ReviewBlock[]; lines: number; changed: number;
};
