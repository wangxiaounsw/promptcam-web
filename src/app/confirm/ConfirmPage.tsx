'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import type { PostNote } from '@/lib/studio/posts-db';
import AdminNav from '@/components/AdminNav';
import type { ReviewLine, ReviewScript } from '@/lib/studio/review';
import { errorText, send, StudioError, studioFetch, studioToken, type OrgOption, type StudioMe } from '../studio/api';
import { showToast, Toaster } from '../studio/ui';
import { writeViewing } from '../studio/viewing';
import ReviewAudio from './ReviewAudio';

type Data = { company: string; me: { name: string; isAdmin: boolean }; scripts: ReviewScript[] };

const STATE_TEXT = { pending: '待你确认', approved: '已确认', changed: '确认后改过' } as const;
const STATE_TONE = {
  pending: 'text-[var(--viewing)]', approved: 'text-[var(--accent-dim)]', changed: 'text-[var(--viewing)]',
} as const;

/** 'YYYY-MM-DD' → 「12 月 5 日」；日期按字面读，不过时区 */
function dayText(day: string | null): string {
  const m = day ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(day) : null;
  return m ? `${Number(m[2])} 月 ${Number(m[3])} 日` : '';
}

function Line({ line, onSave }: { line: ReviewLine; onSave: (i: number, text: string) => Promise<boolean> }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(line.en);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    const ok = await onSave(line.i, draft);
    setBusy(false);
    if (ok) setEditing(false);
  };

  return (
    <div className="flex flex-wrap items-start gap-x-4 gap-y-2 border-t border-[var(--row-line)] py-3">
      <div className="flex min-w-0 flex-[999_1_380px] flex-col gap-1">
        {editing ? (
          <div className="flex flex-col gap-2">
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              aria-label="改这句英文"
              lang="en"
              rows={3}
              className="w-full resize-y rounded-xl border-2 border-[var(--accent)] bg-white px-3 py-2.5 text-[17px] leading-[1.6] outline-none"
            />
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" disabled={busy || !draft.trim()} onClick={save} className="h-11 rounded-xl bg-[var(--accent)] px-5 text-[15px] font-bold text-white disabled:opacity-40">
                {busy ? '保存中…' : '保存'}
              </button>
              <button type="button" disabled={busy} onClick={() => { setDraft(line.en); setEditing(false); }} className="h-11 rounded-xl border-[1.5px] border-[#8A9690] bg-white px-4 text-[15px]">
                取消
              </button>
              <span className="text-[13px] text-[var(--muted)]">改成你想要的说法。原来的写法会留着。</span>
            </div>
          </div>
        ) : (
          <p lang="en" className="text-[17px] leading-[1.6]">{line.en}</p>
        )}
        {line.zh ? (
          <p className="text-[14px] leading-[1.7] text-[var(--muted)]">{line.zh}</p>
        ) : line.before !== null ? (
          <p className="text-[13px] leading-[1.7] text-[var(--muted)]">中文稍后更新</p>
        ) : null}
        {line.before !== null && (
          <p className="mt-1 text-[13px] leading-[1.6] text-[var(--viewing)]">
            改过这句。原来是：<span lang="en" className="line-through">{line.before}</span>
          </p>
        )}
      </div>
      {!editing && (
        <button type="button" onClick={() => { setDraft(line.en); setEditing(true); }} className="h-11 shrink-0 rounded-xl border-[1.5px] border-[var(--line)] bg-white px-3.5 text-[14px] font-semibold text-[var(--accent)]">
          改这句
        </button>
      )}
    </div>
  );
}

const noteTime = (iso: string) =>
  new Date(iso).toLocaleString('zh-CN', {
    timeZone: 'Australia/Melbourne', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
  });

