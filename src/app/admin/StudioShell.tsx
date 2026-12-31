'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { StudioError, studioFetch, studioToken, type StudioMe } from './api';
import Avatar from './Avatar';
import FeedbackSheet from './FeedbackSheet';
import { writeHomeHint } from './home-hint';
import { OrgSelect, ViewingBanner } from './OrgSwitcher';
import { MeContext, type StudioMeContext } from './studio-me';
import { LeaveGuard } from './leave';
import { Toaster } from './ui';
import { bindUser, prefetchMonth } from './calendar/monthStore';
import { pathAfterSwitch, readViewing, writeViewing } from './viewing';

/**
 * /admin 的外壳：登录后所有东西都在这一个地址下面。
 * 电脑：左边一条竖栏；手机：底部标签栏（最多五项）。
 * 先问一次 /api/studio/me：能不能进、我是谁、正在看哪家公司、这家该显示哪几项。
 * 管理员切换公司时整棵内容重挂载 —— 每页都按新公司重新取数据。
 *
 * 谁看到哪几项（2026-12-01 定）：
 *   管理员：全部，外加「管理」（客户、公司、选题库、待处理…，就是原来的 /admin）。
 *   由 Fordexa 代写稿子的公司（有送审的稿子，比如 Bizzy）：审稿、日历、主页预览、我的 —— 不进口播库。
 *   自己做口播的公司（比如 Vtax）：日历、主页预览、口播库、灵感库、我的。
 * 以后改成每家公司在设置里勾选；现在按「有没有送审的稿子」自动判断。
 */
type Gate = 'checking' | 'open' | 'closed';
type Item = { id: string; href: string; label: string; icon: string; who: 'all' | 'review' | 'maker' | 'admin' };

