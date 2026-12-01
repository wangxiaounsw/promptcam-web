'use client';

import { useEffect, useRef, useState } from 'react';
import { keepUrls, splitList, type ShowcaseData, type ShowcaseProfile } from '@/lib/studio/showcase';
import { errorText, send, studioFetch, studioHeaders, studioToken } from '../api';
import type { StudioScript } from '../api';
import { useStudioMe } from '../studio-me';
import { showToast } from '../ui';
import { STYLE_NAME, type CoverStyle } from './Cover';
import NotesEditor from './NotesEditor';
import Phone from './Phone';
import { uploadImage, type ImageKind } from './upload';
import YoutubeChannel, { CHANNEL_WIDTH, type ChannelVideo } from './YoutubeChannel';

/**
 * 主页预览：正在看的这家公司做出来是什么样。两种：小红书（竖版，装在 iPhone 17 Pro Max 里）和视频频道（横版）。
 * 左边改名字、简介、头像、背景和笔记封面，右边跟着变；文字停笔一会儿自动保存。
 * 给客户演示「我帮你做之后主页是什么样」，也用来比较不同的封面排在一起的效果。
 *
 * 横版的封面不用上传：拿标题 + 主色 + 风格 + 人物当场排（Cover.tsx）。标题用这家的笔记标题，
 * 一条笔记都没有就用这家口播库里的稿子标题。人物默认是 Fordexa 自己的数字人小夏（占位），签约后换成客户本人。
 * 横版的主色、风格、放不放人物，这一版只记在这台电脑的浏览器里（按公司分开），还没存进数据库。
 */

type Platform = 'xhs' | 'yt';
type YtLook = { color: string; style: CoverStyle | 'mix'; person: boolean };
const DEFAULT_LOOK: YtLook = { color: '#1F5FBF', style: 'mix', person: true };
const SWATCHES = ['#1F5FBF', '#12936B', '#E67D12', '#6A3FA0', '#C8372D', '#14171d'];
const XIAOXIA = ['pointing', 'finger-up', 'thinking', 'arms-crossed'].map((n) => `/showcase/xiaoxia/${n}.png`);
const HEX = /^#[0-9a-f]{6}$/i;

function readLocal<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? { ...fallback, ...(JSON.parse(raw) as object) } as T : fallback;
  } catch {
    return fallback;
  }
}
function writeLocal(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // 无痕模式之类存不了：这一页照样能调，只是下次打开回到默认
  }
}

