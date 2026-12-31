'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

/**
 * 「有没保存的改动」的统一提醒。
 * 正在改的地方用 useUnsaved(有没有改动) 登记；要离开的地方先问 leaveOk()。
 * LeaveGuard 放在外壳里：画提醒框，并拦住点菜单/链接、浏览器后退、刷新和关页面。
 */
const dirty = new Set<symbol>();
const watchers = new Set<() => void>();
let ask: (() => Promise<boolean>) | null = null;
const TITLE = '不保存就离开？';
const BODY = '刚改的字还没保存，离开就没了。';

const changed = () => watchers.forEach((w) => w());

/** 登记一处没保存的改动；改动没了或这块界面关了，自动注销 */
export function useUnsaved(isDirty: boolean) {
  useEffect(() => {
    if (!isDirty) return;
    const key = Symbol('unsaved');
    dirty.add(key);
    changed();
    return () => {
      dirty.delete(key);
      changed();
    };
  }, [isDirty]);
}

/** 可以离开吗？没有没保存的改动直接 true；有就弹提醒，点「不保存，离开」才 true */
export async function leaveOk(): Promise<boolean> {
  if (!dirty.size) return true;
  const ok = ask ? await ask() : window.confirm(`${TITLE}\n${BODY}`);
  if (ok) {
    dirty.clear();
    changed();
  }
  return ok;
}

export function LeaveGuard() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const answer = useRef<((ok: boolean) => void) | null>(null);
  const stay = useRef<HTMLButtonElement>(null);

  const close = (ok: boolean) => {
    setOpen(false);
    answer.current?.(ok);
    answer.current = null;
  };

  useEffect(() => {
    ask = () =>
      new Promise<boolean>((resolve) => {
        answer.current?.(false);
        answer.current = resolve;
        setOpen(true);
      });

    // 刷新、关页面：浏览器只让弹它自带的那句话，字改不了
    const beforeUnload = (e: BeforeUnloadEvent) => {
      if (dirty.size) e.preventDefault();
    };

    // 点菜单和页面里的链接：先问，点了离开再跳
    const click = (e: MouseEvent) => {
      if (!dirty.size || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || a.target === '_blank' || a.hasAttribute('download') || a.dataset.noGuard !== undefined) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      e.preventDefault();
      e.stopPropagation();
      void leaveOk().then((ok) => ok && router.push(url.pathname + url.search + url.hash));
    };

    // 浏览器后退：有改动时先在历史里垫一格，后退先退到这一格，这时候问
    let armed = false;
    let skip = false;
    const arm = () => {
      window.history.pushState(window.history.state, '', window.location.href);
      armed = true;
    };
    const watch = () => {
      if (dirty.size && !armed) arm();
    };
    const popstate = () => {
      if (skip) {
        skip = false;
        return;
      }
      if (!armed) return;
      armed = false;
      if (!dirty.size) {
        // 已经保存过了，垫的那一格没用了：再退一步才是用户要去的地方
        skip = true;
        window.history.back();
        return;
      }
      void leaveOk().then((ok) => {
        if (ok) window.history.back();
        else arm();
      });
    };

    watchers.add(watch);
    window.addEventListener('beforeunload', beforeUnload);
    window.addEventListener('popstate', popstate);
    document.addEventListener('click', click, true);
    return () => {
      ask = null;
      watchers.delete(watch);
      window.removeEventListener('beforeunload', beforeUnload);
      window.removeEventListener('popstate', popstate);
      document.removeEventListener('click', click, true);
    };
  }, [router]);

  useEffect(() => {
    if (open) stay.current?.focus();
  }, [open]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 px-6" onKeyDown={(e) => e.key === 'Escape' && close(false)}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="leave-title" aria-describedby="leave-body" className="w-full max-w-sm rounded-[20px] bg-[var(--bg-raised)] p-5 shadow-xl">
        <h2 id="leave-title" className="text-[20px] font-bold">{TITLE}</h2>
        <p id="leave-body" className="mt-2 text-[16px] leading-[1.6] text-[var(--muted)]">{BODY}</p>
        <div className="mt-5 flex flex-col gap-2.5">
          <button ref={stay} type="button" onClick={() => close(false)} className="h-14 rounded-2xl bg-[var(--accent)] text-[17px] font-bold text-white">
            留下继续改
          </button>
          <button type="button" onClick={() => close(true)} className="h-12 rounded-2xl text-[16px] font-medium text-[var(--record)]">
            不保存，离开
          </button>
        </div>
      </div>
    </div>
  );
}
