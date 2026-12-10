'use client';

import { useState } from 'react';
import {
  DECISIONS, DECISION_NAME, FILTERS, FILTER_NAME, KIND_NAME, SORTS, SORT_NAME, categoriesOf, defaultFilter, filterCounts, matchesFilter, openCount, sortTopics,
  type Decision, type Filter, type ItemKind, type ReviewItem, type Sort,
} from '@/lib/studio/review-items';
import { errorText, send, studioFetch } from '../api';
import { showToast } from '../ui';
import ArticleBody from './ArticleBody';
import ItemNav from './ItemNav';
import { siteNote } from '@/lib/studio/web-articles';
import Covers from './Covers';
import SitePreview from './SitePreview';
import ArticleIndex from './ArticleIndex';
import ClaimsBox from './ClaimsBox';

/**
 * 审稿页的「话题」和「文章」两栏：一条一张卡，客户选 同意 / 不同意 / 以后再说，下面可以留很多条意见。
 * 话题由管理员在这里加（一行一个）；文章由制作台推过来。表态可以改，再点一次同一个按钮是撤回。
 * 归档的（item.archived 有值）客户只能看：不显示表态按钮、留意见和修改全文；管理员可以「拿回来」。
 */
type Reply = { items: ReviewItem[]; isAdmin: boolean };

const TONE: Record<Decision, string> = {
  agree: 'border-[var(--accent)] bg-[var(--accent)] text-white',
  disagree: 'border-[var(--record)] bg-[var(--record)] text-white',
  later: 'border-[var(--viewing)] bg-[var(--viewing)] text-white',
};
const when = (iso: string) =>
  new Date(iso).toLocaleString('zh-CN', { timeZone: 'Australia/Melbourne', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });

/** 五颗星：点第几颗就是几星，再点同一颗是清掉 */
function Stars({ value, disabled, label, onPick }: { value: number | null; disabled: boolean; label: string; onPick: (n: number) => void }) {
  return (
    <span role="group" aria-label={`「${label}」有多感兴趣`} className="flex items-center">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" disabled={disabled} aria-pressed={(value ?? 0) >= n} aria-label={`${n} 星`}
          title={value === n ? '再点一次清掉' : `${n} 星`}
          onClick={() => onPick(value === n ? 0 : n)}
          className={`grid h-9 w-9 place-items-center text-[22px] leading-none disabled:opacity-60 ${(value ?? 0) >= n ? 'text-[#e0a100]' : 'text-[#c9d0cc] hover:text-[#e0a100]'}`}>
          ★
        </button>
      ))}
      <span className="ml-1 text-[13px] text-[var(--muted)]">{value ? `${value} 星` : '没打星'}</span>
    </span>
  );
}

