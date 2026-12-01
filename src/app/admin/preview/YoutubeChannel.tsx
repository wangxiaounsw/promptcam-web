'use client';

import { useEffect, useRef, useState } from 'react';
import type { ShowcaseProfile } from '@/lib/studio/showcase';
import Cover, { styleAt, type CoverStyle } from './Cover';

/**
 * 视频频道主页的样子（横版）：频道头 + 一墙 16:9 封面。只负责画，不取数据。
 * 版式照着真实的频道页：顶栏（搜索居中）、宽横幅、大头像、名字和一行数字、视频 / Shorts / 播放列表 / 帖子、四列封面带时长。
 * 按 1280 宽设计，外面整体缩放到放得下。不放任何平台的 logo 或字标，顶栏上标着「效果预览」。
 */
export const CHANNEL_WIDTH = 1280;

/** image：上传好的横版封面；没有就拿标题当场排（Cover.tsx） */
export type ChannelVideo = { id: string; title: string; date: string; image?: string };

type Props = {
  profile: ShowcaseProfile;
  avatarUrl: string | null;
  bgUrl: string | null;
  videos: ChannelVideo[];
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

export default function YoutubeChannel({ profile: p, avatarUrl, bgUrl, videos, color, style, people, scale }: Props) {
  const bio = p.bio.split('\n').filter(Boolean)[0] ?? '';
  // 订阅者用「粉丝」那个数；是 0 或没填就不显示
  const subscribers = p.fans.trim() && p.fans.trim() !== '0' ? p.fans.trim() : '';
  let personCount = 0;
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
    <div style={{ width: CHANNEL_WIDTH * scale, height: height ? height * scale : undefined, overflow: 'hidden' }}>
      <div
        ref={inner}
        role="img"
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
        <div className="mt-3 flex items-end gap-8 border-b border-[#e5e5e5] px-12 text-[16px] font-medium text-[#606060]">
          <span className="border-b-[3px] border-[#0f0f0f] px-1 pb-3 text-[#0f0f0f]">视频</span>
          <span className="pb-3">Shorts</span>
          <span className="pb-3">播放列表</span>
          <span className="pb-3">帖子</span>
          <svg aria-hidden="true" className="mb-3" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#606060" strokeWidth="1.8" strokeLinecap="round"><path d="M11 4a7 7 0 110 14 7 7 0 010-14zM20 20l-4-4" /></svg>
        </div>

        <div className="grid grid-cols-4 gap-x-4 gap-y-8 px-12 pb-10 pt-6">
          {videos.length === 0 && <p className="col-span-4 py-10 text-center text-[15px] text-[#606060]">还没有内容。先在左边加几个标题，就会出现在这里。</p>}
          {videos.map((v, i) => {
            const s = styleAt(style, i);
            const person = !v.image && (s === 'person' || s === 'split' || s === 'night') && people.length ? people[personCount++ % people.length] : null;
            return (
              <div key={v.id} className="flex flex-col gap-3">
                <div className="relative">
                  {v.image ? (
                    // eslint-disable-next-line @next/next/no-img-element -- signed storage links, no image optimisation
                    <img src={v.image} alt="" loading="lazy" className="block aspect-video w-full rounded-xl object-cover" />
                  ) : (
                    <Cover title={v.title} kicker={`第 ${videos.length - i} 期`} brand={p.name} color={color} style={s} person={person} />
                  )}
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
      </div>
    </div>
  );
}
