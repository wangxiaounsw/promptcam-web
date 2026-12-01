'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { readHomeHint } from './home-hint';
import { visibleItems } from './StudioShell';
import { useStudioMe } from './studio-me';

/**
 * /admin 本身不放内容，只负责把人送到他的第一站：
 * 管理员去「管理」（待处理的申请、客户来稿都在那）；其他人去菜单的第一项（代写客户是审稿，其余是日历）。
 * 管理员不等服务端回话：这台浏览器上次是管理员就直接去（home-hint），省掉一次来回。
 */
export default function AdminHome() {
  const me = useStudioMe();
  const router = useRouter();
  useEffect(() => {
    router.prefetch('/admin/manage');
    if (readHomeHint() === 'admin') router.replace('/admin/manage');
  }, [router]);
  useEffect(() => {
    if (!me) return;
    const first = me.me.isAdmin ? '/admin/manage' : visibleItems({ isAdmin: false, reviewOnly: Boolean(me.reviewOnly) })[0].href;
    router.replace(first);
  }, [me, router]);
  return <div className="mt-10 h-40 animate-pulse rounded-2xl bg-[var(--row-line)]" />;
}
