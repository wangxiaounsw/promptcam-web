'use client';

import { useEffect, useRef, useState } from 'react';
import { DEFAULT_LOOK, cleanLook, keepUrls, splitList, type ShowcaseData, type ShowcaseLook, type ShowcaseProfile } from '@/lib/studio/showcase';
import { errorText, send, studioFetch, studioHeaders, studioToken } from '../api';
import type { StudioScript } from '../api';
import { useStudioMe } from '../studio-me';
import { LoadFailed, showToast } from '../ui';
import Cover, { COVER_STYLES, STYLE_NAME } from './Cover';
import NotesEditor from './NotesEditor';
import Phone from './Phone';
import SocialProfile, { type SocialKind } from './SocialProfile';
import { uploadImage, type ImageKind } from './upload';
import YoutubeChannel, { CHANNEL_WIDTH, type ChannelVideo } from './YoutubeChannel';

/**
 * 主页预览：正在看的这家公司做出来是什么样。两种：小红书（竖版，装在 iPhone 17 Pro Max 里）和视频频道（横版）。
 * 左边改名字、简介、头像、背景和笔记封面，右边跟着变；文字停笔一会儿自动保存。
 * 给客户演示「我帮你做之后主页是什么样」，也用来比较不同的封面排在一起的效果。
 *
 * 封面可以不上传：拿标题 + 主色 + 风格 + 人物当场排（Cover.tsx）。横版一直是排出来的；
 * 竖版在这家一张封面都没上传时也排出来，上传了就用上传的。标题用这家的笔记标题，
 * 一条笔记都没有就用这家口播库里的稿子标题。人物默认是 Fordexa 自己的数字人小夏（占位），签约后换成客户本人。
 * 主色、风格、放不放人物和主页文字一样，存在正在看的这家公司名下（xhs_showcases.look），这家公司的人打开看到的是同一份。
 */

