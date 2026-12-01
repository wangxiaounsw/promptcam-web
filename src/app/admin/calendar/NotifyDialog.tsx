'use client';

import { useEffect, useState } from 'react';
import { errorText, send, studioFetch } from '../api';
import { showToast } from '../ui';
import Modal, { primaryBtn } from './Modal';

type Item = { id: string; title: string; recordBy: string | null; publishOn: string | null; isNew: boolean };
type Preview = { to: string; items: Item[]; mailReady: boolean };

interface Props {
  company: string;
  onClose: () => void;
}

/** '2026-12-05' → '12/5' */
const short = (day: string) => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;

/** 通知客户：先列出要提醒的定稿口播和收件人，勾掉不想发的，确认后发一封汇总邮件 */
export default function NotifyDialog({ company, onClose }: Props) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    studioFetch<Preview>('/api/studio/notify')
      .then((p) => {
        setPreview(p);
        setPicked(new Set(p.items.map((x) => x.id)));
      })
      .catch((e) => setError(errorText(e)));
  }, []);

  const toggle = (id: string) =>
    setPicked((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const submit = async () => {
    setBusy(true);
    try {
      const r = await studioFetch<{ to: string; count: number }>('/api/studio/notify', send('POST', { ids: [...picked] }));
      showToast(`已发给 ${r.to}（${r.count} 条）`);
      onClose();
    } catch (e) {
      showToast(errorText(e));
      setBusy(false);
    }
  };

  return (
    <Modal title={`通知客户：${company}`} onClose={onClose} busy={busy}>
      {error && <p className="text-[15px] text-[var(--muted)]">{error}</p>}
      {!error && !preview && <div className="h-32 animate-pulse rounded-xl bg-[var(--row-line)]" />}
      {preview && preview.items.length === 0 && (
        <p className="text-[15px] text-[var(--muted)]">没有要提醒的稿子。只有「定稿」、有正文的视频口播会列出来；通知过、之后没改的不会重复出现。</p>
      )}
      {preview && preview.items.length > 0 && (
        <>
          <p className="mb-3 text-[14px] text-[var(--muted)]">
            发给 <strong className="text-[var(--ink)]">{preview.to}</strong>（这家公司最早注册的成员），一封邮件列出勾选的几条。
          </p>
          <ul className="mb-4 flex flex-col">
            {preview.items.map((x) => (
              <li key={x.id}>
                <label className="flex min-h-11 items-center gap-3 border-b border-[var(--row-line)] py-2 text-[15px]">
                  <input type="checkbox" className="h-5 w-5 shrink-0" checked={picked.has(x.id)} onChange={() => toggle(x.id)} disabled={busy} />
                  <span className="min-w-0 flex-1">
                    {x.title}
                    {!x.isNew && <span className="ml-1 text-[13px] text-[var(--muted)]">（改过）</span>}
                  </span>
                  <span className="shrink-0 text-[13px] text-[var(--muted)]">{x.recordBy ? `${short(x.recordBy)} 前录完` : '没排期'}</span>
                </label>
              </li>
            ))}
          </ul>
          {!preview.mailReady && <p className="mb-3 text-[14px] text-[var(--muted)]">网站没配发信，现在发不了。</p>}
          <button type="button" className={`${primaryBtn} w-full`} disabled={busy || picked.size === 0 || !preview.mailReady} onClick={() => void submit()}>
            {busy ? '发送中…' : `发邮件（${picked.size} 条）`}
          </button>
        </>
      )}
    </Modal>
  );
}
