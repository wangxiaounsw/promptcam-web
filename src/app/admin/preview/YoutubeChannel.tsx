'use client';

import { useEffect, useRef, useState } from 'react';
import type { ShowcaseProfile } from '@/lib/studio/showcase';
import Cover, { styleAt, type CoverStyle } from './Cover';

/**
 * 视频频道主页的样子（横版）：频道头 + 四个标签（视频 / Shorts / 播放列表 / 帖子），标签能点。只负责画，不取数据。
 * 内容比一屏高时在框里自己滚（外面那一栏是吸顶的，不滚就看不到下面）。
 * 版式照着真实的频道页：顶栏（搜索居中）、宽横幅、大头像、名字和一行数字、视频 / Shorts / 播放列表 / 帖子、四列封面带时长。
 * 按 1280 宽设计，外面整体缩放到放得下。不放任何平台的 logo 或字标，顶栏上标着「效果预览」。
 */
export const CHANNEL_WIDTH = 1280;

/** image：上传好的横版封面；没有就拿标题当场排（Cover.tsx） */
export type ChannelVideo = { id: string; title: string; date: string; image?: string };
type Tab = 'videos' | 'shorts' | 'playlists' | 'posts';
const TABS: [Tab, string][] = [['videos', '视频'], ['shorts', 'Shorts'], ['playlists', '播放列表'], ['posts', '帖子']];

type Props = {
  profile: ShowcaseProfile;
  avatarUrl: string | null;
  bgUrl: string | null;
  videos: ChannelVideo[];
  /** 竖版短视频：小红书那边的竖版封面，同一批 */
  shorts: ChannelVideo[];
  color: string;
  style: CoverStyle | 'mix';
  /** 人物图一组，按位置轮着用；空数组 = 不放人物 */
  people: string[];
  scale: number;
};

const handle = (name: string) => `@${name.replace(/\s+/g, '') || 'channel'}`;
/** 封面右下角的时长：从标题算一个固定的数（3 到 8 分钟），同一个标题每次都一样 */
function duration(title: string): string {
  const n = [...title].length;
  return `${3 + (n % 6)}:${String((n * 7) % 60).padStart(2, '0')}`;
}