function Card({ item, isAdmin, act, reader }: { item: ReviewItem; isAdmin: boolean; act: (body: object, done?: string) => Promise<boolean>; reader?: boolean }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const [draft, setDraft] = useState<string | null>(null); // 近期方向：正在整篇改的文字，null = 没在改
  const readOnly = !isAdmin && item.archived !== null;
  const [view, setView] = useState<'site' | 'zh'>('site'); // 文章：网站上的样子 / 中英对照
  const asSite = item.kind === 'article' && reader && view === 'site';
  const run = async (body: object, done?: string) => {
    setBusy(true);
    const ok = await act(body, done);
    setBusy(false);
    return ok;
  };

  return (
    <article className={`flex flex-col gap-3 rounded-2xl bg-[var(--bg-raised)] ${reader ? 'p-6 md:p-8' : 'p-5'}`}>
      <div className="flex items-start justify-between gap-3">
        <h2 lang={item.kind === 'direction' || item.kind === 'topic' ? undefined : 'en'} className={asSite ? 'sr-only' : reader ? 'text-[26px] font-bold leading-[1.3] md:text-[30px]' : 'text-[19px] font-bold leading-[1.35]'}>
          {item.kind === 'topic' && <span className="mr-2 text-[var(--muted)]">{item.no}.</span>}{item.title}
        </h2>
        {isAdmin && (
          <button type="button" disabled={busy} onClick={() => (sure ? run({ action: 'remove', id: item.id }, '删掉了') : setSure(true))} className="shrink-0 text-[13px] text-[var(--muted)] hover:text-[var(--record)]">
            {sure ? '再点一次确认删除' : '删除'}
          </button>
        )}
      </div>
      {item.archived && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-[var(--bg)] px-4 py-2.5 text-[14px] text-[var(--muted)]">
          <span>已归档 · {item.archived}{readOnly ? '。只能看，有想法请联系 Shawn。' : ''}</span>
          {isAdmin && item.kind !== 'direction' && (
            <button type="button" disabled={busy} onClick={() => run({ action: 'restore', id: item.id }, '拿回来了')} className="font-bold text-[var(--accent)]">
              拿回来
            </button>
          )}
        </div>
      )}
      {item.kind === 'topic' && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Stars value={item.stars} disabled={busy || readOnly} label={item.title} onPick={(n) => run({ action: 'stars', id: item.id, stars: n }, n ? `打了 ${n} 颗星` : '星清掉了')} />
          {item.category && <span className="rounded-lg bg-[var(--bg)] px-2.5 py-1 text-[13px] text-[var(--muted)]">{item.category}</span>}
          {item.decision && <span className={`rounded-lg px-2.5 py-1 text-[13px] font-bold ${TONE[item.decision]}`}>{DECISION_NAME[item.decision]}</span>}
        </div>
      )}
      {item.kind === 'article' && siteNote(item, Date.now()) && (
        <p className="rounded-xl bg-[var(--accent-tint)] px-4 py-2.5 text-[14px] leading-[1.6] text-[var(--accent-dim)]">{siteNote(item, Date.now())}</p>
      )}
      {item.kind === 'article' && reader && (
        <div role="group" aria-label="文章怎么看" className="flex self-start rounded-xl bg-[var(--bg)] p-1 text-[14px]">
          {([['site', '网站上的样子'], ['zh', '中英对照和出处核对']] as const).map(([v, label]) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}
              className={`h-9 rounded-lg px-4 ${view === v ? 'bg-white font-bold text-[var(--accent)] shadow-sm' : 'text-[var(--muted)]'}`}>
              {label}
            </button>
          ))}
        </div>
      )}
      {item.kind === 'article' && reader && <ClaimsBox claims={item.claims} itemId={item.id} act={act} readOnly={readOnly} />}
      {item.covers && !asSite && <Covers title={item.title} covers={item.covers} />}
      {item.kind === 'direction' && draft === null && !readOnly && (
        <button type="button" onClick={() => setDraft(item.body)} className="h-11 self-start rounded-xl border-[1.5px] border-[var(--accent)] bg-white px-5 text-[15px] font-bold text-[var(--accent)]">
          修改全文
        </button>
      )}
      {draft !== null ? (
        <div className="flex flex-col gap-2">
          <p className="text-[14px] leading-[1.6] text-[var(--muted)]">直接在下面改，改完点保存，Shawn 会收到通知。「##」开头的一行是小标题，「- 」开头的是一条一条的列表，这些符号留着就行。</p>
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={22}
            aria-label={`修改「${item.title}」的全文`}
            className="w-full resize-y rounded-xl border-[1.5px] border-[#8A9690] bg-white px-3.5 py-3 text-[15px] leading-[1.7] outline-none focus:border-[var(--accent)]"
          />
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy || !draft.trim()} onClick={async () => { if (await run({ action: 'edit', id: item.id, body: draft }, '保存了，Shawn 会看到')) setDraft(null); }} className="h-11 rounded-xl bg-[var(--accent)] px-5 text-[15px] font-bold text-white disabled:opacity-40">
              {busy ? '保存中…' : '保存'}
            </button>
            <button type="button" disabled={busy} onClick={() => setDraft(null)} className="h-11 rounded-xl border-[1.5px] border-[var(--line)] bg-white px-5 text-[15px]">
              不改了
            </button>
          </div>
        </div>
      ) : item.kind === 'carousel' ? (
        <div className="flex flex-col gap-4">
          <p className="text-[14px] leading-[1.6] text-[var(--muted)]">一共 {item.images.length} 张，按发布时的顺序排。往右滑着看，点一张可以看大图。</p>
          <div className="flex snap-x gap-3 overflow-x-auto pb-2" aria-label={`「${item.title}」的 ${item.images.length} 张图`}>
            {item.images.map((src, i) => (
              <a key={src} href={src} target="_blank" rel="noreferrer" className="block w-[260px] shrink-0 snap-start overflow-hidden rounded-xl border border-[var(--line)] md:w-[320px]">
                {/* eslint-disable-next-line @next/next/no-img-element -- signed storage links, no image optimisation */}
                <img src={src} alt={`第 ${i + 1} 张`} loading="lazy" className="block w-full" />
              </a>
            ))}
          </div>
          <div className="flex flex-col gap-2">
            <h3 className="text-[15px] font-bold">配文（发布时写在图片下面的文字）</h3>
            <p lang="en" className="whitespace-pre-wrap rounded-xl bg-white px-4 py-3.5 text-[15px] leading-[1.7]">{item.body}</p>
          </div>
        </div>
      ) : asSite ? (
        <SitePreview title={item.title} body={item.body} sources={item.sources} webOn={item.webOn} covers={item.covers} claims={item.claims} />
      ) : reader ? (
        <ArticleBody body={item.body} zh={item.bodyZh} sources={item.sources} claims={item.claims} />
      ) : (
        item.body && <p className="whitespace-pre-wrap text-[15px] leading-[1.7] text-[var(--muted)]">{item.body}</p>
      )}

      {!readOnly && item.kind === 'article' && openCount(item) > 0 && (
        <a href="#claims" className={`rounded-xl bg-[#fff7f7] px-4 py-2.5 text-[14px] leading-[1.6] text-[#b91c1c] ${reader ? 'mt-4' : ''}`}>
          开头还有 {openCount(item)} 句标红的没确认。每句点了「对」、文章也选了「同意」，这篇才会上网站。点这里回到开头。
        </a>
      )}
      <div className={`flex flex-wrap items-center gap-2 border-t border-[var(--row-line)] ${reader ? 'mt-4 pt-5' : 'pt-3'}`}>
        {readOnly ? (
          <span className="text-[14px] text-[var(--muted)]">
            {item.decision ? `当时选的是「${DECISION_NAME[item.decision]}」${item.decidedAt ? `（${item.decidedBy ?? ''} ${when(item.decidedAt)}）` : ''}` : '当时没有选'}
          </span>
        ) : (<>
        {DECISIONS.map((d) => (
          <button
            key={d}
            type="button"
            disabled={busy}
            aria-pressed={item.decision === d}
            onClick={async () => {
              // 意见框里有没发出去的字：先把意见发了，再表态，免得字丢了
              const text = note.trim();
              if (text) { if (!(await run({ action: 'note', id: item.id, body: text }))) return; setNote(''); }
              await run({ action: 'decide', id: item.id, decision: item.decision === d ? null : d }, (text ? '意见发了，' : '') + (item.decision === d ? '撤回了' : `选了「${DECISION_NAME[d]}」，Shawn 会看到`));
            }}
            className={`h-12 rounded-xl border-2 px-5 text-[16px] font-bold disabled:opacity-50 ${item.decision === d ? TONE[d] : 'border-[var(--line)] bg-white text-[var(--ink)]'}`}
          >
            {DECISION_NAME[d]}
          </button>
        ))}
        <span className="text-[13px] text-[var(--muted)]">
          {item.decision && item.decidedAt ? `${item.decidedBy ?? ''} ${when(item.decidedAt)} 选的，再点一次是撤回` : '还没选'}
        </span>
        </>)}
      </div>

      {item.notes.length > 0 && (
        <ul className="grid gap-2">
          {item.notes.map((n) => (
            <li key={n.id} className={`rounded-xl px-3 py-2 text-[14px] leading-[1.6] ${n.mine ? 'bg-[var(--accent-tint)] text-[var(--accent-dim)]' : 'bg-[var(--bg)]'}`}>
              <span className="font-bold">{n.mine ? '你' : n.author}：</span>
              <span className="whitespace-pre-wrap">{n.body}</span>
              <span className="ml-2 text-[12px] text-[var(--muted)]">{when(n.createdAt)}</span>
            </li>
          ))}
        </ul>
      )}
      {!readOnly && <div className="flex flex-wrap items-end gap-2">
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={2}
          aria-label={`给「${item.title}」留意见`}
          placeholder={item.kind === 'topic' ? '想补充的：为什么不做、想换成什么角度、什么时候再说…' : item.kind === 'direction' ? '要调整的地方，或者上面问题的回答…' : item.kind === 'carousel' ? '哪一张要改、配文哪里不对、风格喜不喜欢…' : '哪一段不对、想加什么、想删什么…'}
          className="min-w-0 flex-[999_1_320px] resize-y rounded-xl border-[1.5px] border-[#8A9690] bg-white px-3.5 py-2.5 text-[15px] leading-[1.6] outline-none focus:border-[var(--accent)]"
        />
        <button
          type="button"
          disabled={busy || !note.trim()}
          onClick={async () => { if (await run({ action: 'note', id: item.id, body: note }, '意见已发给 Shawn')) setNote(''); }}
          className="h-11 rounded-xl border-[1.5px] border-[var(--accent)] bg-white px-5 text-[15px] font-bold text-[var(--accent)] disabled:opacity-40"
        >
          留意见
        </button>
      </div>}
    </article>
  );
}

