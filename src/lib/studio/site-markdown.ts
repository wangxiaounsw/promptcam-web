/*
 * 和 Bizzy 网站（bizzy-website/src/lib/markdown.ts）一模一样的 Markdown 读法，审稿页的「网站上的样子」用它，
 * 这样 Tony 看到的分段、列表、表格和网站上完全一致。改这里时两边一起改。
 */

export type Inline =
  | { t: 'text'; v: string }
  | { t: 'strong' | 'em'; children: Inline[] }
  | { t: 'footnote'; n: number }
  | { t: 'link'; href: string; children: Inline[] };

export type Block =
  | { type: 'h2' | 'h3' | 'p'; inline: Inline[] }
  | { type: 'ul' | 'ol'; items: Inline[][] }
  | { type: 'table'; head: Inline[][]; rows: Inline[][][] }
  | { type: 'hr' };

const TOKEN = /\*\*(.+?)\*\*|\*(?!\s)(.+?)\*|\[\^(\d+)\]|\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/;

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  const push = (v: string) => {
    if (!v) return;
    const last = out[out.length - 1];
    if (last?.t === 'text') last.v += v;
    else out.push({ t: 'text', v });
  };
  let rest = text;
  while (rest) {
    const m = TOKEN.exec(rest);
    if (!m) {
      push(rest);
      break;
    }
    push(rest.slice(0, m.index));
    if (m[1] !== undefined) out.push({ t: 'strong', children: parseInline(m[1]) });
    else if (m[2] !== undefined) out.push({ t: 'em', children: parseInline(m[2]) });
    else if (m[3] !== undefined) out.push({ t: 'footnote', n: Number(m[3]) });
    else out.push({ t: 'link', href: m[5], children: parseInline(m[4]) });
    rest = rest.slice(m.index + m[0].length);
  }
  return out;
}

const cells = (row: string) =>
  row.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => parseInline(c.trim()));
const isTableRule = (line: string) => /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/.test(line);

export function toBlocks(md: string): Block[] {
  const blocks: Block[] = [];
  let para: string[] = [];
  let list: { type: 'ul' | 'ol'; items: Inline[][] } | null = null;
  let table: string[] = [];

  const flush = () => {
    if (para.length) blocks.push({ type: 'p', inline: parseInline(para.join(' ')) });
    if (list) blocks.push(list);
    if (table.length) {
      const [head, ...rest] = table;
      blocks.push({ type: 'table', head: cells(head), rows: rest.filter((r) => !isTableRule(r)).map(cells) });
    }
    para = [];
    list = null;
    table = [];
  };

  for (const raw of md.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim();
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    const bullet = /^[-*]\s+(.*)$/.exec(line);
    const numbered = /^\d+\.\s+(.*)$/.exec(line);

    if (!line) flush();
    else if (heading) {
      flush();
      blocks.push({ type: heading[1].length === 3 ? 'h3' : 'h2', inline: parseInline(heading[2]) });
    } else if (/^-{3,}$/.test(line)) {
      flush();
      blocks.push({ type: 'hr' });
    } else if (line.startsWith('|')) {
      if (!table.length) flush();
      table.push(line);
    } else if (bullet || numbered) {
      const type = bullet ? 'ul' : 'ol';
      if (!list || list.type !== type) flush();
      list ??= { type, items: [] };
      list.items.push(parseInline((bullet ?? numbered)![1]));
    } else {
      if (list || table.length) flush();
      para.push(line);
    }
  }
  flush();
  return blocks;
}
