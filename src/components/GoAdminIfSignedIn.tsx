'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { readHomeHint } from '@/app/admin/home-hint';
import { browserSupabase } from '@/lib/browser-supabase';

/**
 * 首页用：登录着、而且上次进得去 /admin 的人，直接送去 /admin（Shawn 2026-12-02：只用记一个地址）。
 * 只管「从外面进来」的那一次（输网址、书签、邮件里的链接）；在站内点 logo 回首页的不跳，不然首页就再也看不到了。
 */
export default function GoAdminIfSignedIn() {
  const router = useRouter();
  useEffect(() => {
    if (!readHomeHint()) return;
    try {
      if (document.referrer && new URL(document.referrer).origin === window.location.origin) return;
    } catch {
      // referrer 读不了就当是从外面来的
    }
    let off = false;
    void (async () => {
      const sb = await browserSupabase();
      const { data } = (await sb?.auth.getSession()) ?? { data: null };
      if (!off && data?.session) router.replace('/admin');
    })();
    return () => {
      off = true;
    };
  }, [router]);
  return null;
}
