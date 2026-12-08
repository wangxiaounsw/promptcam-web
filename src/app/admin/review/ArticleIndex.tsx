'use client';

import { useState } from 'react';
import {
  DECISION_NAME, FILTERS, FILTER_NAME, categoriesOf, filterCounts, matchesFilter, openCount,
  type Filter, type ReviewItem,
} from '@/lib/studio/review-items';
import { siteBadge, sitePreview } from '@/lib/studio/web-articles';

/**
 * 审稿页「文章」的标题页：照 Bizzy 网站的 Blog 列表页排（bizzy-website 的 ResourcesView），
 * 一篇一张卡，卡上多一行审核情况（客户选了什么、几条意见、网站上排在哪天）。点卡片进文章页。
 * 网站的颜色和字号抄过来；改网站的 Blog 页时这里一起改。
 */

const C = { brand: '#fcd246', charcoal: '#3c3c3c', ink: '#18181b', muted: '#52525b', line: '#e4e4e7' };

const TONE: Record<string, string> = {
  agree: 'bg-[#15803d] text-white',
  disagree: 'bg-[#b91c1c] text-white',
  later: 'bg-[var(--viewing)] text-white',
  waiting: 'bg-[#fcd246] text-[#18181b]',
  archived: 'bg-[#e4e4e7] text-[#52525b]',
};

function Cover({ src }: { src: string | null }) {
  if (!src) {
    return (
      <div aria-hidden="true" className="flex aspect-[1200/630] w-full items-end border-b p-6" style={{ background: C.brand, borderColor: C.line }}>
        <span className="rounded px-2.5 py-1 text-xs font-bold uppercase tracking-wider text-white" style={{ background: C.charcoal }}>Bizzy Finance</span>
      </div>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element -- public storage file, same as the site shows
  return <img src={src} alt="" width={1200} height={630} loading="lazy" decoding="async" className="aspect-[1200/630] w-full border-b object-cover" style={{ borderColor: C.line }} />;
}

function ArticleCard({ a, onPick }: { a: ReviewItem; onPick: (id: string) => void }) {
  const p = sitePreview({ title: a.title, body: a.body, sources: a.sources, webOn: a.webOn, cover: a.covers?.wide ?? null });
  const open = openCount(a);
  // 同意了但还有句子没确认的，和「等你看」一样标黄：不然看着像已经能上网站了
  const pending = a.decision === 'agree' && open > 0;
  const state = a.archived ? 'archived' : pending ? 'waiting' : a.decision ?? 'waiting';
  const said = a.archived ? `已归档 · ${a.archived}`
    : pending ? `同意了 · 还有 ${open} 句要确认`
      : a.decision ? `客户选了「${DECISION_NAME[a.decision]}」`
        : open > 0 ? `等你看 · ${open} 句要确认` : '等你看';
  const site = siteBadge(a, Date.now());
  return (
    <li>
      <button
        type="button"
        onClick={() => onPick(a.id)}
        className="group flex h-full w-full flex-col overflow-hidden rounded-2xl border bg-white text-left transition hover:-translate-y-0.5"
        style={{ borderColor: C.line }}
      >
        <Cover src={p.cover} />
        <div className="flex flex-wrap items-center gap-2 border-b px-5 py-3 text-[13px]" style={{ borderColor: C.line }}>
          <span className={`rounded-md px-2 py-0.5 font-bold ${TONE[state]}`}>{said}</span>
          {a.notes.length > 0 && <span style={{ color: C.muted }}>{a.notes.length} 条意见</span>}
          {site && <span className={site.live ? 'font-semibold text-[#15803d]' : ''} style={site.live ? undefined : { color: C.muted }}>{site.text}</span>}
        </div>
        <div lang="en" className="flex flex-1 flex-col p-7">
          <h2 className="text-xl font-semibold" style={{ color: C.ink }}>{p.title}</h2>
          <p className="mt-3 flex-1" style={{ color: C.muted }}>{p.description}</p>
          <span className="mt-5 font-semibold underline-offset-4 group-hover:underline" style={{ color: C.ink }}>Read article →</span>
        </div>
      </button>
    </li>
  );
}

export default function ArticleIndex({ list, filter, onFilter, category, onCategory, onPick }: {
  list: ReviewItem[];
  filter: Filter; onFilter: (f: Filter) => void;
  category: string; onCategory: (c: string) => void;
  onPick: (id: string) => void;
}) {
  const [openArchive, setOpenArchive] = useState(false);
  const cats = categoriesOf(list);
  const inCat = list.filter((i) => !category || i.category === category);
  const counts = filterCounts(inCat);
  const live = inCat.filter((i) => !i.archived && matchesFilter(i, filter));
  const archived = inCat.filter((i) => i.archived);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <div role="group" aria-label="按审核情况筛" className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              disabled={counts[f] === 0 && filter !== f}
              onClick={() => onFilter(f)}
              className={`h-10 rounded-lg border-[1.5px] px-3 text-[14px] disabled:opacity-40 ${filter === f ? 'border-[var(--accent)] bg-[var(--accent-tint)] font-bold text-[var(--accent)]' : 'border-[var(--line)] bg-white'}`}
            >
              {FILTER_NAME[f]} {counts[f]}
            </button>
          ))}
        </div>
        {cats.length >= 2 && (
          <select
            aria-label="分类"
            value={category}
            onChange={(e) => onCategory(e.target.value)}
            className="h-10 rounded-lg border-[1.5px] border-[#8A9690] bg-white px-3 text-[14px]"
          >
            <option value="">全部分类</option>
            {cats.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        )}
      </div>

      <div className="overflow-hidden rounded-2xl border bg-white" style={{ borderColor: C.line }}>
        <section lang="en" className="px-6 pb-12 pt-10 text-white md:px-10" style={{ background: C.charcoal }}>
          <p className="flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.12em] sm:text-sm" style={{ color: C.brand }}>
            <span aria-hidden="true" className="h-0.5 w-8" style={{ background: C.brand }} />
            Blog
          </p>
          <h1 className="mt-5 max-w-3xl text-[32px] font-semibold leading-[1.1] tracking-[-0.02em] md:text-[44px]">Guides to help you borrow with confidence</h1>
          <p className="mt-5 max-w-2xl text-lg leading-relaxed text-white/80">Plain-English explanations of asset, vehicle and business finance.</p>
        </section>
        <div className="p-5 md:p-8">
          {live.length === 0 ? (
            <p className="py-8 text-center text-[15px]" style={{ color: C.muted }}>
              {filter === 'waiting' ? '没有等你看的文章了。' : `这里没有「${FILTER_NAME[filter]}」的文章。`}
            </p>
          ) : (
            <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {live.map((a) => <ArticleCard key={a.id} a={a} onPick={onPick} />)}
            </ul>
          )}
          {archived.length > 0 && (
            <div className="mt-8 flex flex-col gap-5">
              <button
                type="button"
                aria-expanded={openArchive}
                onClick={() => setOpenArchive((o) => !o)}
                className="h-11 self-start rounded-xl border-[1.5px] border-dashed border-[var(--line)] px-4 text-[14px] text-[var(--muted)]"
              >
                {openArchive ? '收起' : '看看'}已归档的 {archived.length} 篇
              </button>
              {openArchive && (
                <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {archived.map((a) => <ArticleCard key={a.id} a={a} onPick={onPick} />)}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
