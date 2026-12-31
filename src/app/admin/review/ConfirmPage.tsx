'use client';

import { useEffect, useState } from 'react';
import type { PostNote } from '@/lib/studio/posts-db';
import type { ReviewLine, ReviewScript } from '@/lib/studio/review';
import { waitingCount, type ReviewItem } from '@/lib/studio/review-items';
import { errorText, send, studioFetch } from '../api';
import { leaveOk, useUnsaved } from '../leave';
import { LoadFailed, showToast } from '../ui';
import ReviewAudio from './ReviewAudio';
import ReviewItems from './ReviewItems';

type Data = { company: string; me: { name: string; isAdmin: boolean }; scripts: ReviewScript[]; recorded?: ReviewScript[] };

const STATE_TEXT = { pending: '待你确认', approved: '已确认', changed: '确认后改过' } as const;
const STATE_TONE = {
  pending: 'text-[var(--viewing)]', approved: 'text-[var(--accent-dim)]', changed: 'text-[var(--viewing)]',
} as const;

/** 'YYYY-MM-DD' → 「12 月 5 日」；日期按字面读，不过时区 */
function dayText(day: string | null): string {
  const m = day ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(day) : null;
  return m ? `${Number(m[2])} 月 ${Number(m[3])} 日` : '';
}

/** 一句：英文、下面中文、改过的话带上原来的写法。只读 —— 要改点上面的「修改全文」 */
function Line({ line }: { line: ReviewLine }) {
  return (
    <div className="flex flex-col gap-1 border-t border-[var(--row-line)] py-3">
      <p lang="en" className="text-[17px] leading-[1.6]">{line.en}</p>
      {line.zh ? (
        <p className="text-[14px] leading-[1.7] text-[var(--muted)]">{line.zh}</p>
      ) : line.before !== null ? (
        <p className="text-[13px] leading-[1.7] text-[var(--muted)]">中文稍后更新</p>
      ) : null}
      {line.before !== null && (
        <p className="mt-1 text-[13px] leading-[1.6] text-[var(--viewing)]">
          {line.before ? <>改过这句。原来是：<span lang="en" className="line-through">{line.before}</span></> : '这句是新加的。'}
        </p>
      )}
    </div>
  );
}

