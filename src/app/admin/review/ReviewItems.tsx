'use client';

import { useState, type ReactNode } from 'react';
import { DECISIONS, DECISION_NAME, KIND_NAME, type Decision, type ItemKind, type ReviewItem } from '@/lib/studio/review-items';
import { errorText, send, studioFetch } from '../api';
import { showToast } from '../ui';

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

/** **粗体** 和其余文字 */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? <strong key={i}>{part.slice(2, -2)}</strong> : <span key={i}>{part}</span>);
}

/** 文章正文：只认标题、列表、粗体和段落，够看就行 */
function Body({ text }: { text: string }) {
  return (
    <div lang="en" className="flex flex-col gap-2.5 text-[16px] leading-[1.7]">
      {text.split(/\n{2,}/).map((block, i) => {
        const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
        if (!lines.length) return null;
        const head = /^(#{1,4})\s+(.*)$/.exec(lines[0]);
        if (head && lines.length === 1) return <h3 key={i} className="mt-2 text-[18px] font-bold leading-[1.4]">{inline(head[2])}</h3>;
        if (lines.every((l) => /^[-*]\s+/.test(l))) {
          return <ul key={i} className="flex list-disc flex-col gap-1.5 pl-5">{lines.map((l, k) => <li key={k}>{inline(l.replace(/^[-*]\s+/, ''))}</li>)}</ul>;
        }
        return <p key={i}>{inline(lines.join(' '))}</p>;
      })}
    </div>
  );
}

function Card({ item, isAdmin, act }: { item: ReviewItem; isAdmin: boolean; act: (body: object, done?: string) => Promise<boolean> }) {
  const [open, setOpen] = useState(item.kind === 'topic');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const run = async (body: object, done?: string) => {
    setBusy(true);
    const ok = await act(body, done);
    setBusy(false);
    return ok;
  };
  const long = item.body.length > 400;

  return (
    <article className="flex flex-col gap-3 rounded-2xl bg-[var(--bg-raised)] p-5">
      <div className="flex items-start justify-between gap-3">
        <h2 lang="en" className="text-[19px] font-bold leading-[1.35]">{item.title}</h2>
        {isAdmin && (
          <button type="button" disabled={busy} onClick={() => (sure ? run({ action: 'remove', id: item.id }, '删掉了') : setSure(true))} className="shrink-0 text-[13px] text-[var(--muted)] hover:text-[var(--record)]">
            {sure ? '再点一次确认删除' : '删除'}
          </button>
        )}
      </div>
      {item.body && (
        open ? (
          <>
            {item.kind === 'article' ? <Body text={item.body} /> : <p className="whitespace-pre-wrap text-[15px] leading-[1.7] text-[var(--muted)]">{item.body}</p>}
            {item.kind === 'article' && long && <button type="button" onClick={() => setOpen(false)} className="h-10 self-start text-[14px] font-medium text-[var(--accent)]">收起全文</button>}
          </>
        ) : (
          <>
            <p lang="en" className="line-clamp-3 text-[15px] leading-[1.7] text-[var(--muted)]">{item.body.replace(/[#*]/g, '').slice(0, 320)}</p>
            <button type="button" onClick={() => setOpen(true)} className="h-11 self-start rounded-xl border-[1.5px] border-[var(--line)] bg-white px-4 text-[15px] font-semibold text-[var(--accent)]">看全文</button>
          </>
        )
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-[var(--row-line)] pt-3">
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
          placeholder={item.kind === 'topic' ? '想补充的：为什么不做、想换成什么角度、什么时候再说…' : '哪一段不对、想加什么、想删什么…'}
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

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <p className="text-[15px] leading-[1.7] text-[var(--muted)]">
        {kind === 'topic'
          ? '接下来打算做的话题。每个选一下：同意就排进去做，不同意就不做，拿不准选「以后再说」。有想法写在下面，可以写很多条。'
          : '每集配套的文章。看完选一下，哪里要改写在下面，可以写很多条。'}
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
            ? kind === 'topic' ? `${company} 还没有要看的话题，在上面加。` : `${company} 还没有送审的文章。在制作台运行 python push_review.py 推过来。`
            : `现在没有要看的${KIND_NAME[kind]}。Shawn 送来以后会在这里出现。`}
        </p>
      )}
      {list.map((item) => <Card key={item.id} item={item} isAdmin={isAdmin} act={act} />)}
    </div>
  );
}