/** 话题栏底部「已处理 N 个」：一行一个，标题 + 原因；写成文章的可以点过去看那一篇 */
function DoneTopics({ list, articles, isAdmin, act, onOpen }: {
  list: ReviewItem[]; articles: ReviewItem[]; isAdmin: boolean;
  act: (body: object, done?: string) => Promise<boolean>; onOpen?: (articleId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  if (list.length === 0) return null;
  return (
    <section className="flex flex-col gap-2">
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="h-11 self-start rounded-xl border-[1.5px] border-dashed border-[var(--line)] px-4 text-[14px] text-[var(--muted)]">
        {open ? '收起' : '看看'}已处理的 {list.length} 个话题
      </button>
      {open && (
        <ul className="grid gap-2">
          {list.map((t) => {
            const article = t.doneRef ? articles.find((a) => a.ref === t.doneRef) : undefined;
            return (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl bg-[var(--bg)] px-4 py-3">
                <span className="min-w-0 flex-[999_1_260px] text-[15px] text-[var(--muted)]">{t.title}</span>
                <span className="flex items-center gap-3 text-[13px] font-semibold">
                  {article && onOpen ? (
                    <button type="button" onClick={() => onOpen(article.id)} className="text-[var(--accent)] underline underline-offset-2">{t.archived}</button>
                  ) : (
                    <span className={t.archived === '不做' ? 'text-[var(--record)]' : 'text-[var(--accent-dim)]'}>{t.archived}</span>
                  )}
                  {isAdmin && <button type="button" onClick={() => act({ action: 'restore', id: t.id }, '拿回来了')} className="text-[var(--muted)] hover:text-[var(--accent)]">拿回来</button>}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export default function ReviewItems({ kind, items, isAdmin, company, onItems, pick = null, onOpenArticle }: {
  kind: ItemKind; items: ReviewItem[]; isAdmin: boolean; company: string; onItems: (items: ReviewItem[]) => void;
  /** 一进来就打开这一条（话题栏点「已写成第 N 集」跳过来时） */
  pick?: string | null;
  onOpenArticle?: (articleId: string) => void;
}) {
  const [draft, setDraft] = useState('');
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState<string | null>(pick);
  const [filter, setFilter] = useState<Filter | null>(pick ? 'all' : null);
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState<Sort>('no');
  const [minStars, setMinStars] = useState(0);
  // 这次动过的话题：表态、打星以后就算不合筛选了也先留在原处，换筛选时才收起
  const [kept, setKept] = useState<Set<string>>(new Set());
  const refilter = (fn: () => void) => { setKept(new Set()); fn(); };
  const act = async (body: object, done?: string): Promise<boolean> => {
    // 表态以后这一篇可能从当前筛选里移走：右边先停在这一篇，等客户自己点下一篇
    if (current) setPicked((p) => p ?? current.id);
    const bid = (body as { id?: unknown }).id;
    if (typeof bid === 'string') setKept((k) => (k.has(bid) ? k : new Set(k).add(bid)));
    try {
      const r = await studioFetch<Reply>('/api/studio/review-items', send('POST', body));
      onItems(r.items);
      if (done) showToast(done);
      return true;
    } catch (e) {
      showToast(errorText(e));
      return false;
    }
  };
  const list = items.filter((i) => i.kind === kind);
  const inCat = list.filter((i) => !category || i.category === category);
  const shownFilter = filter ?? defaultFilter(filterCounts(inCat));
  const visible = inCat.filter((i) => !i.archived && matchesFilter(i, shownFilter));
  // 文章先看标题页（和网站 Blog 页一样），点了哪篇才打开；别的类型照旧左边列表、右边一条
  const current = kind === 'article'
    ? list.find((i) => i.id === picked) ?? null
    : list.find((i) => i.id === picked) ?? visible[0] ?? list.find((i) => !i.archived) ?? list[0] ?? null;
  const openTopics = list.filter((i) => !i.archived);
  // 话题栏：按状态、系列、星级筛，再排序
  const topicCats = categoriesOf(openTopics);
  const topicCounts = filterCounts(inCat);
  const shownTopics = sortTopics(inCat.filter((i) => !i.archived && ((matchesFilter(i, shownFilter) && (i.stars ?? 0) >= minStars) || kept.has(i.id))), sort);
  const doneTopics = list.filter((i) => i.archived);

  return (
    <div className={`mx-auto flex w-full flex-col gap-4 ${kind !== 'topic' ? 'max-w-6xl' : 'max-w-3xl'}`}>
      <p className="text-[15px] leading-[1.7] text-[var(--muted)]">
        {kind === 'topic'
          ? '接下来打算做的话题。每个选一下：同意就排进去做，不同意就不做，拿不准选「以后再说」。有想法写在下面，可以写很多条。'
          : kind === 'direction'
            ? '这一段时间我们打算做什么、不做什么。方向定了才去找话题、写文章，所以请先看这里。看完在末尾选一下，要调整的地方和里面问题的回答写在下面，可以写很多条。'
            : kind === 'carousel'
              ? '发在 Instagram、LinkedIn 这些平台上的图文：一组图片加一段配文。看完选一下，哪一张要改、配文哪里不对写在下面，可以写很多条。'
            : current ? '这是文章在 bizzyfinance.com.au 上的样子。看完在最下面选一下，哪里要改写在下面，可以写很多条。想看中文对照和出处截图，点上面的「中英对照和出处核对」。'
            : '和 Bizzy 网站上的文章列表一样排，每张卡片上写着审核情况。点一篇打开看。'}
      </p>
      {isAdmin && kind === 'topic' && (
        <section className="flex flex-col gap-2 rounded-2xl border-[1.5px] border-dashed border-[var(--line)] p-4">
          <label htmlFor="new-topics" className="text-[15px] font-bold">给 {company} 加话题（只有你看得到这一块）</label>
          <textarea
            id="new-topics"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={4}
            placeholder={'一行一个。标题后面可以用 ｜ 加一句说明：\nCan I refinance a truck loan? ｜ 很多 owner-driver 问，搜索量也有'}
            className="w-full resize-y rounded-xl border-[1.5px] border-[#8A9690] bg-white px-3.5 py-2.5 text-[15px] leading-[1.6] outline-none focus:border-[var(--accent)]"
          />
          <button
            type="button"
            disabled={adding || !draft.trim()}
            onClick={async () => { setAdding(true); if (await act({ action: 'add', topics: draft }, '加好了')) setDraft(''); setAdding(false); }}
            className="h-11 self-start rounded-xl bg-[var(--accent)] px-5 text-[15px] font-bold text-white disabled:opacity-40"
          >
            {adding ? '添加中…' : '加进去'}
          </button>
        </section>
      )}
      {list.length === 0 && (
        <p className="rounded-2xl bg-[var(--bg-raised)] p-6 text-center text-[15px] text-[var(--muted)]">
          {isAdmin
            ? kind === 'topic' ? `${company} 还没有要看的话题，在上面加。` : kind === 'direction' ? `${company} 还没有近期方向。` : kind === 'carousel' ? `${company} 还没有送审的图文。在制作台运行 python push_review.py carousel <文件夹> 推过来。` : `${company} 还没有送审的文章。在制作台运行 python push_review.py 推过来。`
            : `现在没有要看的${KIND_NAME[kind]}。Shawn 送来以后会在这里出现。`}
        </p>
      )}
      {kind === 'topic' && list.length > 0 && openTopics.length === 0 && (
        <p className="rounded-2xl bg-[var(--bg-raised)] p-6 text-center text-[15px] text-[var(--muted)]">话题都处理完了。新的话题加进来会出现在这里。</p>
      )}
      {kind === 'topic' && openTopics.length > 0 && (
        <section aria-label="筛选和排序" className="sticky top-0 z-10 flex flex-col gap-2.5 rounded-2xl bg-[var(--bg-raised)] p-4 shadow-sm">
          <div role="group" aria-label="按状态筛" className="flex flex-wrap gap-1.5">
            {FILTERS.map((f) => (
              <button key={f} type="button" aria-pressed={shownFilter === f} disabled={topicCounts[f] === 0 && shownFilter !== f} onClick={() => refilter(() => setFilter(f))}
                className={`h-9 rounded-lg border-[1.5px] px-2.5 text-[13px] disabled:opacity-40 ${shownFilter === f ? 'border-[var(--accent)] bg-[var(--accent-tint)] font-bold text-[var(--accent)]' : 'border-[var(--line)] bg-white'}`}>
                {FILTER_NAME[f]} {topicCounts[f]}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-end gap-2">
            {topicCats.length >= 2 && (
              <label className="flex flex-col gap-1 text-[13px] text-[var(--muted)]">
                系列
                <select value={category} onChange={(e) => { const v = e.target.value; refilter(() => setCategory(v)); }} className="h-10 rounded-xl border-[1.5px] border-[#8A9690] bg-white px-3 text-[15px] text-[var(--ink)]">
                  <option value="">全部系列</option>
                  {topicCats.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
            )}
            <label className="flex flex-col gap-1 text-[13px] text-[var(--muted)]">
              星级
              <select value={minStars} onChange={(e) => { const v = Number(e.target.value); refilter(() => setMinStars(v)); }} className="h-10 rounded-xl border-[1.5px] border-[#8A9690] bg-white px-3 text-[15px] text-[var(--ink)]">
                <option value={0}>不限</option>
                {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n === 5 ? '5 星' : `${n} 星以上`}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[13px] text-[var(--muted)]">
              排序
              <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="h-10 rounded-xl border-[1.5px] border-[#8A9690] bg-white px-3 text-[15px] text-[var(--ink)]">
                {SORTS.map((x) => <option key={x} value={x}>{SORT_NAME[x]}</option>)}
              </select>
            </label>
            <span className="ml-auto self-center text-[13px] text-[var(--muted)]">显示 {shownTopics.length} / {openTopics.length} 个</span>
          </div>
        </section>
      )}
      {kind === 'topic' && openTopics.length > 0 && shownTopics.length === 0 && (
        <p className="rounded-2xl bg-[var(--bg-raised)] p-6 text-center text-[15px] text-[var(--muted)]">这个筛选下没有话题，换个条件看看。</p>
      )}
      {kind === 'topic' && shownTopics.map((item) => <Card key={item.id} item={item} isAdmin={isAdmin} act={act} />)}
      {kind === 'topic' && <DoneTopics list={doneTopics} articles={items.filter((i) => i.kind === 'article')} isAdmin={isAdmin} act={act} onOpen={onOpenArticle} />}
      {kind === 'article' && list.length > 0 && !current && (
        <ArticleIndex
          list={list}
          filter={shownFilter}
          onFilter={setFilter}
          category={category}
          onCategory={setCategory}
          onPick={(id) => { setPicked(id); window.scrollTo({ top: 0 }); }}
        />
      )}
      {kind === 'article' && current && (
        <div className="flex flex-col gap-4">
          <button type="button" onClick={() => { setPicked(null); window.scrollTo({ top: 0 }); }} className="h-11 self-start rounded-xl border-[1.5px] border-[var(--line)] bg-white px-4 text-[15px] font-semibold">
            ← 全部文章
          </button>
          <Card key={current.id} item={current} isAdmin={isAdmin} act={act} reader />
        </div>
      )}
      {kind !== 'topic' && kind !== 'article' && current && (
        <div className="flex flex-wrap items-start gap-6">
          <ItemNav
            kind={kind}
            list={list}
            currentId={current.id}
            onPick={(id) => { setPicked(id); window.scrollTo({ top: 0 }); }}
            filter={shownFilter}
            onFilter={(f) => { setFilter(f); setPicked(null); }}
            category={category}
            onCategory={(c) => { setCategory(c); setPicked(null); }}
          />
          <div className="min-w-0 flex-[999_1_560px]">
            <Card key={current.id} item={current} isAdmin={isAdmin} act={act} reader />
          </div>
        </div>
      )}
    </div>
  );
}