/** 整篇改：一个大文本框，一句一行，段和段之间空一行 */
function Editor({ text, onSave, onCancel }: { text: string; onSave: (body: string) => Promise<boolean>; onCancel: () => void }) {
  const [draft, setDraft] = useState(text);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useUnsaved(draft !== text);
  const save = async () => {
    setBusy(true);
    const ok = await onSave(draft);
    setBusy(false);
    setFailed(!ok);
    if (ok) onCancel();
  };
  return (
    <div className="mt-3 flex flex-col gap-2.5">
      <textarea
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        aria-label="口播稿全文"
        lang="en"
        rows={Math.min(40, draft.split('\n').length + 3)}
        className="w-full resize-y rounded-xl border-2 border-[var(--accent)] bg-white px-3.5 py-3 text-[16px] leading-[1.7] outline-none"
      />
      <p className="text-[13px] leading-[1.6] text-[var(--muted)]">一句一行，段和段之间空一行。原来的写法会留着，保存后改过的句子会标出来；改过的句子中文稍后更新。</p>
      {failed && (
        <p role="alert" className="rounded-xl bg-[#FBE9E7] px-3.5 py-2.5 text-[15px] leading-[1.6] text-[#b3261e]">
          没存上，字还在上面。看一下网络，再点一次「保存」。
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={busy || !draft.trim() || draft === text} onClick={save} className="h-12 rounded-xl bg-[var(--accent)] px-6 text-[16px] font-bold text-white disabled:opacity-40">
          {busy ? '保存中…' : '保存'}
        </button>
        <button type="button" disabled={busy} onClick={onCancel} className="h-12 rounded-xl border-[1.5px] border-[#8A9690] bg-white px-5 text-[16px]">
          不改了
        </button>
      </div>
    </div>
  );
}

const noteTime = (iso: string) =>
  new Date(iso).toLocaleString('zh-CN', {
    timeZone: 'Australia/Melbourne', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
  });

/** 意见：一篇一串，客户和 Shawn 都能写（和日历里的备注是同一份） */
function Notes({ scriptId, readOnly = false }: { scriptId: string; readOnly?: boolean }) {
  const [notes, setNotes] = useState<PostNote[] | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const base = `/api/studio/posts/${scriptId}/notes`;
  useUnsaved(text.trim() !== '');

  useEffect(() => {
    let live = true;
    setNotes(null);
    studioFetch<{ notes: PostNote[] }>(base)
      .then((r) => live && setNotes(r.notes))
      .catch(() => live && setNotes([]));
    return () => { live = false; };
  }, [base]);

  const add = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    try {
      const r = await studioFetch<{ notes: PostNote[] }>(base, send('POST', { body: text }));
      setNotes(r.notes);
      setText('');
      showToast('意见已发给 Shawn');
    } catch (e) {
      showToast(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  if (readOnly && notes !== null && notes.length === 0) return null;
  return (
    <section className="flex flex-col gap-2.5 rounded-2xl bg-[var(--bg-raised)] p-5">
      <label htmlFor={`note-${scriptId}`} className="text-[16px] font-bold">{readOnly ? '当时的意见' : '有什么意见？'}</label>
      {!readOnly && <p className="text-[14px] leading-[1.6] text-[var(--muted)]">
        说说整体的感觉，比如太正式、太啰嗦、开头不够抓人，或者哪里想加、想删。Shawn 会按这个调整以后每一集的写法。可以不填。
      </p>}
      {notes && notes.length > 0 && (
        <ul className="grid gap-2">
          {notes.map((n) =>
            n.kind === 'system' ? (
              <li key={n.id} className="text-[13px] text-[var(--muted)]">{n.body} · {noteTime(n.createdAt)}</li>
            ) : (
              <li key={n.id} className={`rounded-xl px-3 py-2 text-[14px] leading-[1.6] ${n.mine ? 'bg-[var(--accent-tint)] text-[var(--accent-dim)]' : 'bg-[var(--bg)]'}`}>
                <span className="font-bold">{n.mine ? '你' : n.author?.name ?? 'Shawn'}：</span>
                <span className="whitespace-pre-wrap">{n.body}</span>
                <span className="ml-2 text-[12px] text-[var(--muted)]">{noteTime(n.createdAt)}</span>
              </li>
            ),
          )}
        </ul>
      )}
      {!readOnly && <><textarea
        id={`note-${scriptId}`}
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
        placeholder="例如：整体可以，但语气有点像在吓人，我们平时不会这么说。"
        className="w-full resize-y rounded-xl border-[1.5px] border-[#8A9690] bg-white px-3.5 py-3 text-[15px] leading-[1.6] outline-none focus:border-[var(--accent)]"
      />
      <button type="button" disabled={busy || !text.trim()} onClick={add} className="h-11 self-start rounded-xl border-[1.5px] border-[var(--accent)] bg-white px-5 text-[15px] font-bold text-[var(--accent)] disabled:opacity-40">
        {busy ? '发送中…' : '发给 Shawn'}
      </button></>}
    </section>
  );
}

/** readOnly：已经录了的稿子，只能看（没有修改全文、念一遍、确认和留意见） */
function Script({
  script,
  onChange,
  readOnly = false,
  next = null,
  onNext,
}: {
  script: ReviewScript;
  onChange: (s: ReviewScript) => void;
  readOnly?: boolean;
  /** 还没确认的下一篇；没有就是都确认完了 */
  next?: ReviewScript | null;
  onNext?: (id: string) => void;
}) {
  const [busy, setBusy] = useState(false);

  const [editing, setEditing] = useState(false);
  // 现在的全文：一句一行，段和段之间空一行（和存着的正文同一个样子）
  const fullText = script.blocks.map((b) => b.lines.map((l) => l.en).join('\n')).join('\n\n');

  const saveBody = async (body: string): Promise<boolean> => {
    try {
      const r = await studioFetch<{ script: ReviewScript }>('/api/studio/confirm', send('PATCH', { id: script.id, body }));
      onChange(r.script);
      showToast('保存了');
      return true;
    } catch {
      // 编辑框里就地写「没存上」
      return false;
    }
  };

  const approve = async (action: 'approve' | 'unapprove') => {
    setBusy(true);
    try {
      const r = await studioFetch<{ script: ReviewScript }>('/api/studio/confirm', send('POST', { id: script.id, action }));
      onChange(r.script);
      if (action === 'approve') showToast('已确认，Shawn 会看到');
    } catch (e) {
      showToast(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const approved = script.state === 'approved';
  return (
    <div id="review-script" className="flex min-w-0 flex-[999_1_560px] scroll-mt-4 flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <span className="text-[13px] text-[var(--muted)]">
          {script.episode ? `第 ${script.episode} 集 · ` : ''}{script.lines} 句
          {script.changed > 0 ? ` · 改过 ${script.changed} 句` : ''}
        </span>
        <h1 lang="en" className="text-[24px] font-bold leading-[1.3] md:text-[26px]">{script.title}</h1>
        <p className="mt-1 text-[15px] leading-[1.7] text-[var(--muted)]">
          {readOnly
            ? '这一篇已经录了，这里是送审时的最后一版，只能看。'
            : '先通读一遍，看整体感觉像不像你们会说的话。每句英文下面是中文意思。想换说法、加一句、删一句，点「修改全文」直接改。'}
        </p>
      </div>

      <section className="rounded-2xl bg-[var(--bg-raised)] px-5 pb-4 pt-4">
        <div className="flex items-center justify-between gap-3">
          <strong className="text-[16px]">口播稿</strong>
          {!editing && !readOnly && (
            <button type="button" onClick={() => setEditing(true)} className="h-11 shrink-0 rounded-xl border-[1.5px] border-[var(--accent)] bg-white px-4 text-[15px] font-bold text-[var(--accent)]">
              修改全文
            </button>
          )}
        </div>
        {editing ? (
          <Editor text={fullText} onSave={saveBody} onCancel={() => setEditing(false)} />
        ) : (
          script.blocks.map((block, b) => (
            <div key={block.lines[0].i} className={b > 0 ? 'mt-5' : 'mt-2'}>
              {block.lines.map((line) => (
                <Line key={`${line.i}:${line.en}`} line={line} />
              ))}
            </div>
          ))
        )}
      </section>

      {!readOnly && <section className="flex flex-col gap-2.5 rounded-2xl bg-[var(--bg-raised)] p-5">
        <strong className="text-[16px]">听一下念出来的感觉</strong>
        <p className="text-[14px] leading-[1.6] text-[var(--muted)]">用你的声音把现在这一版从头念一遍。改过句子以后再点一次，只有改过的那一段要重新念。</p>
        <ReviewAudio scriptId={script.id} blocks={script.blocks} />
      </section>}

      <Notes key={script.id} scriptId={script.id} readOnly={readOnly} />

      {!readOnly && <div className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-2xl bg-[var(--bg-raised)] p-5">
        <div className="flex min-w-0 flex-[999_1_300px] flex-col gap-1">
          <strong className="text-[16px]">
            {approved ? (next ? '这篇已确认' : '这几篇都确认了') : script.state === 'changed' ? '确认之后这篇又改过，再确认一次？' : '这篇可以录了吗？'}
          </strong>
          <span className="text-[14px] leading-[1.6] text-[var(--muted)]">
            确认后还可以再改。录制当天如果现场又想改，Shawn 会当场更新，这里看到的始终是最新的一版。
          </span>
        </div>
        {approved ? (
          <div className="flex w-full flex-col gap-2.5 md:w-auto md:max-w-[420px]">
            {next && onNext && (
              <button type="button" onClick={() => onNext(next.id)} className="flex min-h-14 items-center justify-center rounded-2xl bg-[var(--accent)] px-5 py-2 text-[17px] font-bold leading-[1.35] text-white">
                <span>下一篇：<span lang="en">{next.title}</span></span>
              </button>
            )}
            <button type="button" disabled={busy} onClick={() => approve('unapprove')} className="h-12 rounded-2xl border-[1.5px] border-[#8A9690] bg-white px-5 text-[15px] disabled:opacity-40">
              取消确认
            </button>
          </div>
        ) : (
          <div className="flex flex-col items-start gap-1.5">
            {editing && <span className="text-[14px] font-medium text-[var(--viewing)]">先保存或点「不改了」</span>}
            <button type="button" disabled={busy || editing} onClick={() => approve('approve')} className="h-14 rounded-2xl bg-[var(--accent)] px-8 text-[17px] font-bold text-white disabled:opacity-40">
              {busy ? '…' : '确认这篇'}
            </button>
          </div>
        )}
      </div>}
    </div>
  );
}

export default function ConfirmPage() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState<'script' | 'direction' | 'topic' | 'article' | 'carousel'>('script');
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [showRecorded, setShowRecorded] = useState(false);
  // 话题栏点「已写成第 N 集」：跳到文章栏并打开那一篇
  const [jump, setJump] = useState<string | null>(null);

  // 登录、切公司都由 /admin 的外壳管：切了公司这一页会整个重挂载，所以进来取一次就行
  const load = () => {
    setError('');
    studioFetch<Data>('/api/studio/confirm')
      .then((d) => {
        setData(d);
        setSelected((d.scripts.find((s) => s.state !== 'approved') ?? d.scripts[0])?.id ?? null);
      })
      .catch((e) => setError(errorText(e)));
  };
  useEffect(() => {
    load();
    // 话题和文章：取不到不挡口播稿那一栏
    studioFetch<{ items: ReviewItem[] }>('/api/studio/review-items').then((r) => setItems(r.items)).catch(() => setItems([]));
  }, []);

  const onChange = (next: ReviewScript) =>
    setData((d) => (d ? { ...d, scripts: d.scripts.map((s) => (s.id === next.id ? next : s)) } : d));

  /** 换一篇：有没保存的改动或没发的意见先问；手机宽（上下排）滚到正文，电脑宽不动 */
  const pick = async (id: string) => {
    if (id === selected) return;
    if (!(await leaveOk())) return;
    setSelected(id);
    if (!window.matchMedia('(min-width: 768px)').matches) {
      requestAnimationFrame(() => document.getElementById('review-script')?.scrollIntoView({ block: 'start' }));
    }
  };

  const recorded = data?.recorded ?? [];
  const current = data?.scripts.find((s) => s.id === selected) ?? null;
  const pastOne = current ? null : recorded.find((s) => s.id === selected) ?? null;
  const recordDay = dayText(current?.recordBy ?? null);
  const waiting = data?.scripts.filter((s) => s.state !== 'approved').length ?? 0;
  // 下一篇：排在这篇后面、还没确认的；后面没有就从头找
  const order = data?.scripts ?? [];
  const at = order.findIndex((s) => s.id === selected);
  const nextOne = [...order.slice(at + 1), ...order.slice(0, Math.max(at, 0))].find((s) => s.state !== 'approved') ?? null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-[22px] font-bold">审稿</h1>
        {data?.me.isAdmin && (
          <p className="text-[14px] text-[var(--muted)]">
            你是管理员，看到的就是 {data.company} 的人看到的这一页。在这里改句子、确认，会记在你名下。
          </p>
        )}
      </div>
      <div role="tablist" aria-label="审什么" className="flex flex-wrap gap-2">
        {([
          ['direction', '近期方向', waitingCount(items.filter((i) => i.kind === 'direction'))],
          ['script', '口播稿', waiting],
          ['topic', '话题', waitingCount(items.filter((i) => i.kind === 'topic'))],
          ['article', '文章', waitingCount(items.filter((i) => i.kind === 'article'))],
          ['carousel', '图文', waitingCount(items.filter((i) => i.kind === 'carousel'))],
        ] as const).map(([id, name, n]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => { setTab(id); setJump(null); }}
            className={`h-11 rounded-xl border-[1.5px] px-4 text-[15px] ${tab === id ? 'border-[var(--accent)] bg-[var(--accent-tint)] font-bold text-[var(--accent)]' : 'border-[var(--line)] bg-[var(--bg-raised)] text-[var(--ink)]'}`}
          >
            {name}{n > 0 ? ` · ${n} 个等你看` : ''}
          </button>
        ))}
      </div>
      {tab !== 'script' && data && (
        <ReviewItems
          key={`${tab}:${jump ?? ''}`}
          kind={tab}
          items={items}
          isAdmin={data.me.isAdmin}
          company={data.company}
          onItems={setItems}
          pick={tab === 'article' ? jump : null}
          onOpenArticle={(id) => { setJump(id); setTab('article'); window.scrollTo({ top: 0 }); }}
        />
      )}
      <div className={`flex-wrap items-start gap-6 ${tab === 'script' ? 'flex' : 'hidden'}`}>
        {error && <LoadFailed className="w-full" onRetry={load} />}
        {!data && !error && <div className="h-64 w-full animate-pulse rounded-2xl bg-[var(--row-line)]" />}
        {data && data.scripts.length === 0 && recorded.length === 0 && (
          <p className="w-full rounded-2xl bg-[var(--bg-raised)] p-6 text-center text-[15px] text-[var(--muted)]">
            {data.me.isAdmin
              ? `${data.company} 现在没有送审的口播稿。从制作台推送以后会在这里出现。`
              : '现在没有要看的口播稿。Shawn 送来以后会在这里出现。'}
          </p>
        )}
        {data && (data.scripts.length > 0 || recorded.length > 0) && (
          <>
            <nav aria-label="要看的几篇" className="flex w-full flex-col gap-3 md:w-auto md:max-w-[300px] md:flex-[1_1_240px]">
              <div className="flex flex-col gap-1.5 rounded-2xl bg-[var(--bg-raised)] p-4">
                {recordDay && (
                  <>
                    <span className="text-[13px] text-[var(--muted)]">Shawn 上门录制</span>
                    <strong className="text-[20px]">{recordDay}</strong>
                  </>
                )}
                <span className="text-[14px] text-[var(--muted)]">
                  {data.scripts.length === 0 ? '现在没有要确认的稿子' : waiting > 0 ? `还有 ${waiting} 篇等你确认` : '这几篇都确认了'}
                </span>
              </div>
              {data.scripts.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => void pick(s.id)}
                  aria-current={s.id === selected ? 'true' : undefined}
                  className={`flex flex-col gap-1 rounded-2xl border-2 bg-[var(--bg-raised)] px-4 py-3.5 text-left ${s.id === selected ? 'border-[var(--accent)]' : 'border-transparent'}`}
                >
                  {s.episode !== null && <span className="text-[12px] text-[var(--muted)]">第 {s.episode} 集</span>}
                  <strong lang="en" className="text-[15px] leading-[1.35]">{s.title}</strong>
                  <span className={`text-[13px] font-semibold ${STATE_TONE[s.state]}`}>
                    {STATE_TEXT[s.state]}{s.changed > 0 ? ` · 改过 ${s.changed} 句` : ''}
                  </span>
                </button>
              ))}
              {recorded.length > 0 && (
                <>
                  <button
                    type="button"
                    aria-expanded={showRecorded}
                    onClick={() => setShowRecorded((o) => !o)}
                    className="h-11 rounded-xl border-[1.5px] border-dashed border-[var(--line)] px-4 text-left text-[14px] text-[var(--muted)]"
                  >
                    {showRecorded ? '收起' : '看看'}已录的 {recorded.length} 篇
                  </button>
                  {showRecorded && recorded.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => void pick(s.id)}
                      aria-current={s.id === selected ? 'true' : undefined}
                      className={`flex flex-col gap-1 rounded-2xl border-2 bg-[var(--bg)] px-4 py-3.5 text-left ${s.id === selected ? 'border-[var(--accent)]' : 'border-transparent'}`}
                    >
                      {s.episode !== null && <span className="text-[12px] text-[var(--muted)]">第 {s.episode} 集</span>}
                      <strong lang="en" className="text-[15px] leading-[1.35] text-[var(--muted)]">{s.title}</strong>
                      <span className="text-[13px] font-semibold text-[var(--muted)]">已录 · 只能看</span>
                    </button>
                  ))}
                </>
              )}
            </nav>
            {current && <Script key={current.id} script={current} onChange={onChange} next={nextOne} onNext={(id) => void pick(id)} />}
            {pastOne && <Script key={pastOne.id} script={pastOne} onChange={() => undefined} readOnly />}
          </>
        )}
      </div>
    </div>
  );
}
