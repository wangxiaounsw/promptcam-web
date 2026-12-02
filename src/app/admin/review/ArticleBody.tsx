'use client';

import type { ReactNode } from 'react';
import { pairParas, type ItemSource } from '@/lib/studio/review-items';

/**
 * 文章正文：按文章的样子排（小标题、列表、编号、表格、分隔线、粗体斜体），每一段英文下面跟着这一段的中文。
 * 只认制作台文章里用到的这几种 Markdown，够看就行；认不出来的当普通段落。
 */

/** 稿子里的 [L]（依据是 lender 的 broker 文件）是写稿时自己用的记号，审稿的人不用看，显示前去掉 */
const hideL = (text: string) => text.replace(/\s*(\*\*)?[\[［]L[\]］](\*\*)?\s*/g, ' ').replace(/^ /, '');

/** **粗体**、*斜体*、(F3) 这种出处标记，和其余文字。出处标记变成能点的小角标，点了跳到文末那一条 */
function inline(raw: string): ReactNode[] {
  const text = hideL(raw);
  return text.split(/(\*\*[^*]+\*\*|\*[^*\n]+\*|[（(]F\d+(?:\s*,\s*F\d+)*[)）])/g).map((part, i) => {
    if (/^[（(]F\d/.test(part)) {
      return (
        <sup key={i} className="mx-0.5 whitespace-nowrap text-[11px] font-semibold">
          {(part.match(/F\d+/g) ?? []).map((id, k) => (
            <a key={id} href={`#src-${id}`} className="text-[var(--accent)] hover:underline">{k > 0 ? ' ' : ''}{id}</a>
          ))}
        </sup>
      );
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={i} className="font-bold">{part.slice(2, -2)}</strong>;
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) return <em key={i}>{part.slice(1, -1)}</em>;
    return <span key={i}>{part}</span>;
  });
}

const cells = (row: string) => row.replace(/^\||\|$/g, '').split('|').map((c) => c.trim());

function Block({ text, zh }: { text: string; zh?: boolean }) {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const tone = zh ? 'text-[var(--muted)]' : '';
  const size = zh ? 'text-[15px] leading-[1.8]' : 'text-[17px] leading-[1.75]';
  if (!lines.length) return null;

  const head = /^(#{1,4})\s+(.*)$/.exec(lines[0]);
  if (head && lines.length === 1) {
    return zh
      ? <p className="-mt-1 text-[15px] font-semibold text-[var(--muted)]">{inline(head[2])}</p>
      : <h3 className="mt-6 text-[22px] font-bold leading-[1.35]">{inline(head[2])}</h3>;
  }
  if (lines.every((l) => /^[-*]\s+/.test(l))) {
    return <ul className={`flex list-disc flex-col gap-2 pl-6 ${size} ${tone}`}>{lines.map((l, k) => <li key={k}>{inline(l.replace(/^[-*]\s+/, ''))}</li>)}</ul>;
  }
  if (lines.every((l) => /^\d+\.\s+/.test(l))) {
    return <ol className={`flex list-decimal flex-col gap-2 pl-6 ${size} ${tone}`}>{lines.map((l, k) => <li key={k}>{inline(l.replace(/^\d+\.\s+/, ''))}</li>)}</ol>;
  }
  if (lines.length >= 2 && lines.every((l) => l.startsWith('|')) && /^\|[\s:|-]+\|$/.test(lines[1])) {
    const [first, , ...rest] = lines;
    return (
      <div className="overflow-x-auto">
        <table className={`w-full border-collapse text-left ${zh ? 'text-[14px]' : 'text-[15px]'} ${tone}`}>
          <thead>
            <tr>{cells(first).map((c, k) => <th key={k} className="border-b-2 border-[var(--line)] px-3 py-2 font-bold">{inline(c)}</th>)}</tr>
          </thead>
          <tbody>
            {rest.map((row, r) => (
              <tr key={r}>{cells(row).map((c, k) => <td key={k} className={`border-b border-[var(--row-line)] px-3 py-2 align-top ${k === 0 ? 'font-semibold' : ''}`}>{inline(c)}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  return <p className={`${size} ${tone}`}>{inline(lines.join(' '))}</p>;
}

/** 文末的出处：每条是哪句话的依据、来自哪个官方页面、页面日期，有截图就放截图 */
function Sources({ sources }: { sources: ItemSource[] }) {
  if (!sources.length) return null;
  const shots = sources.filter((x) => x.shotUrl).length;
  return (
    <section className="mt-6 flex flex-col gap-3 rounded-2xl bg-[var(--bg)] p-5">
      <h3 className="text-[18px] font-bold">出处</h3>
      <p className="text-[14px] leading-[1.6] text-[var(--muted)]">
        文章里的小角标（F1、F2…）对应下面这些官方来源，都是 Shawn 写稿前核对过的。{shots > 0 ? `其中 ${shots} 条附了官方页面的截图。` : ''}
      </p>
      <ol className="flex flex-col gap-3">
        {sources.map((x) => (
          <li key={x.id} id={`src-${x.id}`} className="flex scroll-mt-6 flex-col gap-1.5 rounded-xl bg-[var(--bg-raised)] p-3.5 target:outline target:outline-2 target:outline-[var(--accent)]">
            <div className="flex items-baseline gap-2.5">
              <span className="shrink-0 rounded-md bg-[var(--accent-tint)] px-1.5 py-0.5 text-[12px] font-bold text-[var(--accent)]">{x.id}</span>
              <span className="text-[15px] leading-[1.6]">{x.fact}</span>
            </div>
            <p className="break-words text-[13px] leading-[1.6] text-[var(--muted)]">
              {x.url ? <a href={x.url} target="_blank" rel="noreferrer" className="font-medium text-[var(--accent)] underline">{x.source}</a> : x.source}
              {x.date && x.date !== '无日期' ? ` · 页面日期 ${x.date}` : ''}
            </p>
            {x.shotUrl && (
              <a href={x.shotUrl} target="_blank" rel="noreferrer" className="mt-1 block overflow-hidden rounded-lg border border-[var(--line)]">
                {/* eslint-disable-next-line @next/next/no-img-element -- signed storage links, no image optimisation */}
                <img src={x.shotUrl} alt={`${x.id} 的官方页面截图`} loading="lazy" className="block w-full" />
              </a>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

export default function ArticleBody({ body, zh, sources = [] }: { body: string; zh: string | null; sources?: ItemSource[] }) {
  return (
    <div className="flex flex-col gap-3">
      {pairParas(body, zh).map((p, i) =>
        /^-{3,}$/.test(p.en) ? (
          <hr key={i} className="my-3 border-[var(--line)]" />
        ) : (
          <div key={i} className="flex flex-col gap-1.5">
            <div lang="en"><Block text={p.en} /></div>
            {p.zh && <Block text={p.zh} zh />}
          </div>
        ),
      )}
      <Sources sources={sources} />
    </div>
  );
}
