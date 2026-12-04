'use client';

import { useState } from 'react';
import { DECISIONS, DECISION_NAME, KIND_NAME, type Decision, type ItemKind, type ReviewItem } from '@/lib/studio/review-items';
import { errorText, send, studioFetch } from '../api';
import { showToast } from '../ui';
import ArticleBody from './ArticleBody';

/**
 * 审稿页的「话题」和「文章」两栏：一条一张卡，客户选 同意 / 不同意 / 以后再说，下面可以留很多条意见。
 * 话题由管理员在这里加（一行一个）；文章由制作台推过来。表态可以改，再点一次同一个按钮是撤回。
 */
type Reply = { items: ReviewItem[]; isAdmin: boolean };

const TONE: Record<Decision, string> = {
  agree: 'border-[var(--accent)] bg-[var(--accent)] text-white',
  disagree: 'border-[var(--record)] bg-[var(--record)] text-white',
  later: 'border-[var(--viewing)] bg-[var(--viewing)] text-white',
};
const when = (iso: string) =>
  new Date(iso).toLocaleString('zh-CN', { timeZone: 'Australia/Melbourne', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });

function Card({ item, isAdmin, act, reader }: { item: ReviewItem; isAdmin: boolean; act: (body: object, done?: string) => Promise<boolean>; reader?: boolean }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const [draft, setDraft] = useState<string | null>(null); // 近期方向：正在整篇改的文字，null = 没在改
  const run = async (body: object, done?: string) => {
    setBusy(true);
    const ok = await act(body, done);
    setBusy(false);
    return ok;
  };

  return (
    <article className={`flex flex-col gap-3 rounded-2xl bg-[var(--bg-raised)] ${reader ? 'p-6 md:p-8' : 'p-5'}`}>
      <div className="flex items-start justify-between gap-3">
        <h2 lang={item.kind === 'direction' ? undefined : 'en'} className={reader ? 'text-[26px] font-bold leading-[1.3] md:text-[30px]' : 'text-[19px] font-bold leading-[1.35]'}>{item.title}</h2>
        {isAdmin && (
          <button type="button" disabled={busy} onClick={() => (sure ? run({ action: 'remove', id: item.id }, '删掉了') : setSure(true))} className="shrink-0 text-[13px] text-[var(--muted)] hover:text-[var(--record)]">
            {sure ? '再点一次确认删除' : '删除'}
          </button>
        )}
      </div>
      {item.kind === 'direction' && draft === null && (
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
      ) : reader ? (
        <ArticleBody body={item.body} zh={item.bodyZh} sources={item.sources} />
      ) : (
        item.body && <p className="whitespace-pre-wrap text-[15px] leading-[1.7] text-[var(--muted)]">{item.body}</p>
      )}

      <div className={`flex flex-wrap items-center gap-2 border-t border-[var(--row-line)] ${reader ? 'mt-4 pt-5' : 'pt-3'}`}>
        {DECISIONS.map((d) => (
          <button
            key={d}
            type="button"
            disabled={busy}
            aria-pressed={item.decision === d}
            onClick={() => run({ action: 'decide', id: item.id, decision: item.decision === d ? null : d }, item.decision === d ? '撤回了' : `选了「${DECISION_NAME[d]}」，Shawn 会看到`)}
            className={`h-12 rounded-xl border-2 px-5 text-[16px] font-bold disabled:opacity-50 ${item.decision === d ? TONE[d] : 'border-[var(--line)] bg-white text-[var(--ink)]'}`}
          >
            {DECISION_NAME[d]}
          </button>
        ))}
        <span className="text-[13px] text-[var(--muted)]">
          {item.decision && item.decidedAt ? `${item.decidedBy ?? ''} ${when(item.decidedAt)} 选的，再点一次是撤回` : '还没选'}
        </span>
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
      <div className="flex flex-wrap items-end gap-2">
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
      </div>
    </article>
  );
}

export default function ReviewItems({ kind, items, isAdmin, company, onItems }: { kind: ItemKind; items: ReviewItem[]; isAdmin: boolean; company: string; onItems: (items: ReviewItem[]) => void }) {
  const [draft, setDraft] = useState('');
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const act = async (body: object, done?: string): Promise<boolean> => {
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
  const current = list.find((i) => i.id === picked) ?? list.find((i) => i.decision === null) ?? list[0] ?? null;

  return (
    <div className={`mx-auto flex w-full flex-col gap-4 ${kind !== 'topic' ? 'max-w-6xl' : 'max-w-3xl'}`}>
      <p className="text-[15px] leading-[1.7] text-[var(--muted)]">
        {kind === 'topic'
          ? '接下来打算做的话题。每个选一下：同意就排进去做，不同意就不做，拿不准选「以后再说」。有想法写在下面，可以写很多条。'
          : kind === 'direction'
            ? '这一段时间我们打算做什么、不做什么。方向定了才去找话题、写文章，所以请先看这里。看完在末尾选一下，要调整的地方和里面问题的回答写在下面，可以写很多条。'
            : kind === 'carousel'
              ? '发在 Instagram、LinkedIn 这些平台上的图文：一组图片加一段配文。看完选一下，哪一张要改、配文哪里不对写在下面，可以写很多条。'
            : '每集配套的文章，英文下面是中文意思。看完在文章末尾选一下，哪里要改写在下面，可以写很多条。'}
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
      {kind === 'topic' && list.map((item) => <Card key={item.id} item={item} isAdmin={isAdmin} act={act} />)}
      {kind !== 'topic' && current && (
        <div className="flex flex-wrap items-start gap-6">
          <nav aria-label={kind === 'direction' ? '各个时间段的方向' : kind === 'carousel' ? '要看的几组图文' : '要看的几篇文章'} className="flex w-full flex-col gap-3 md:sticky md:top-4 md:w-auto md:max-w-[300px] md:flex-[1_1_240px]">
            {list.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => { setPicked(a.id); window.scrollTo({ top: 0 }); }}
                aria-current={a.id === current.id ? 'true' : undefined}
                className={`flex flex-col gap-1 rounded-2xl border-2 bg-[var(--bg-raised)] px-4 py-3.5 text-left ${a.id === current.id ? 'border-[var(--accent)]' : 'border-transparent'}`}
              >
                <strong lang={kind === 'direction' ? undefined : 'en'} className="text-[15px] leading-[1.35]">{a.title}</strong>
                <span className={`text-[13px] font-semibold ${a.decision === 'agree' ? 'text-[var(--accent-dim)]' : a.decision === 'disagree' ? 'text-[var(--record)]' : 'text-[var(--viewing)]'}`}>
                  {a.decision ? DECISION_NAME[a.decision] : '等你看'}{a.notes.length > 0 ? ` · ${a.notes.length} 条意见` : ''}
                </span>
              </button>
            ))}
          </nav>
          <div className="min-w-0 flex-[999_1_560px]">
            <Card key={current.id} item={current} isAdmin={isAdmin} act={act} reader />
          </div>
        </div>
      )}
    </div>
  );
}