type Platform = 'xhs' | 'yt' | SocialKind;
const PLATFORMS: readonly (readonly [Platform, string])[] = [['xhs', '小红书'], ['ig', 'Instagram'], ['tt', 'TikTok'], ['yt', '视频频道 · 横版']];
const PLATFORM_NAME: Record<Platform, string> = { xhs: '小红书主页', ig: 'Instagram 主页', tt: 'TikTok 主页', yt: '视频频道' };
type Saving = 'idle' | 'saving' | 'saved' | 'failed';
/** 一屏放几张封面才看得出账号的样子 */
const FULL_PAGE = 8;
const SWATCHES = ['#1F5FBF', '#12936B', '#E67D12', '#6A3FA0', '#C8372D', '#14171d'];
const XIAOXIA = ['pointing', 'finger-up', 'thinking', 'arms-crossed'].map((n) => `/showcase/xiaoxia/${n}.png`);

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
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  const dirty = useRef(false);
  const phoneBox = useRef<HTMLDivElement>(null);
  const scale = usePhoneScale(phoneBox);
  const [platform, setPlatform] = useState<Platform>('xhs');
  const [look, setLook] = useState<ShowcaseLook>(DEFAULT_LOOK);
  const [saving, setSaving] = useState<Saving>('idle');
  const [scriptTitles, setScriptTitles] = useState<ChannelVideo[]>([]);
  const channelBox = useRef<HTMLDivElement>(null);
  const channelScale = useChannelScale(channelBox, platform === 'yt' && Boolean(data));
  const lookKey = `showcase-yt-${ctx?.viewing?.id ?? 'none'}`;

  useEffect(() => {
    const saved = readLocal<{ platform: Platform }>('showcase-platform', { platform: 'xhs' }).platform;
    setPlatform(PLATFORMS.some(([id]) => id === saved) ? saved : 'xhs');
  }, []);

  const pickPlatform = (p: Platform) => {
    setPlatform(p);
    writeLocal('showcase-platform', { platform: p });
  };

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
        if (d.look) {
          setLook(d.look);
          return;
        }
        // 这家还没存过封面设置：之前只记在这台电脑上的那份（上一版）搬进数据库
        const old = window.localStorage.getItem(lookKey);
        if (old) {
          const moved = cleanLook(readLocal(lookKey, DEFAULT_LOOK));
          setLook(moved);
          save({ look: moved });
        }
      })
      .catch(() => setFailed(true));
  }, [tries]);

  // 停笔 0.8 秒后保存；名字清空时不存，等填上。保存排队发，后改的一定后到
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const latest = useRef<Draft | null>(null);
  latest.current = draft;
  const pending = useRef(0);
  const save = (body: { profile?: ShowcaseProfile; look?: ShowcaseLook }, onFail?: () => void) => {
    pending.current += 1;
    setSaving('saving');
    queue.current = queue.current
      .then(() => studioFetch('/api/studio/showcase', send('PATCH', body)))
      .then(() => {
        pending.current -= 1;
        if (pending.current === 0) setSaving('saved');
      })
      .catch((e) => {
        pending.current -= 1;
        setSaving('failed');
        onFail?.();
        showToast(errorText(e));
      });
  };
  const saveProfile = (d: Draft) => {
    dirty.current = false;
    save({ profile: fromDraft(d) }, () => {
      dirty.current = true; // 下次再改时一起重试
    });
  };
  // 封面设置：点一下就存（拖颜色时等手停下来）
  const lookTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const changeLook = (patch: Partial<ShowcaseLook>) => {
    const next = { ...look, ...patch };
    setLook(next);
    if (lookTimer.current) clearTimeout(lookTimer.current);
    lookTimer.current = setTimeout(() => save({ look: next }), patch.color ? 500 : 0);
  };
  useEffect(() => {
    if (!draft || !dirty.current || !draft.name.trim()) return;
    const t = setTimeout(() => saveProfile(draft), 800);
    return () => clearTimeout(t);
    // saveProfile 只读 ref 和 setter，不用跟着重建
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

  if ((!data || !draft) && failed) return <LoadFailed className="mt-10" onRetry={() => { setFailed(false); setTries((n) => n + 1); }} />;
  if (!data || !draft) return <div className="mt-10 h-40 animate-pulse rounded-2xl bg-[var(--row-line)]" />;
  const text = (k: keyof Draft, l: string, max?: number) => (
    <label className={label}>{l}<input className={field} value={String(draft[k])} maxLength={max} onChange={(e) => edit(k, e.target.value)} /></label>
  );

  // 竖版封面给手机那边，横版封面给视频频道那边（横版是制作台批量传上来的）
  const tall = data.notes.filter((n) => !n.wide);
  const wide = data.notes.filter((n) => n.wide);
  const fromNotes = tall.filter((n) => n.title.trim()).map((n) => ({ id: n.id, title: n.title, date: n.date }));
  // 笔记不够一屏（8 条）时，用这家口播库里的稿子标题补上 —— 两三张封面看不出一个账号的样子
  const have = new Set(fromNotes.map((n) => n.title.trim()));
  const extra = scriptTitles.filter((s) => !have.has(s.title.trim())).slice(0, Math.max(0, FULL_PAGE - tall.length));
  // 有传好的横版封面就用它们；没有才拿标题排
  const videos: ChannelVideo[] = wide.length ? wide.map((n) => ({ id: n.id, title: n.title, date: n.date, image: n.url })) : [...fromNotes, ...extra];
  const yt = platform === 'yt';
  /** 竖版上传的封面不够一屏：剩下的拿稿子标题当场排 */
  const generated = !yt && extra.length > 0;
  const sample = videos[0]?.title || '标题会排在这里，两三行最好看';

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1 className="text-[22px] font-bold">主页预览</h1>
        <div role="tablist" aria-label="看哪个平台的样子" className="flex overflow-hidden rounded-xl border-[1.5px] border-[var(--line)] bg-[var(--bg-raised)] text-[14px]">
          {PLATFORMS.map(([id, name]) => (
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
          {ctx?.viewing?.name ?? ''} 的{PLATFORM_NAME[platform]}做出来是什么样。改完自动保存在 {ctx?.viewing?.name ?? '这家公司'} 名下，这家公司的人打开看到的是同一份。
          <span role="status" className={`ml-2 font-semibold ${saving === 'failed' ? 'text-[var(--record)]' : 'text-[var(--accent)]'}`}>
            {saving === 'saving' ? '保存中…' : saving === 'saved' ? '✓ 已保存' : saving === 'failed' ? '没存上，再改一下会重试' : ''}
          </span>
        </p>
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,440px)_1fr]">
        <div className="flex flex-col gap-4">
          <section className="flex flex-col gap-3 rounded-2xl bg-[var(--bg-raised)] p-4">
            <h2 className="text-[17px] font-bold">账号</h2>
            {text('name', '名字', 24)}
            <div className="grid grid-cols-2 gap-3">{text('redId', '账号（小红书号 / 用户名）', 16)}{text('ip', 'IP 属地', 16)}</div>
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
          {yt && wide.length > 0 && (
            <p className="rounded-2xl bg-[var(--bg-raised)] p-4 text-[14px] leading-[1.6] text-[var(--muted)]">
              右边是传好的 {wide.length} 张横版封面（制作台批量出图上传的），所以不用下面的风格设置。要换封面，在制作台改了标题重新上传。
            </p>
          )}
          {((yt && wide.length === 0) || generated) && (
            <section className="flex flex-col gap-3 rounded-2xl bg-[var(--bg-raised)] p-4">
              <h2 className="text-[17px] font-bold">{yt ? '横版封面' : '竖版封面'}</h2>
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
              <div className={label}>风格（{COVER_STYLES.length} 种，点一个整页都换；「混排」是轮着用）
                <div className={`grid gap-2 ${yt ? 'grid-cols-3' : 'grid-cols-4'}`}>
                  {(['mix', ...COVER_STYLES] as const).map((k, i) => (
                    <button
                      key={k}
                      type="button"
                      aria-pressed={look.style === k}
                      onClick={() => changeLook({ style: k })}
                      className={`flex flex-col gap-1 overflow-hidden rounded-xl border-2 p-1 text-left ${look.style === k ? 'border-[var(--accent)]' : 'border-[var(--line)]'}`}
                    >
                      {k === 'mix' ? (
                        <span className="grid w-full place-items-center rounded-lg bg-[var(--bg)] text-[13px] font-bold text-[var(--ink)]" style={{ aspectRatio: yt ? '16 / 9' : '3 / 4' }}>轮着用</span>
                      ) : (
                        <Cover vertical={!yt} title={sample} kicker={`第 ${i} 期`} brand={draft.name} color={look.color} style={k} person={look.person ? XIAOXIA[i % XIAOXIA.length] : null} />
                      )}
                      <span className="truncate px-1 text-[12px] text-[var(--ink)]">{STYLE_NAME[k]}</span>
                    </button>
                  ))}
                </div>
              </div>
              <label className="flex items-center gap-2 text-[14px]">
                <input type="checkbox" checked={look.person} onChange={(e) => changeLook({ person: e.target.checked })} className="h-4 w-4 accent-[var(--accent)]" />
                封面上放人物（现在是示例人物小夏，签约后换成客户本人）
              </label>
              <p className="text-[13px] leading-[1.6] text-[var(--muted)]">
                封面是用标题、主色和风格当场排出来的，不用上传。标题先用下面笔记的标题，不够 {FULL_PAGE} 条时用这家口播库里的稿子标题补上。
                {!yt && '竖版里你上传的真封面排在前面，排出来的跟在后面。'}
              </p>
            </section>
          )}
          <NotesEditor
            notes={tall}
            onData={(d) => setData((prev) => keepUrls(prev, { ...d, profile: prev?.profile ?? d.profile }, { avatar: false, bg: false }))}
            onNotes={(notes) => setData((prev) => (prev ? { ...prev, notes: [...notes, ...prev.notes.filter((n) => n.wide)] } : prev))}
          />
        </div>
        {yt ? (
          <div ref={channelBox} className="flex min-w-0 flex-col gap-3 lg:sticky lg:top-24">
            <YoutubeChannel
              profile={fromDraft(draft)}
              avatarUrl={data.avatarUrl}
              bgUrl={data.bgUrl}
              videos={videos}
              shorts={[...tall.map((n) => ({ id: n.id, title: n.title, date: n.date, image: n.url })), ...extra]}
              color={look.color}
              style={look.style}
              people={look.person ? XIAOXIA : []}
              scale={channelScale}
            />
            <p className="text-[12px] text-[var(--muted)]">预览示意，不是任何视频平台的官方页面。封面上的人物是示例。</p>
          </div>
        ) : platform === 'ig' || platform === 'tt' ? (
          <div ref={phoneBox} className="flex flex-col items-center gap-3 lg:sticky lg:top-24">
            <SocialProfile kind={platform} profile={fromDraft(draft)} avatarUrl={data.avatarUrl} notes={tall} drafts={extra} look={look} people={look.person ? XIAOXIA : []} scale={Math.min(1, scale * 1.15)} />
            <p className="max-w-[420px] text-center text-[12px] text-[var(--muted)]">预览示意，不是 {platform === 'ig' ? 'Instagram' : 'TikTok'} 的官方页面。格子按真实比例（3:4）画；点一张封面，看它发出去的样子和会被裁掉、盖住的位置。</p>
          </div>
        ) : (
          <div ref={phoneBox} className="flex flex-col items-center gap-3 lg:sticky lg:top-24">
            <Phone profile={fromDraft(draft)} avatarUrl={data.avatarUrl} bgUrl={data.bgUrl} notes={tall} scale={scale} drafts={extra} look={look} people={look.person ? XIAOXIA : []} />
            <p className="text-[12px] text-[var(--muted)]">预览示意，非小红书官方页面{generated ? '。封面是排出来的示例，人物是示例。' : ''}</p>
          </div>
        )}
      </div>
    </div>
  );
}
