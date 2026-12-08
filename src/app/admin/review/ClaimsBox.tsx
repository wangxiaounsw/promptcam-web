'use client';

import { useState, type ReactNode } from 'react';
import type { Claim } from '@/lib/studio/l-claims';

/**
 * 文章里要 Tony 确认的句子（稿子里 [L] 开头的，依据是 lender 给 broker 的资料，不是官方页面）：
 * ClaimsBox 放在文章开头，一句一行，点「对」/「不对」；ClaimMark 在正文里把那句标出来，点角标跳回开头那一行。
 * 都点了「对」、文章也选了「同意」，这篇才会上网站（lib/studio/web-articles.ts 的 publishBlocker）。
 */

const when = (iso: string) =>
  new Date(iso).toLocaleString('zh-CN', { timeZone: 'Australia/Melbourne', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });

const RED = '#b91c1c';
const GREEN = '#15803d';

/** 正文里被标出来的那句：没确认是浅红底，确认了是浅绿底；前面一个小角标，点了跳到开头的确认框 */
export function ClaimMark({ n, claim, children }: { n: number; claim: Claim | undefined; children: ReactNode }) {
  const ok = claim?.ok === true;
  const wrong = claim?.ok === false;
  return (
    <mark
      id={`claim-${n}`}
      className="scroll-mt-24 rounded-sm px-0.5 [box-decoration-break:clone]"
      style={{ background: ok ? '#e7f6ec' : '#fde8e8', color: 'inherit', borderBottom: `2px solid ${ok ? GREEN : RED}` }}
    >
      <a
        href={`#claim-row-${n}`}
        lang="zh"
        className="mr-1 inline-block rounded px-1.5 align-[2px] text-[12px] font-bold leading-[1.5] text-white no-underline"
        style={{ background: ok ? GREEN : RED }}
        title={ok ? '已确认，点了看开头的确认框' : '要你确认，点了去开头点「对」或「不对」'}
      >
        {ok ? `✓ 第${n}句` : wrong ? `✗ 第${n}句` : `请确认 第${n}句`}
      </a>
      {children}
    </mark>
  );
}

type Act = (body: object, done?: string) => Promise<boolean>;

function Row({ c, itemId, act, readOnly }: { c: Claim; itemId: string; act: Act; readOnly: boolean }) {
  const [busy, setBusy] = useState(false);
  const [writing, setWriting] = useState(false);
  const [note, setNote] = useState('');
  const send = async (ok: boolean | null, done: string, extra: object = {}) => {
    setBusy(true);
    const sent = await act({ action: 'check', id: itemId, key: c.key, ok, ...extra }, done);
    setBusy(false);
    if (sent) { setWriting(false); setNote(''); }
  };
  const btn = 'h-10 rounded-lg border-2 px-4 text-[15px] font-bold disabled:opacity-50';

  return (
    <li id={`claim-row-${c.n}`} className="flex scroll-mt-6 flex-col gap-2 rounded-xl bg-white p-4 target:outline target:outline-2 target:outline-[var(--accent)]">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 shrink-0 rounded-md px-2 py-0.5 text-[13px] font-bold text-white" style={{ background: c.ok === true ? GREEN : RED }}>
          第{c.n}句
        </span>
        <p lang="en" className="flex-1 whitespace-pre-line text-[16px] leading-[1.6]">{c.text}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2 pl-[52px]">
        {c.ok === true && <span className="text-[14px] font-semibold" style={{ color: GREEN }}>✓ 对{c.by || c.at ? `（${c.by ?? ''}${c.at ? ` ${when(c.at)}` : ''}）` : ''}</span>}
        {c.ok === false && (
          <span className="text-[14px] font-semibold" style={{ color: RED }}>
            ✗ 不对{c.note ? `：${c.note}` : ''}{c.by || c.at ? `（${c.by ?? ''}${c.at ? ` ${when(c.at)}` : ''}）` : ''}
          </span>
        )}
        {!readOnly && c.ok === null && !writing && (<>
          <button type="button" disabled={busy} onClick={() => send(true, `第${c.n}句：对`)} className={btn} style={{ borderColor: GREEN, color: GREEN, background: 'white' }}>对</button>
          <button type="button" disabled={busy} onClick={() => setWriting(true)} className={btn} style={{ borderColor: RED, color: RED, background: 'white' }}>不对</button>
        </>)}
        {!readOnly && c.ok !== null && (
          <button type="button" disabled={busy} onClick={() => send(null, '撤回了')} className="text-[13px] text-[var(--muted)] underline underline-offset-2">撤回</button>
        )}
        <a href={`#claim-${c.n}`} className="ml-auto text-[13px] text-[var(--accent)] underline underline-offset-2">在文中看</a>
      </div>
      {writing && (
        <div className="flex flex-wrap items-end gap-2 pl-[52px]">
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            autoFocus
            aria-label={`第${c.n}句哪里不对`}
            placeholder="哪里不对、实际是怎样的（可以不写，Shawn 会来问）"
            className="min-w-0 flex-[999_1_280px] resize-y rounded-xl border-[1.5px] border-[#8A9690] bg-white px-3.5 py-2.5 text-[15px] leading-[1.6] outline-none focus:border-[var(--accent)]"
          />
          <button type="button" disabled={busy} onClick={() => send(false, `第${c.n}句：不对，Shawn 会看到`, { note })} className={btn} style={{ borderColor: RED, background: RED, color: 'white' }}>
            {busy ? '发送中…' : '确定不对'}
          </button>
          <button type="button" disabled={busy} onClick={() => { setWriting(false); setNote(''); }} className="h-10 px-3 text-[14px] text-[var(--muted)]">算了</button>
        </div>
      )}
    </li>
  );
}

export default function ClaimsBox({ claims, itemId, act, readOnly }: { claims: Claim[]; itemId: string; act: Act; readOnly: boolean }) {
  if (claims.length === 0) return null;
  const open = claims.filter((c) => c.ok !== true).length;
  return (
    <section
      id="claims"
      aria-label="要你确认的句子"
      className="flex scroll-mt-6 flex-col gap-3 rounded-2xl border-2 p-5"
      style={{ borderColor: open ? RED : GREEN, background: open ? '#fff7f7' : '#f3fbf6' }}
    >
      <h3 className="text-[19px] font-bold" style={{ color: open ? RED : GREEN }}>
        {open ? `这篇有 ${claims.length} 句要你确认${open < claims.length ? `，还剩 ${open} 句` : ''}` : `标出来的 ${claims.length} 句你都确认了`}
      </h3>
      <p className="text-[14px] leading-[1.7] text-[var(--muted)]">
        这几句讲的是贷款机构一般怎么做，依据是他们给 broker 的资料，不是政府网站，所以请你按经验看一下对不对。正文里也用红底标出来了。
        每句都点了「对」、文章也选了「同意」，这篇才会上网站；点「不对」的，Shawn 改好后会请你再看。
      </p>
      <ol className="flex flex-col gap-2">
        {claims.map((c) => <Row key={c.key} c={c} itemId={itemId} act={act} readOnly={readOnly} />)}
      </ol>
    </section>
  );
}
