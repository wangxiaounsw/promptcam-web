'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { errorText, send, studioFetch, type StudioScript } from './api';
import { showToast } from './ui';

export type ScriptPatch = Partial<Pick<StudioScript, 'title' | 'body' | 'status' | 'record_by'>>;

/** 我的稿子 + 改一条。改的时候先在本地换掉（不可变地），失败再拉一次对齐 */
export function useScripts() {
  const [scripts, setScripts] = useState<StudioScript[] | null>(null);
  const [today, setToday] = useState<string | null>(null);
  const [industry, setIndustry] = useState<string | null>(null);

  // 第一次就没读出来：页面换成一句话 + 再试一次。已经有内容时读失败：内容留着，只提示一句
  const [failed, setFailed] = useState(false);
  const loaded = useRef(false);

  const reload = useCallback(async () => {
    setFailed(false);
    try {
      const data = await studioFetch<{ scripts: StudioScript[]; today: string; industry: string | null }>('/api/studio/scripts');
      loaded.current = true;
      setScripts(data.scripts);
      setToday(data.today);
      setIndustry(data.industry ?? null);
    } catch {
      if (loaded.current) showToast('没读到最新的，显示的还是刚才的');
      else setFailed(true);
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  const patch = useCallback(
    async (id: string, change: ScriptPatch) => {
      setScripts((list) => list?.map((s) => (s.id === id ? { ...s, ...change } : s)) ?? null);
      try {
        await studioFetch('/api/studio/scripts', send('PATCH', { id, ...change }));
      } catch (e) {
        showToast(errorText(e));
        reload();
      }
    },
    [reload],
  );

  /**
   * 撤销「标为已录」。只把进度写回点之前的那一档，数据库会顺带把状态改回待录；
   * 如果只改状态，数据库一律把进度放到「定稿」，原来是草稿、修改中的就回不去了。
   */
  const undoRecorded = useCallback(
    async (before: StudioScript) => {
      try {
        const early = before.kind !== 'image' && ['draft', 'refining', 'final'].includes(before.stage);
        if (early) await studioFetch(`/api/studio/posts/${before.id}`, send('PATCH', { edit: { stage: before.stage } }));
        else await studioFetch('/api/studio/scripts', send('PATCH', { id: before.id, status: 'ready' }));
        showToast('已撤销');
      } catch {
        showToast('没撤销成，再试一次', { label: '再试', run: () => void undoRecorded(before) });
      }
      // 以库里为准重新读，不在本地硬改
      await reload();
    },
    [reload],
  );

  /** 标为已录：存成功了才提示，提示里带「撤销」 */
  const markRecorded = useCallback(
    async (s: StudioScript) => {
      try {
        await studioFetch('/api/studio/scripts', send('PATCH', { id: s.id, status: 'recorded' }));
      } catch {
        showToast('没存上，再点一次「标为已录」');
        return;
      }
      await reload();
      showToast('已标为已录', { label: '撤销', run: () => void undoRecorded(s) });
    },
    [reload, undoRecorded],
  );

  return { scripts, today, industry, failed, reload, patch, markRecorded };
}

/** 电脑宽度（≥1024）下口播库是左右两栏 */
export function useIsDesktop(): boolean {
  const [desktop, setDesktop] = useState(false);
  useEffect(() => {
    const q = window.matchMedia('(min-width: 1024px)');
    const update = () => setDesktop(q.matches);
    update();
    q.addEventListener('change', update);
    return () => q.removeEventListener('change', update);
  }, []);
  return desktop;
}