const ITEMS: Item[] = [
  { id: 'review', href: '/admin/review', label: '审稿', who: 'review', icon: 'M5 4h14a1 1 0 011 1v14a1 1 0 01-1 1H5a1 1 0 01-1-1V5a1 1 0 011-1zM8 12l3 3 5-6' },
  { id: 'calendar', href: '/admin/calendar', label: '日历', who: 'all', icon: 'M7 3v3M17 3v3M4 8h16M5 5h14a1 1 0 011 1v13a1 1 0 01-1 1H5a1 1 0 01-1-1V6a1 1 0 011-1z' },
  { id: 'preview', href: '/admin/preview', label: '主页预览', who: 'all', icon: 'M8 3h8a2 2 0 012 2v14a2 2 0 01-2 2H8a2 2 0 01-2-2V5a2 2 0 012-2zM11 18h2' },
  { id: 'scripts', href: '/admin/scripts', label: '口播库', who: 'maker', icon: 'M6 3h9l4 4v13a1 1 0 01-1 1H6a1 1 0 01-1-1V4a1 1 0 011-1zM9 11h6M9 15h6' },
  { id: 'ideas', href: '/admin/ideas', label: '灵感库', who: 'maker', icon: 'M9 18h6M10 21h4M8 14a6 6 0 118 0c-.7.7-1 1.5-1 2.5H9c0-1-.3-1.8-1-2.5z' },
  { id: 'manage', href: '/admin/manage', label: '管理', who: 'admin', icon: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M16 4v4M10 10v4M18 16v4' },
  { id: 'me', href: '/admin/me', label: '我的', who: 'all', icon: 'M12 4a4 4 0 110 8 4 4 0 010-8zM4 20c1.5-4 4.5-6 8-6s6.5 2 8 6' },
];
/** 手机底部放不下七项：管理员在手机上少看两项（主页预览、灵感库要大屏） */
const MOBILE_SKIP_FOR_ADMIN = new Set(['preview', 'ideas']);

export function visibleItems(me: { isAdmin: boolean; reviewOnly: boolean }): Item[] {
  return ITEMS.filter((i) =>
    me.isAdmin ? true : i.who === 'all' || (i.who === 'review' && me.reviewOnly) || (i.who === 'maker' && !me.reviewOnly));
}

function Icon({ d }: { d: string }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

function isActive(pathname: string, href: string): boolean {
  // 稿子页（/admin/s/…）算在口播库下面
  if (href === '/admin/scripts') return pathname.startsWith('/admin/scripts') || pathname.startsWith('/admin/s/');
  return pathname.startsWith(href);
}

export default function StudioShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [gate, setGate] = useState<Gate>('checking');

  const [me, setMe] = useState<StudioMe | null>(null);
  const [feedback, setFeedback] = useState(false);

  const loadMe = useCallback(async () => {
    try {
      const data = await studioFetch<StudioMe>('/api/studio/me');
      // 存着的公司无效时服务端回落到自己的公司：把本地也改过来
      if (data.orgs && data.viewing && readViewing() !== data.viewing.id) writeViewing(data.viewing.id);
      bindUser(data.me.id); // 换了登录的人就丢掉上一个人的日历缓存
      setMe(data);
      setGate('open');
      writeHomeHint(data.me.isAdmin ? 'admin' : 'member');
    } catch (e) {
      if (e instanceof StudioError && e.status === 401) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
      else {
        setGate('closed');
        writeHomeHint(null);
      }
    }
  }, [pathname, router]);

  useEffect(() => {
    // 直接进日历：本月数据和 /me 同时开始取，不等 /me 回来（页面挂载后接上这个请求）
    if (pathname.startsWith('/admin/calendar')) prefetchMonth(null);
    (async () => {
      if (!(await studioToken())) {
        router.replace(`/login?next=${encodeURIComponent(pathname)}`);
        return;
      }
      await loadMe();
    })();
    // 只在进入工作台时查一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const switchTo = useCallback(
    (orgId: string, next = pathAfterSwitch(pathname)) => {
      writeViewing(orgId);
      setMe(null);
      setGate('checking');
      router.push(next);
      if (next.startsWith('/admin/calendar')) prefetchMonth(null); // 深链接切公司：同样和 /me 并行
      loadMe();
    },
    [loadMe, router, pathname],
  );

  const openFeedback = useCallback(() => setFeedback(true), []);
  const ctx = useMemo<StudioMeContext | null>(
    () => (me ? { ...me, switchTo, openFeedback } : null),
    [me, switchTo, openFeedback],
  );

  const items = me ? visibleItems({ isAdmin: me.me.isAdmin, reviewOnly: Boolean(me.reviewOnly) }) : [];
  const mobileItems = me?.me.isAdmin ? items.filter((i) => !MOBILE_SKIP_FOR_ADMIN.has(i.id)) : items;

  return (
    <MeContext.Provider value={ctx}>
      <div className="min-h-dvh bg-[var(--bg)] text-[var(--ink)] md:flex">
        <aside className="sticky top-0 hidden h-dvh w-[232px] shrink-0 flex-col gap-4 border-r border-[var(--line)] bg-[var(--bg-raised)] px-3 py-5 md:flex">
          <Link href="/admin" className="px-3 text-[17px] font-bold">Fordexa</Link>
          <OrgSelect />
          <nav aria-label="主导航" className="flex flex-1 flex-col gap-0.5">
            {items.filter((i) => i.id !== 'me').map((t) => {
              const on = isActive(pathname, t.href);
              return (
                <Link
                  key={t.id}
                  href={t.href}
                  aria-current={on ? 'page' : undefined}
                  className={`flex h-10 items-center gap-2.5 rounded-xl px-3 text-[15px] ${
                    on ? 'bg-[var(--accent-tint)] font-bold text-[var(--accent)]' : 'text-[var(--ink)] hover:bg-[var(--bg)]'
                  } ${t.who === 'admin' ? 'mt-3' : ''}`}
                >
                  <Icon d={t.icon} />
                  {t.label}
                </Link>
              );
            })}
          </nav>
          <Link href="/ideas" className="px-3 text-[14px] text-[var(--muted)] hover:text-[var(--ink)]">去网站首页</Link>
          {me && (
            <Link
              href="/admin/me"
              aria-current={isActive(pathname, '/admin/me') ? 'page' : undefined}
              className={`flex h-11 items-center gap-2.5 rounded-xl px-3 text-[15px] ${isActive(pathname, '/admin/me') ? 'bg-[var(--accent-tint)] font-bold text-[var(--accent)]' : ''}`}
            >
              <Avatar person={me.me} size={28} />
              <span className="min-w-0 truncate">{me.me.name}</span>
            </Link>
          )}
        </aside>

        <div className="min-w-0 flex-1">
          {gate === 'open' && (
            <div className="sticky top-0 z-10">
              <ViewingBanner />
            </div>
          )}

          <main className="mx-auto max-w-[1440px] px-5 pb-28 pt-4 md:px-6 md:pb-10">
            {gate === 'checking' && <div className="mt-10 h-40 animate-pulse rounded-2xl bg-[var(--row-line)]" />}
            {gate === 'closed' && (
              <div className="mt-16 rounded-2xl bg-[var(--bg-raised)] p-6 text-center">
                <p className="text-[17px] font-bold">这里还没对你开放</p>
                <p className="mt-2 text-[15px] text-[var(--muted)]">你的账号还没加入已开通的公司。联系 Fordexa 开通后再来。</p>
              </div>
            )}
            {gate === 'open' && <div key={me?.viewing?.id ?? 'none'}>{children}</div>}
          </main>
        </div>

        <Toaster />
        <LeaveGuard />
        {gate === 'open' && !feedback && (
          <button
            type="button"
            onClick={openFeedback}
            className="fixed bottom-6 right-6 z-30 hidden h-11 items-center rounded-full bg-[var(--bg-raised)] px-4 text-[14px] font-medium text-[var(--muted)] shadow-[0_4px_14px_rgba(0,0,0,0.12)] hover:text-[var(--ink)] md:flex"
          >
            反馈问题
          </button>
        )}
        <FeedbackSheet open={feedback} onClose={() => setFeedback(false)} />

        <nav
          aria-label="主导航"
          className="fixed inset-x-0 bottom-0 z-20 flex border-t border-[var(--line)] bg-[var(--bg-raised)] px-2 pt-1.5 md:hidden"
          style={{ paddingBottom: 'max(env(safe-area-inset-bottom), 10px)' }}
        >
          {mobileItems.map((t) => {
            const on = isActive(pathname, t.href);
            return (
              <Link
                key={t.id}
                href={t.href}
                aria-current={on ? 'page' : undefined}
                className={`flex flex-1 flex-col items-center gap-0.5 text-xs ${on ? 'font-bold text-[var(--accent)]' : 'font-medium text-[var(--muted)]'}`}
              >
                <span className={`flex h-7 w-14 items-center justify-center rounded-[14px] ${on ? 'bg-[var(--accent-tint)]' : ''}`}>
                  <Icon d={t.icon} />
                </span>
                {t.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </MeContext.Provider>
  );
}