/** 意见：一篇一串，客户和 Shawn 都能写（和日历里的备注是同一份） */
function Notes({ scriptId }: { scriptId: string }) {
  const [notes, setNotes] = useState<PostNote[] | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const base = `/api/studio/posts/${scriptId}/notes`;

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

  return (
    <section className="flex flex-col gap-2.5 rounded-2xl bg-[var(--bg-raised)] p-5">
      <label htmlFor={`note-${scriptId}`} className="text-[16px] font-bold">有什么意见？</label>
      <p className="text-[14px] leading-[1.6] text-[var(--muted)]">
        说说整体的感觉，比如太正式、太啰嗦、开头不够抓人，或者哪里想加、想删。Shawn 会按这个调整以后每一集的写法。可以不填。
      </p>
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
      <textarea
        id={`note-${scriptId}`}
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
        placeholder="例如：整体可以，但语气有点像在吓人，我们平时不会这么说。"
        className="w-full resize-y rounded-xl border-[1.5px] border-[#8A9690] bg-white px-3.5 py-3 text-[15px] leading-[1.6] outline-none focus:border-[var(--accent)]"
      />
      <button type="button" disabled={busy || !text.trim()} onClick={add} className="h-11 self-start rounded-xl border-[1.5px] border-[var(--accent)] bg-white px-5 text-[15px] font-bold text-[var(--accent)] disabled:opacity-40">
        {busy ? '发送中…' : '发给 Shawn'}
      </button>
    </section>
  );
}

