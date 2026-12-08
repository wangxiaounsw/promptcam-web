/**
 * 文章里要 Tony 确认的句子（稿子里 [L] 开头的，依据是 lender 给 broker 的文件，不是官方页面）。
 * 一个 [L] 算一处：从记号到这一行结束（同一行再遇到 [L] 就算下一处）。
 * Tony 点「对」/「不对」存在 review_items.l_checks，按句子的纯文本记：Shawn 改了这句，就要重新确认。
 * 还有没点「对」的，文章不能上网站（web-articles.ts 的 publishBlocker）。
 */

export type Check = { ok: boolean; note: string | null; by: string | null; at: string | null };
export type Checks = Record<string, Check>;
/** n 从 1 开始，按在正文里出现的先后；key 是这句的纯文本，也就是 l_checks 里的键 */
export type Claim = { n: number; key: string; text: string; ok: boolean | null; note: string | null; by: string | null; at: string | null };

const L_MARK = /[ \t]*(?:\*\*)?[[［]L[\]］](?:\*\*)?[ \t]*/g;
export const MARK_RE = /\uE000(\d+)\uE001/;

/** 一句话的纯文本：去掉粗体斜体、(F3) 出处标记，空白并成一个 */
const plain = (s: string) =>
  s.replace(/\s*[（(]F\d+(?:\s*,\s*F\d+)*[)）]/g, '').replace(/\*\*|\*/g, '').replace(/\s+/g, ' ').trim();

/** 数据库里存的 l_checks 收拾成能用的样子：认不出来的条目丢掉 */
export function cleanChecks(raw: unknown): Checks {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Checks = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!v || typeof v !== 'object') continue;
    const r = v as Record<string, unknown>;
    if (typeof r.ok !== 'boolean') continue;
    const str = (x: unknown) => (typeof x === 'string' && x ? x : null);
    out[k] = { ok: r.ok, note: str(r.note), by: str(r.by), at: str(r.at) };
  }
  return out;
}

/** 正文里的每一处 [L]，带上 Tony 点过的结果 */
export function claimsOf(body: string, checks: Checks): Claim[] {
  const out: Claim[] = [];
  const lines = body.replace(/\r\n/g, '\n').split('\n');
  lines.forEach((line, at) => {
    const parts = line.split(L_MARK);
    parts.slice(1).forEach((part, k) => {
      // 记号放在句末、后面没字的：用整行当这一句，照样要确认（不能因为写法不对就漏过去）
      let text = plain(part) || plain(parts.join(' ')) || '[L]';
      // 冒号结尾、下面跟着列表的（「lenders weigh these things:」），列表算这一句的一部分，一起确认
      if (k === parts.length - 2 && text.endsWith(':')) text += listAfter(lines, at + 1);
      const c = checks[text];
      out.push({ n: out.length + 1, key: text, text, ok: c ? c.ok : null, note: c?.note ?? null, by: c?.by ?? null, at: c?.at ?? null });
    });
  });
  return out;
}

/** 从第 from 行起（可以先隔一个空行）连着的列表项，每项一行「\n- 内容」；没有是空字符串 */
function listAfter(lines: string[], from: number): string {
  let i = from;
  if (i < lines.length && !lines[i].trim()) i += 1;
  const items: string[] = [];
  for (; i < lines.length; i += 1) {
    const m = /^\s*(?:[-*]|\d+\.)\s+(.*)$/.exec(lines[i]);
    if (!m) break;
    // 自己带 [L] 的列表项另算一句，这里不重复
    if (!/[[［]L[\]］]/.test(m[1])) items.push(`\n- ${plain(m[1])}`);
  }
  return items.join('');
}

/** 还没点「对」的有几处（点了「不对」的也算） */
export const openClaims = (body: string, raw: unknown): number =>
  claimsOf(body, cleanChecks(raw)).filter((c) => c.ok !== true).length;

/**
 * 审稿页显示用：每个 [L] 换成带编号的记号（私用区字符，不会和正文冲突），编号和 claimsOf 一致。
 * 渲染时用 splitMark 找到它，后半句标出来。
 */
export function markClaims(body: string): string {
  let n = 0;
  return body.replace(/\r\n/g, '\n').split('\n').map((line) => {
    const parts = line.split(L_MARK);
    if (parts.length === 1) return line;
    return parts.reduce((acc, part, i) => {
      if (i === 0) return part;
      n += 1;
      return `${acc}${acc ? ' ' : ''}\uE000${n}\uE001${part}`;
    }, '');
  }).join('\n');
}

/** 一段文字里第一个记号前后：before 照常显示，after 是要 Tony 确认的那句 */
export function splitMark(text: string): { before: string; n: number; after: string } | null {
  const m = MARK_RE.exec(text);
  if (!m) return null;
  return { before: text.slice(0, m.index).trim(), n: Number(m[1]), after: text.slice(m.index + m[0].length).trim() };
}

/** 去掉记号（摘要、中文这些不用标的地方） */
export const stripMarks = (text: string) => text.replace(/\uE000\d+\uE001/g, '');