/** 横版频道按 1280 宽画，整体缩到右栏放得下 */
function useChannelScale(box: React.RefObject<HTMLDivElement | null>, on: boolean): number {
  const [scale, setScale] = useState(0.5);
  useEffect(() => {
    if (!on) return;
    const el = box.current;
    if (!el) return;
    const fit = () => setScale(Math.min(1, el.clientWidth / CHANNEL_WIDTH));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [box, on]);
  return scale;
}

type Draft = Omit<ShowcaseProfile, 'tags' | 'collections'> & { tags: string; collections: string };

const toDraft = (p: ShowcaseProfile): Draft => ({ ...p, tags: p.tags.join('，'), collections: p.collections.join('，') });
const fromDraft = (d: Draft): ShowcaseProfile => ({ ...d, tags: splitList(d.tags), collections: splitList(d.collections) });

const field = 'h-10 w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 text-[15px]';
const label = 'flex flex-col gap-1 text-[13px] font-medium text-[var(--muted)]';

/** 手机整台缩放到放得下：窗口高度减去页头，或窄屏时的宽度 */
function usePhoneScale(box: React.RefObject<HTMLDivElement | null>): number {
  const [scale, setScale] = useState(0.7);
  useEffect(() => {
    const fit = () => {
      const w = box.current?.clientWidth ?? 466;
      setScale(Math.min(1, (window.innerHeight - 150) / 982, w / 466));
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [box]);
  return scale;
}

export default function ShowcasePage() {
  const ctx = useStudioMe();
  const [data, setData] = useState<ShowcaseData | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [uploading, setUploading] = useState<ImageKind | null>(null);
  const dirty = useRef(false);
  const phoneBox = useRef<HTMLDivElement>(null);
  const scale = usePhoneScale(phoneBox);
  const [platform, setPlatform] = useState<Platform>('xhs');
  const [look, setLook] = useState<YtLook>(DEFAULT_LOOK);
  const [scriptTitles, setScriptTitles] = useState<ChannelVideo[]>([]);
  const channelBox = useRef<HTMLDivElement>(null);
  const channelScale = useChannelScale(channelBox, platform === 'yt' && Boolean(data));
  const lookKey = `showcase-yt-${ctx?.viewing?.id ?? 'none'}`;

  useEffect(() => {
    setPlatform(readLocal<{ platform: Platform }>('showcase-platform', { platform: 'xhs' }).platform === 'yt' ? 'yt' : 'xhs');
    const saved = readLocal<YtLook>(lookKey, DEFAULT_LOOK);
    setLook({ ...saved, color: HEX.test(saved.color) ? saved.color : DEFAULT_LOOK.color });
  }, [lookKey]);

  const pickPlatform = (p: Platform) => {
    setPlatform(p);
    writeLocal('showcase-platform', { platform: p });
  };
  const changeLook = (patch: Partial<YtLook>) =>
    setLook((cur) => {
      const next = { ...cur, ...patch };
      writeLocal(lookKey, next);
      return next;
    });

  // 这家一条笔记都没有时，横版用口播库里的稿子标题（比如制作台推过来的那几集）
  useEffect(() => {
    studioFetch<{ scripts: StudioScript[] }>('/api/studio/scripts')
      .then((r) => setScriptTitles(r.scripts.filter((s) => s.title.trim()).slice(0, 24).map((s) => ({ id: s.id, title: s.title, date: '' }))))
      .catch(() => setScriptTitles([]));
  }, []);

  useEffect(() => {
    studioFetch<ShowcaseData>('/api/studio/showcase')
      .then((d) => {
        setData(d);
        setDraft(toDraft(d.profile));
      })
      .catch((e) => showToast(errorText(e)));
  }, []);

  // 停笔 0.8 秒后保存；名字清空时不存，等填上。保存排队发，后改的一定后到
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const latest = useRef<Draft | null>(null);
  latest.current = draft;
  const saveProfile = (d: Draft) => {
    dirty.current = false;
    queue.current = queue.current
      .then(() => studioFetch('/api/studio/showcase', send('PATCH', { profile: fromDraft(d) })))
      .catch((e) => {
        dirty.current = true; // 下次再改时一起重试
        showToast(errorText(e));
      });
  };
  useEffect(() => {
    if (!draft || !dirty.current || !draft.name.trim()) return;
    const t = setTimeout(() => saveProfile(draft), 800);
    return () => clearTimeout(t);
    // saveProfile 只读 ref 和 setter，不用跟着重建
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft]);
  // 离开页面（或切换公司）时，还没存的改动用 keepalive 补存一次
  useEffect(
    () => () => {
      const d = latest.current;
      if (!dirty.current || !d?.name.trim()) return;
      void studioToken().then((token) => {
        if (!token) return;
        void fetch('/api/studio/showcase', {
          method: 'PATCH', keepalive: true,
          headers: { 'Content-Type': 'application/json', ...studioHeaders(token) },
          body: JSON.stringify({ profile: fromDraft(d) }),
        });
      });
    },
    [],
  );

  const edit = (k: keyof Draft, v: string) => {
    dirty.current = true;
    setDraft((d) => (d ? { ...d, [k]: v } : d));
  };

  const upload = async (kind: ImageKind, file: File | undefined) => {
    if (!file) return;
    setUploading(kind);
    try {
      const d = await uploadImage(file, kind);
      setData((prev) => keepUrls(prev, { ...d, profile: prev?.profile ?? d.profile }, { avatar: kind === 'avatar', bg: kind === 'bg' }));
      showToast(kind === 'avatar' ? '头像换好了' : '背景换好了');
    } catch (e) {
      showToast(errorText(e));
    } finally {
      setUploading(null);
    }
  };

  if (!data || !draft) return <div className="mt-10 h-40 animate-pulse rounded-2xl bg-[var(--row-line)]" />;
  const text = (k: keyof Draft, l: string, max?: number) => (
    <label className={label}>{l}<input className={field} value={String(draft[k])} maxLength={max} onChange={(e) => edit(k, e.target.value)} /></label>
  );

  const fromNotes = data.notes.filter((n) => n.title.trim()).map((n) => ({ id: n.id, title: n.title, date: n.date }));
  const videos: ChannelVideo[] = fromNotes.length ? fromNotes : scriptTitles;
  const yt = platform === 'yt';

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1 className="text-[22px] font-bold">主页预览</h1>
        <div role="tablist" aria-label="看哪个平台的样子" className="flex overflow-hidden rounded-xl border-[1.5px] border-[var(--line)] bg-[var(--bg-raised)] text-[14px]">
          {([['xhs', '小红书 · 竖版'], ['yt', '视频频道 · 横版']] as const).map(([id, name]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={platform === id}
              onClick={() => pickPlatform(id)}
              className={`h-10 px-4 ${platform === id ? 'bg-[var(--accent-tint)] font-bold text-[var(--accent)]' : 'text-[var(--muted)]'}`}
            >
              {name}
            </button>
          ))}
        </div>
        <p className="w-full text-[14px] text-[var(--muted)]">
          {ctx?.viewing?.name ?? ''} 的{yt ? '视频频道' : '小红书主页'}做出来是什么样。{yt ? '横版封面是用标题、主色和风格当场排出来的，不用上传。' : '改完自动保存，这家公司的人都能看到。'}
        </p>
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,440px)_1fr]">
        <div className="flex flex-col gap-4">
          <section className="flex flex-col gap-3 rounded-2xl bg-[var(--bg-raised)] p-4">
            <h2 className="text-[17px] font-bold">账号</h2>
            {text('name', '名字', 24)}
            <div className="grid grid-cols-2 gap-3">{text('redId', '小红书号', 16)}{text('ip', 'IP 属地', 16)}</div>
            <div className="grid grid-cols-3 gap-3">{text('follows', '关注', 16)}{text('fans', '粉丝', 16)}{text('likes', '获赞与收藏', 16)}</div>
            <label className={label}>简介（每行一条）
              <textarea className={`${field} h-28 py-2`} value={draft.bio} maxLength={300} onChange={(e) => edit('bio', e.target.value)} />
            </label>
            {text('tags', '标签（逗号隔开）')}
            {text('collections', '合集（逗号隔开）')}
            <label className={label}>手机颜色
              <select className={field} value={draft.frame} onChange={(e) => edit('frame', e.target.value)}>
                <option value="orange">宇宙橙</option><option value="blue">深蓝</option><option value="silver">银色</option>
              </select>
            </label>
            <div className="flex flex-wrap gap-2 pt-1">
              {(['avatar', 'bg'] as const).map((k) => (
                <label key={k} className="flex h-9 cursor-pointer items-center rounded-xl border border-[var(--line)] px-4 text-[14px] font-medium">
                  {uploading === k ? '上传中…' : k === 'avatar' ? '换头像' : '换背景图'}
                  <input type="file" accept="image/*" hidden disabled={uploading !== null} onChange={(e) => upload(k, e.target.files?.[0]).finally(() => (e.target.value = ''))} />
                </label>
              ))}
            </div>
          </section>
          {yt && (
            <section className="flex flex-col gap-3 rounded-2xl bg-[var(--bg-raised)] p-4">
              <h2 className="text-[17px] font-bold">横版封面</h2>
              <div className={label}>主色
                <div className="flex flex-wrap items-center gap-2">
                  {SWATCHES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={`主色 ${c}`}
                      aria-pressed={look.color.toLowerCase() === c.toLowerCase()}
                      onClick={() => changeLook({ color: c })}
                      className={`h-9 w-9 rounded-full border-2 ${look.color.toLowerCase() === c.toLowerCase() ? 'border-[var(--ink)]' : 'border-transparent'}`}
                      style={{ background: c }}
                    />
                  ))}
                  <input type="color" aria-label="自己挑一个主色" value={look.color} onChange={(e) => changeLook({ color: e.target.value })} className="h-9 w-12 cursor-pointer rounded-lg border border-[var(--line)] bg-transparent" />
                </div>
              </div>
              <label className={label}>风格
                <select className={field} value={look.style} onChange={(e) => changeLook({ style: e.target.value as YtLook['style'] })}>
                  {(Object.keys(STYLE_NAME) as (keyof typeof STYLE_NAME)[]).map((k) => <option key={k} value={k}>{STYLE_NAME[k]}</option>)}
                </select>
              </label>
              <label className="flex items-center gap-2 text-[14px]">
                <input type="checkbox" checked={look.person} onChange={(e) => changeLook({ person: e.target.checked })} className="h-4 w-4 accent-[var(--accent)]" />
                封面上放人物（现在是示例人物小夏，签约后换成客户本人）
              </label>
              <p className="text-[13px] leading-[1.6] text-[var(--muted)]">
                标题用的是{fromNotes.length ? '下面这些笔记的标题' : scriptTitles.length ? '这家口播库里的稿子标题' : '下面笔记的标题（现在还没有）'}。
                主色、风格这几项暂时只记在这台电脑上。
              </p>
            </section>
          )}
          <NotesEditor
            notes={data.notes}
            onData={(d) => setData((prev) => keepUrls(prev, { ...d, profile: prev?.profile ?? d.profile }, { avatar: false, bg: false }))}
            onNotes={(notes) => setData((prev) => (prev ? { ...prev, notes } : prev))}
          />
        </div>
        {yt ? (
          <div ref={channelBox} className="flex min-w-0 flex-col gap-3 lg:sticky lg:top-24">
            <YoutubeChannel
              profile={fromDraft(draft)}
              avatarUrl={data.avatarUrl}
              bgUrl={data.bgUrl}
              videos={videos}
              color={look.color}
              style={look.style}
              people={look.person ? XIAOXIA : []}
              scale={channelScale}
            />
            <p className="text-[12px] text-[var(--muted)]">预览示意，不是任何视频平台的官方页面。封面上的人物是示例。</p>
          </div>
        ) : (
          <div ref={phoneBox} className="flex flex-col items-center gap-3 lg:sticky lg:top-24">
            <Phone profile={fromDraft(draft)} avatarUrl={data.avatarUrl} bgUrl={data.bgUrl} notes={data.notes} scale={scale} />
            <p className="text-[12px] text-[var(--muted)]">预览示意，非小红书官方页面</p>
          </div>
        )}
      </div>
    </div>
  );
}