function Script({ script, onChange }: { script: ReviewScript; onChange: (s: ReviewScript) => void }) {
  const [busy, setBusy] = useState(false);

  const saveLine = async (line: number, text: string): Promise<boolean> => {
    try {
      const r = await studioFetch<{ script: ReviewScript }>('/api/studio/confirm', send('PATCH', { id: script.id, line, text }));
      onChange(r.script);
      return true;
    } catch (e) {
      showToast(errorText(e));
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
    <main className="flex min-w-0 flex-[999_1_560px] flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <span className="text-[13px] text-[var(--muted)]">
          {script.episode ? `第 ${script.episode} 集 · ` : ''}{script.lines} 句
          {script.changed > 0 ? ` · 改过 ${script.changed} 句` : ''}
        </span>
        <h1 lang="en" className="text-[24px] font-bold leading-[1.3] md:text-[26px]">{script.title}</h1>
        <p className="mt-1 text-[15px] leading-[1.7] text-[var(--muted)]">
          先通读一遍，看整体感觉像不像你们会说的话。每句英文下面是中文意思，哪句想换个说法，点「改这句」直接改。
        </p>
      </div>

      <section className="rounded-2xl bg-[var(--bg-raised)] px-5 pb-4 pt-4">
        <strong className="text-[16px]">口播稿</strong>
        {script.blocks.map((block, b) => (
          <div key={block.lines[0].i} className={b > 0 ? 'mt-5' : 'mt-2'}>
            {block.lines.map((line) => (
              <Line key={`${line.i}:${line.en}`} line={line} onSave={saveLine} />
            ))}
          </div>
        ))}
      </section>

      <section className="flex flex-col gap-2.5 rounded-2xl bg-[var(--bg-raised)] p-5">
        <strong className="text-[16px]">听一下念出来的感觉</strong>
        <p className="text-[14px] leading-[1.6] text-[var(--muted)]">用你的声音把现在这一版从头念一遍。改过句子以后再点一次，只有改过的那一段要重新念。</p>
        <ReviewAudio scriptId={script.id} blocks={script.blocks} />
      </section>

      <Notes key={script.id} scriptId={script.id} />

      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-2xl bg-[var(--bg-raised)] p-5">
        <div className="flex min-w-0 flex-[999_1_300px] flex-col gap-1">
          <strong className="text-[16px]">
            {approved ? '这篇已确认' : script.state === 'changed' ? '确认之后这篇又改过，再确认一次？' : '这篇可以录了吗？'}
          </strong>
          <span className="text-[14px] leading-[1.6] text-[var(--muted)]">
            确认后还可以再改。录制当天如果现场又想改，Shawn 会当场更新，这里看到的始终是最新的一版。
          </span>
        </div>
        {approved ? (
          <button type="button" disabled={busy} onClick={() => approve('unapprove')} className="h-12 rounded-2xl border-[1.5px] border-[#8A9690] bg-white px-5 text-[15px] disabled:opacity-40">
            取消确认
          </button>
        ) : (
          <button type="button" disabled={busy} onClick={() => approve('approve')} className="h-14 rounded-2xl bg-[var(--accent)] px-8 text-[17px] font-bold text-white disabled:opacity-40">
            {busy ? '…' : '确认这篇'}
          </button>
        )}
      </div>
    </main>
  );
}

export default function ConfirmPage() {
  const router = useRouter();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  // 管理员才有：能切到哪些公司、现在看的是哪家（和口播工作台共用同一个「正在看」）
  const [orgs, setOrgs] = useState<OrgOption[] | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [d, me] = await Promise.all([
        studioFetch<Data>('/api/studio/confirm'),
        studioFetch<StudioMe>('/api/studio/me').catch(() => null),
      ]);
      setOrgs(me?.orgs ?? null);
      setViewing(me?.viewing?.id ?? null);
      setData(d);
      setSelected((cur) => cur ?? (d.scripts.find((s) => s.state !== 'approved') ?? d.scripts[0])?.id ?? null);
    } catch (e) {
      if (e instanceof StudioError && e.status === 401) router.replace('/login?next=/confirm');
      else if (e instanceof StudioError && e.status === 403) setError('这个账号还没开通审稿。联系 Shawn 开通后再来。');
      else setError(errorText(e));
    }
  }, [router]);

  useEffect(() => {
    (async () => {
      if (!(await studioToken())) {
        router.replace('/login?next=/confirm');
        return;
      }
      await load();
    })();
    // 只在进来时取一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const switchOrg = (id: string) => {
    writeViewing(id);
    setViewing(id);
    setData(null);
    setError('');
    setSelected(null);
    void load();
  };

  const onChange = (next: ReviewScript) =>
    setData((d) => (d ? { ...d, scripts: d.scripts.map((s) => (s.id === next.id ? next : s)) } : d));

  const current = data?.scripts.find((s) => s.id === selected) ?? null;
  const recordDay = dayText(current?.recordBy ?? null);
  const waiting = data?.scripts.filter((s) => s.state !== 'approved').length ?? 0;

  return (
    <div className="min-h-dvh bg-[var(--bg)] text-[var(--ink)]">
      <header className="border-b border-[var(--line)] bg-[var(--bg-raised)]">
        <div className="mx-auto flex max-w-[1120px] flex-wrap items-center gap-3 px-5 py-3.5 md:px-6">
          <strong className="text-[16px]">{data?.company ? `${data.company} · ` : ''}口播稿审稿</strong>
          {orgs && viewing && (
            <label className="flex items-center gap-2 text-[14px] text-[var(--muted)]">
              <span className="sr-only">切换公司</span>
              <select
                value={viewing}
                onChange={(e) => switchOrg(e.target.value)}
                className="h-10 rounded-xl border-[1.5px] border-[var(--line)] bg-[var(--bg-raised)] px-3 text-[15px] font-medium text-[var(--ink)] outline-none focus:border-[var(--accent)]"
              >
                {orgs.map((o) => (
                  <option key={o.id} value={o.id}>{o.is_active ? o.name : `${o.name}（未开通）`}</option>
                ))}
              </select>
            </label>
          )}
          <span className="flex-1" />
          {orgs && <AdminNav current="confirm" />}
          {data && <span className="text-[14px] text-[var(--muted)]">{data.me.name}</span>}
        </div>
        {data?.me.isAdmin && (
          <p className="bg-[#FFF4CC] px-5 py-2 text-center text-[13px] font-medium text-[#7A5A00]">
            你是管理员，正在看 {data.company} 的审稿页（左上角可以换公司）。客户看到的就是这一页，但没有这一排导航；在这里改句子、确认，会记在你名下。
          </p>
        )}
      </header>

      <div className="mx-auto flex max-w-[1120px] flex-wrap items-start gap-6 px-5 py-6 md:px-6">
        {error && <p className="w-full rounded-2xl bg-[var(--bg-raised)] p-6 text-center text-[15px]">{error}</p>}
        {!data && !error && <div className="h-64 w-full animate-pulse rounded-2xl bg-[var(--row-line)]" />}
        {data && data.scripts.length === 0 && (
          <p className="w-full rounded-2xl bg-[var(--bg-raised)] p-6 text-center text-[15px] text-[var(--muted)]">
            {data.me.isAdmin
              ? `${data.company} 现在没有送审的口播稿。从制作台推送以后会在这里出现。`
              : '现在没有要看的口播稿。Shawn 送来以后会在这里出现。'}
          </p>
        )}
        {data && data.scripts.length > 0 && (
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
                  {waiting > 0 ? `还有 ${waiting} 篇等你确认` : '这几篇都确认了'}
                </span>
              </div>
              {data.scripts.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSelected(s.id)}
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
            </nav>
            {current && <Script key={current.id} script={current} onChange={onChange} />}
          </>
        )}
      </div>
      <Toaster />
    </div>
  );
}