export default function YoutubeChannel({ profile: p, avatarUrl, bgUrl, videos, shorts, color, style, people, scale }: Props) {
  const [tab, setTab] = useState<Tab>('videos');
  const bio = p.bio.split('\n').filter(Boolean)[0] ?? '';
  // 订阅者用「粉丝」那个数；是 0 或没填就不显示
  const subscribers = p.fans.trim() && p.fans.trim() !== '0' ? p.fans.trim() : '';
  /** 一张封面：有传好的图用图，没有就拿标题当场排 */
  const shot = (v: ChannelVideo, i: number, total: number, vertical: boolean) => {
    if (v.image) {
      // eslint-disable-next-line @next/next/no-img-element -- signed storage links, no image optimisation
      return <img src={v.image} alt="" loading="lazy" className={`block w-full object-cover ${vertical ? '' : 'rounded-xl'}`} style={{ aspectRatio: vertical ? '3 / 4' : '16 / 9' }} />;
    }
    const st = styleAt(style, i);
    const person = (st === 'person' || st === 'split' || st === 'night') && people.length ? people[i % people.length] : null;
    return <Cover vertical={vertical} title={v.title} kicker={`第 ${total - i} 期`} brand={p.name} color={color} style={st} person={person} />;
  };
  // 缩放不改变占位高度：量出原始高度，外层按缩放后的高度留位置
  const inner = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const el = inner.current;
    if (!el) return;
    const measure = () => setHeight(el.offsetHeight);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div className="rounded-2xl" style={{ width: CHANNEL_WIDTH * scale, maxHeight: 'calc(100dvh - 150px)', overflowY: 'auto', overflowX: 'hidden' }}>
    <div style={{ width: CHANNEL_WIDTH * scale, height: height ? height * scale : undefined, overflow: 'hidden' }}>
      <div
        ref={inner}
        aria-label={`${p.name} 的视频频道主页预览`}
        style={{ width: CHANNEL_WIDTH, transform: `scale(${scale})`, transformOrigin: 'top left' }}
        className="overflow-hidden rounded-2xl border border-[var(--line)] bg-white text-[#0f0f0f]"
      >
        <div className="flex h-14 items-center gap-4 px-6">
          <span aria-hidden="true" className="flex items-center gap-3">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#0f0f0f" strokeWidth="1.8" strokeLinecap="round"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
            <span className="flex h-6 w-9 items-center justify-center rounded-md bg-[#0f0f0f]">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="#ffffff"><path d="M8 5v14l11-7z" /></svg>
            </span>
          </span>
          <span className="rounded-md border-[1.5px] border-[#9a4b00] px-2 py-0.5 text-[12px] font-bold text-[#9a4b00]">效果预览，不是真实频道</span>
          <span className="flex-1" />
          <span aria-hidden="true" className="flex w-[520px] items-center">
            <span className="h-10 flex-1 rounded-l-full border border-[#d3d3d3] px-4 text-[15px] leading-10 text-[#909090]">搜索</span>
            <span className="flex h-10 w-16 items-center justify-center rounded-r-full border border-l-0 border-[#d3d3d3] bg-[#f8f8f8]">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#0f0f0f" strokeWidth="1.8" strokeLinecap="round"><path d="M11 4a7 7 0 110 14 7 7 0 010-14zM20 20l-4-4" /></svg>
            </span>
            <span className="ml-3 flex h-10 w-10 items-center justify-center rounded-full bg-[#f2f2f2]">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#0f0f0f" strokeWidth="1.8" strokeLinecap="round"><path d="M12 4a3 3 0 013 3v5a3 3 0 01-6 0V7a3 3 0 013-3zM6 11a6 6 0 0012 0M12 17v3" /></svg>
            </span>
          </span>
          <span className="flex-1" />
          <span aria-hidden="true" className="flex items-center gap-4">
            <span className="rounded-full bg-[#f2f2f2] px-4 py-2 text-[14px] font-medium">＋ 创建</span>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#0f0f0f" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M6 17V11a6 6 0 1112 0v6l1.5 2h-15zM10 21h4" /></svg>
            <span className="h-8 w-8 rounded-full bg-cover bg-center" style={avatarUrl ? { backgroundImage: `url(${JSON.stringify(avatarUrl)})` } : { background: color }} />
          </span>
        </div>

        <div className="px-12 pt-1">
          {/* 频道横幅：真实页面大约 6.2 : 1，圆角 */}
          <div
            className="rounded-2xl bg-cover bg-center"
            style={{ aspectRatio: '6.2 / 1', ...(bgUrl ? { backgroundImage: `url(${JSON.stringify(bgUrl)})` } : { background: `linear-gradient(120deg, ${color}, color-mix(in srgb, ${color} 55%, #14171d))` }) }}
          />
          <div className="flex items-start gap-6 pb-1 pt-5">
            <div
              className="flex h-[160px] w-[160px] shrink-0 items-center justify-center rounded-full bg-cover bg-center text-[60px] font-bold text-white"
              style={avatarUrl ? { backgroundImage: `url(${JSON.stringify(avatarUrl)})` } : { background: color }}
            >
              {avatarUrl ? '' : [...p.name][0]}
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-2 pt-1">
              <strong className="text-[36px] font-extrabold leading-tight">{p.name}</strong>
              <span className="text-[14px] text-[#606060]">
                <b className="font-medium text-[#0f0f0f]">{handle(p.name)}</b>
                {subscribers && ` • ${subscribers}位订阅者`} • {videos.length} 个视频
              </span>
              {bio && <span className="truncate text-[14px] text-[#606060]">{bio} <b className="font-medium text-[#0f0f0f]">…更多</b></span>}
              <span className="mt-1 flex gap-2">
                <span className="rounded-full bg-[#0f0f0f] px-4 py-2 text-[14px] font-medium text-white">订阅</span>
              </span>
            </div>
          </div>
        </div>
        <div role="tablist" className="mt-3 flex items-end gap-8 border-b border-[#e5e5e5] px-12 text-[16px] font-medium text-[#606060]">
          {TABS.map(([id, name]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`border-b-[3px] px-1 pb-3 ${tab === id ? 'border-[#0f0f0f] text-[#0f0f0f]' : 'border-transparent hover:text-[#0f0f0f]'}`}
            >
              {name}
            </button>
          ))}
          <svg aria-hidden="true" className="mb-3" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#606060" strokeWidth="1.8" strokeLinecap="round"><path d="M11 4a7 7 0 110 14 7 7 0 010-14zM20 20l-4-4" /></svg>
        </div>

        {tab === 'shorts' && (
          <div className="grid grid-cols-5 gap-x-4 gap-y-8 px-12 pb-10 pt-6">
            {shorts.length === 0 && <p className="col-span-5 py-10 text-center text-[15px] text-[#606060]">还没有竖版封面。在「小红书 · 竖版」那边上传，这里就会出现。</p>}
            {shorts.map((v, i) => (
              <div key={v.id} className="flex flex-col gap-2">
                <div className="overflow-hidden rounded-xl">{shot(v, i, shorts.length, true)}</div>
                <span className="line-clamp-2 text-[15px] font-semibold leading-snug">{v.title}</span>
              </div>
            ))}
          </div>
        )}

        {tab === 'playlists' && (
          <div className="px-12 pb-10 pt-6">
            <div className="mb-5 flex items-center gap-3 text-[14px] font-medium">
              <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#0f0f0f" strokeWidth="1.8" strokeLinecap="round"><path d="M4 7h16M4 12h11M4 17h6" /></svg>
              排序方式
            </div>
            <div className="grid grid-cols-4 gap-x-4 gap-y-8">
              {([[`${p.name} Shorts`, shorts, true], [p.name, videos, false]] as const).filter(([, list]) => list.length > 0).map(([name, list, vertical]) => (
                <div key={name} className="flex flex-col gap-2">
                  <div className="relative pt-2">
                    <span aria-hidden="true" className="absolute inset-x-3 top-0 h-3 rounded-t-xl bg-[#c9c9c9]" />
                    <div className="relative flex aspect-video items-center justify-center overflow-hidden rounded-xl bg-[#1f2329]">
                      {vertical ? <div className="h-full" style={{ aspectRatio: '3 / 4' }}>{shot(list[0], 0, list.length, true)}</div> : <div className="w-full">{shot(list[0], 0, list.length, false)}</div>}
                      <span className="absolute bottom-1.5 right-1.5 flex items-center gap-1 rounded bg-black/80 px-1.5 py-0.5 text-[12px] font-medium text-white">
                        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round"><path d="M4 7h12M4 12h12M4 17h7M17 14l4 2.5-4 2.5z" /></svg>
                        {list.length} 个视频
                      </span>
                    </div>
                  </div>
                  <span className="text-[16px] font-semibold leading-snug">{name}</span>
                  <span className="text-[13px] leading-relaxed text-[#606060]">播放列表<br />公开<br /><b className="font-medium">查看完整播放列表</b></span>
                </div>
              ))}
              {shorts.length + videos.length === 0 && <p className="col-span-4 py-10 text-center text-[15px] text-[#606060]">有了视频以后，这里会自动分成短视频和长视频两个列表。</p>}
            </div>
          </div>
        )}

        {tab === 'posts' && (
          <div className="flex flex-col gap-6 px-12 pb-14 pt-6">
            <div className="flex items-center gap-4 rounded-2xl bg-[#def1ff] px-5 py-4">
              <svg aria-hidden="true" width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#0f0f0f" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M9 11a3 3 0 100-6 3 3 0 000 6zM3 19c.6-3 3-4.5 6-4.5s5.400 1.500 6 4.500M16 5.500a3 3 0 010 5.500M17.500 14.800c2 .5 3.200 2 3.500 4.200" /></svg>
              <span className="flex flex-col text-[14px]"><b className="font-semibold">与社区建立联系</b>一个供观看者与你及其他观众展开讨论的新空间。</span>
            </div>
            <div className="flex w-[860px] flex-col gap-5 rounded-2xl border border-[#d9d9d9] p-6">
              <div className="flex items-center gap-4">
                <span className="h-11 w-11 rounded-full bg-cover bg-center" style={avatarUrl ? { backgroundImage: `url(${JSON.stringify(avatarUrl)})` } : { background: color }} />
                <b className="text-[15px] font-semibold">{p.name}</b>
                <span className="flex-1" />
                <span className="text-[14px] text-[#606060]">公开范围：&nbsp;&nbsp;公开</span>
              </div>
              <span className="text-[16px] text-[#606060]">分享你的下一个视频内容，让观众先睹为快</span>
              <div className="flex gap-9 text-[15px] font-medium">
                {['图片', '图片投票', '文字投票', '知识问答', '视频'].map((t) => (
                  <span key={t} className="flex items-center gap-2"><span aria-hidden="true" className="h-5 w-5 rounded-[5px] border-2 border-[#0f0f0f]" />{t}</span>
                ))}
              </div>
              <span className="self-end rounded-full bg-[#f2f2f2] px-6 py-2.5 text-[15px] font-medium text-[#909090]">发布</span>
            </div>
            <div className="flex w-[860px] gap-16 border-b border-[#d9d9d9] px-10 text-[15px] font-medium text-[#606060]">
              <span className="border-b-2 border-[#0f0f0f] pb-3 text-[#0f0f0f]">已发布</span><span className="pb-3">已定时</span><span className="pb-3">已归档</span>
            </div>
            <div className="flex w-[860px] flex-col items-center gap-3 py-6">
              <span className="flex h-20 w-20 items-center justify-center rounded-full bg-[#f2f2f2]">
                <svg aria-hidden="true" width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="#0f0f0f" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5H6a1 1 0 00-1 1v12a1 1 0 001 1h12a1 1 0 001-1v-6M17.500 4.500l2 2L12 14l-3 1 1-3z" /></svg>
              </span>
              <b className="text-[20px] font-medium">发布帖子</b>
              <span className="text-[14px]">你发布的帖子会显示在这里，整个社区都能看到</span>
            </div>
          </div>
        )}

        {tab === 'videos' && (
        <div className="grid grid-cols-4 gap-x-4 gap-y-8 px-12 pb-10 pt-6">
          {videos.length === 0 && <p className="col-span-4 py-10 text-center text-[15px] text-[#606060]">还没有内容。先在左边加几个标题，就会出现在这里。</p>}
          {videos.map((v, i) => {
            return (
              <div key={v.id} className="flex flex-col gap-3">
                <div className="relative">
                  {shot(v, i, videos.length, false)}
                  <span className="absolute bottom-1.5 right-1.5 rounded bg-black/80 px-1.5 py-0.5 text-[12px] font-medium text-white">{duration(v.title)}</span>
                </div>
                <div className="flex items-start gap-2">
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="line-clamp-2 text-[16px] font-semibold leading-snug">{v.title}</span>
                    {v.date && <span className="text-[14px] text-[#606060]">{v.date}</span>}
                  </div>
                  <svg aria-hidden="true" className="mt-0.5 shrink-0" width="18" height="18" viewBox="0 0 24 24" fill="#0f0f0f"><circle cx="12" cy="5" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="12" cy="19" r="1.8" /></svg>
                </div>
              </div>
            );
          })}
        </div>
        )}
      </div>
    </div>
    </div>
  );
}
