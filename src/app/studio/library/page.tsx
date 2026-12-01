'use client';

import { useEffect, useMemo, useState } from 'react';
import { showToast } from '../ui';

/**
 * 风格库（草稿，试做）：封面模板、实拍封面、转场、口播效果，每个一个编号。
 * 做片子时打开它，看中哪个直接把编号告诉 Claude。
 * 数据来自 xhs-video 的 tmp/library-draft/export.mjs → public/library-draft/manifest.json。
 */

type Item = {
  code: string;
  group: string;
  kind: 'cover' | 'video';
  name: string;
  purpose: string;
  file: string;
  poster?: string;
};

const BASE = '/library-draft/';
const GROUPS = ['全部', '模板封面', '实拍封面', '转场', '口播效果'] as const;
type Group = (typeof GROUPS)[number];

function copy(code: string) {
  navigator.clipboard?.writeText(code).then(
    () => showToast(`已复制 ${code}`),
    () => showToast(code),
  );
}

function Card({ item }: { item: Item }) {
  const ratio = item.kind === 'cover' ? 'aspect-[3/4]' : 'aspect-[9/16]';
  return (
    <figure className="flex flex-col overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--bg)]">
      <button type="button" onClick={() => copy(item.code)} className={`relative ${ratio} w-full bg-black/5`} title="点一下复制编号">
        {item.kind === 'cover' ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={BASE + item.file} alt={item.name} loading="lazy" className="h-full w-full object-cover" />
        ) : (
          <video
            src={BASE + item.file}
            poster={item.poster ? BASE + item.poster : undefined}
            autoPlay
            muted
            loop
            playsInline
            preload="metadata"
            className="h-full w-full object-cover"
          />
        )}
        <span className="absolute left-2 top-2 rounded-lg bg-[#FEC03A] px-2 py-0.5 text-[15px] font-bold text-[#2C3E50] shadow">
          {item.code}
        </span>
      </button>
      <figcaption className="flex flex-col gap-1 p-3">
        <span className="text-[14px] font-semibold">{item.name}</span>
        <span className="line-clamp-3 text-[12px] leading-snug text-[var(--muted)]">{item.purpose}</span>
      </figcaption>
    </figure>
  );
}

export default function LibraryPage() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [group, setGroup] = useState<Group>('全部');

  useEffect(() => {
    fetch(BASE + 'manifest.json')
      .then((r) => {
        if (!r.ok) throw new Error(`manifest ${r.status}`);
        return r.json() as Promise<{ items: Item[] }>;
      })
      .then((m) => setItems(m.items))
      .catch((e) => showToast(`风格库读不到：${e instanceof Error ? e.message : e}`));
  }, []);

  const sections = useMemo(() => {
    if (!items) return [];
    const wanted = group === '全部' ? GROUPS.slice(1) : [group];
    return wanted.map((g) => ({ g, list: items.filter((i) => i.group === g) })).filter((s) => s.list.length);
  }, [items, group]);

  if (!items) return <div className="mt-4 h-64 animate-pulse rounded-2xl bg-[var(--row-line)]" />;

  return (
    <div className="pb-10">
      <div className="sticky top-0 z-10 -mx-1 flex flex-wrap items-center gap-2 bg-[var(--bg)] px-1 py-3">
        <h1 className="mr-2 text-[18px] font-bold">风格库 <span className="text-[12px] font-normal text-[var(--muted)]">草稿 · 点图复制编号</span></h1>
        {GROUPS.map((g) => (
          <button
            key={g}
            type="button"
            onClick={() => setGroup(g)}
            className={`h-8 rounded-full px-3 text-[13px] ${g === group ? 'bg-[#2C3E50] text-white' : 'border border-[var(--line)]'}`}
          >
            {g}
            {g !== '全部' && <span className="ml-1 opacity-60">{items.filter((i) => i.group === g).length}</span>}
          </button>
        ))}
      </div>
      {sections.map(({ g, list }) => (
        <section key={g} className="mt-4">
          <h2 className="mb-3 text-[15px] font-semibold">{g}</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {list.map((it) => <Card key={it.code} item={it} />)}
          </div>
        </section>
      ))}
    </div>
  );
}
