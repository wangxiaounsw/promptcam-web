'use client';

import { useState } from 'react';
import {
  DECISION_NAME, FILTERS, FILTER_NAME, categoriesOf, filterCounts, matchesFilter,
  type Filter, type ItemKind, type ReviewItem,
} from '@/lib/studio/review-items';

/**
 * 文章、图文、近期方向的左边列表：顶上状态筛选（等你看 / 同意 / …）和分类下拉，下面一篇一张卡；
 * 手机上卡片换成一个下拉框。归档的收在最底下「已归档 N 篇」，点开才列出来。
 */
const UNIT: Record<ItemKind, string> = { article: '篇', carousel: '组', direction: '条', topic: '个' };

const stateText = (a: ReviewItem) =>
  a.archived ? `已归档 · ${a.archived}` : `${a.decision ? DECISION_NAME[a.decision] : '等你看'}${a.notes.length > 0 ? ` · ${a.notes.length} 条意见` : ''}`;

const stateTone = (a: ReviewItem) =>
  a.archived ? 'text-[var(--muted)]'
    : a.decision === 'agree' ? 'text-[var(--accent-dim)]' : a.decision === 'disagree' ? 'text-[var(--record)]' : 'text-[var(--viewing)]';

export default function ItemNav({ kind, list, currentId, onPick, filter, onFilter, category, onCategory }: {
  kind: ItemKind; list: ReviewItem[]; currentId: string;
  onPick: (id: string) => void;
  filter: Filter; onFilter: (f: Filter) => void;
  category: string; onCategory: (c: string) => void;
}) {
  const [openArchive, setOpenArchive] = useState(false);
  const cats = categoriesOf(list);
  const inCat = list.filter((i) => !category || i.category === category);
  const counts = filterCounts(inCat);
  const live = inCat.filter((i) => !i.archived && matchesFilter(i, filter));
  const archived = inCat.filter((i) => i.archived);
  const unit = UNIT[kind];

  const card = (a: ReviewItem) => (
    <button
      key={a.id}
      type="button"
      onClick={() => onPick(a.id)}
      aria-current={a.id === currentId ? 'true' : undefined}
      className={`flex flex-col gap-1 rounded-2xl border-2 px-4 py-3.5 text-left ${a.id === currentId ? 'border-[var(--accent)]' : 'border-transparent'} ${a.archived ? 'bg-[var(--bg)]' : 'bg-[var(--bg-raised)]'}`}
    >
      {a.category && <span className="text-[12px] text-[var(--muted)]">{a.category}</span>}
      <strong lang={kind === 'direction' ? undefined : 'en'} className={`text-[15px] leading-[1.35] ${a.archived ? 'text-[var(--muted)]' : ''}`}>{a.title}</strong>
      <span className={`text-[13px] font-semibold ${stateTone(a)}`}>{stateText(a)}</span>
    </button>
  );

  return (
    <nav
      aria-label={kind === 'direction' ? '各个时间段的方向' : kind === 'carousel' ? '要看的几组图文' : '要看的几篇文章'}
      className="flex w-full flex-col gap-3 md:sticky md:top-4 md:max-h-[calc(100vh-2rem)] md:w-auto md:max-w-[300px] md:flex-[1_1_240px] md:overflow-y-auto"
    >
      <div role="group" aria-label="按状态筛" className="flex flex-wrap gap-1.5">
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            disabled={counts[f] === 0 && filter !== f}
            onClick={() => onFilter(f)}
            className={`h-9 rounded-lg border-[1.5px] px-2.5 text-[13px] disabled:opacity-40 ${filter === f ? 'border-[var(--accent)] bg-[var(--accent-tint)] font-bold text-[var(--accent)]' : 'border-[var(--line)] bg-white'}`}
          >
            {FILTER_NAME[f]} {counts[f]}
          </button>
        ))}
      </div>

      {cats.length >= 2 && (
        <label className="flex flex-col gap-1 text-[13px] text-[var(--muted)]">
          分类
          <select
            value={category}
            onChange={(e) => onCategory(e.target.value)}
            className="h-11 rounded-xl border-[1.5px] border-[#8A9690] bg-white px-3 text-[15px] text-[var(--ink)]"
          >
            <option value="">全部分类</option>
            {cats.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
      )}

      {/* 手机：一个下拉框，选一篇看一篇 */}
      <label className="flex flex-col gap-1 text-[13px] text-[var(--muted)] md:hidden">
        选一{unit}看
        <select
          value={currentId}
          onChange={(e) => onPick(e.target.value)}
          className="h-12 rounded-xl border-[1.5px] border-[#8A9690] bg-white px-3 text-[15px] text-[var(--ink)]"
        >
          {!live.some((a) => a.id === currentId) && !archived.some((a) => a.id === currentId) && <option value={currentId}>（正在看的这{unit}）</option>}
          {live.map((a) => <option key={a.id} value={a.id}>{a.title} · {stateText(a)}</option>)}
          {archived.length > 0 && (
            <optgroup label={`已归档 ${archived.length} ${unit}`}>
              {archived.map((a) => <option key={a.id} value={a.id}>{a.title} · {a.archived}</option>)}
            </optgroup>
          )}
        </select>
      </label>

      {/* 桌面：一张张卡 */}
      <div className="hidden flex-col gap-3 md:flex">
        {live.length === 0 && (
          <p className="rounded-2xl bg-[var(--bg-raised)] px-4 py-3.5 text-[14px] text-[var(--muted)]">
            {filter === 'waiting' ? `没有等你看的了` : `这里没有${FILTER_NAME[filter]}的`}
          </p>
        )}
        {live.map(card)}
        {archived.length > 0 && (
          <>
            <button
              type="button"
              aria-expanded={openArchive}
              onClick={() => setOpenArchive((o) => !o)}
              className="h-11 rounded-xl border-[1.5px] border-dashed border-[var(--line)] px-4 text-left text-[14px] text-[var(--muted)]"
            >
              {openArchive ? '收起' : '看看'}已归档的 {archived.length} {unit}
            </button>
            {openArchive && archived.map(card)}
          </>
        )}
      </div>
    </nav>
  );
}
