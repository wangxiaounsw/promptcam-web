'use client';

import { useState } from 'react';
import type { ShowcaseLook, ShowcaseNote, ShowcaseProfile } from '@/lib/studio/showcase';
import Cover, { styleAt } from './Cover';

/**
 * 图片社交平台的主页预览：三列、每格 3:4 的封面格子，点一张看这一条发出去的样子。
 * 版面按平台的真实比例画（格子 3:4；帖子本身 Instagram 是 4:5、TikTok 是 9:16），
 * 用来检查封面在格子里会被裁掉哪一段、发出去后哪些位置会被平台的界面盖住。
 * 只是示意：不照抄任何平台的图标和界面，只画会影响封面的那几样东西。只负责画，不取数据。
 */

export type SocialKind = 'ig' | 'tt';

const SPEC: Record<SocialKind, {
  name: string; post: number; postLabel: string; handle: (p: ShowcaseProfile) => string;
  /** 主页格子上会盖在封面角落的东西 */
  corner: 'top-right' | 'bottom-left';
  /** 帖子发出去后被界面盖住的区域（占帖子高度 / 宽度的比例） */
  covered: { top: number; bottom: number; right: number };
}> = {
  ig: { name: 'Instagram', post: 4 / 5, postLabel: '4:5', handle: (p) => p.redId || p.name, corner: 'top-right', covered: { top: 0, bottom: 0, right: 0 } },
  tt: { name: 'TikTok', post: 9 / 16, postLabel: '9:16', handle: (p) => `@${p.redId || p.name}`, corner: 'bottom-left', covered: { top: 0.08, bottom: 0.25, right: 0.13 } },
};
const GRID = 3 / 4;
export const SOCIAL_WIDTH = 390;

type Tile = { id: string; title: string; image?: string };
type Props = {
  kind: SocialKind; profile: ShowcaseProfile; avatarUrl: string | null; scale: number;
  notes: ShowcaseNote[];
  /** 上传的封面不够时，拿这些标题当场排封面跟在后面 */
  drafts?: { id: string; title: string }[];
  look: ShowcaseLook; people?: string[];
};

export default function SocialProfile({ kind, profile: p, avatarUrl, scale, notes, drafts = [], look, people = [] }: Props) {
  const spec = SPEC[kind];
  const [open, setOpen] = useState<number | null>(null);
  const tiles: Tile[] = [...notes.map((n) => ({ id: n.id, title: n.title, image: n.url })), ...drafts];
  // whole = 帖子详情里把 3:4 的封面整张放进去（不裁两边），上下空出来的正好是格子里看不到的那一段
  const picture = (t: Tile, i: number, whole = false) =>
    t.image ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={t.image} alt="" className={`h-full w-full ${whole ? 'object-contain' : 'object-cover'}`} />
    ) : (
      <div className="h-full w-full [&>*]:h-full [&>*]:w-full">
        <Cover vertical title={t.title} kicker={`第 ${tiles.length - i} 期`} brand={p.name} color={look.color} style={styleAt(look.style, i)} person={people.length ? people[i % people.length] : null} />
      </div>
    );
  const current = open === null ? null : tiles[open];
  // 格子（3:4）只显示帖子中间这一段：帖子越高，上下被裁掉的越多
  const cut = Math.max(0, (1 - spec.post / GRID) / 2);

  return (
    <div
      className="relative overflow-hidden rounded-[36px] border-[10px] border-[#14171d] bg-white text-[#14171d] shadow-xl"
      style={{ width: SOCIAL_WIDTH, height: 820, transform: `scale(${scale})`, transformOrigin: 'top center', marginBottom: -820 * (1 - scale) }}
      role="group"
      aria-label={`${p.name} 的 ${spec.name} 主页预览`}
    >
      <div className="h-full overflow-y-auto">
        <div className="flex items-center justify-between px-4 pb-1 pt-3 text-[13px] font-semibold"><span>9:41</span><span>{spec.name} · 预览示意</span></div>
        <header className={`flex gap-4 px-4 py-3 ${kind === 'tt' ? 'flex-col items-center text-center' : 'items-center'}`}>
          <div className="h-[76px] w-[76px] shrink-0 rounded-full bg-[#e5e7eb] bg-cover bg-center" style={avatarUrl ? { backgroundImage: `url(${JSON.stringify(avatarUrl)})` } : undefined} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[17px] font-bold">{p.name}</div>
            <div className="truncate text-[13px] text-[#6b7280]">{spec.handle(p)}</div>
            <div className={`mt-2 flex gap-5 text-[13px] ${kind === 'tt' ? 'justify-center' : ''}`}>
              {(kind === 'tt' ? [[p.follows, '关注'], [p.fans, '粉丝'], [p.likes, '获赞']] : [[String(tiles.length), '帖子'], [p.fans, '粉丝'], [p.follows, '关注']]).map(([n, l]) => (
                <span key={l} className="flex flex-col"><b className="text-[16px]">{n || '0'}</b><span className="text-[#6b7280]">{l}</span></span>
              ))}
            </div>
          </div>
        </header>
        {p.bio && <p className={`whitespace-pre-wrap px-4 pb-3 text-[13px] leading-[1.5] ${kind === 'tt' ? 'text-center' : ''}`}>{p.bio}</p>}
        <div className="grid grid-cols-3 gap-[2px] border-t border-[#e5e7eb]">
          {tiles.map((t, i) => (
            <button key={t.id} type="button" onClick={() => setOpen(i)} aria-label={`看「${t.title}」发出去的样子`} className="relative overflow-hidden bg-[#f3f4f6]" style={{ aspectRatio: '3 / 4' }}>
              {picture(t, i)}
              {spec.corner === 'top-right' ? (
                <span className="absolute right-1.5 top-1.5 h-4 w-4 rounded-[4px] border-2 border-white/90 bg-white/30" aria-hidden="true" />
              ) : (
                <span className="absolute bottom-1.5 left-1.5 rounded bg-black/45 px-1 text-[11px] font-semibold text-white" aria-hidden="true">▷ 1,2K</span>
              )}
            </button>
          ))}
        </div>
        {tiles.length === 0 && <p className="p-6 text-center text-[14px] text-[#6b7280]">还没有封面。在左边加笔记封面，或者在制作台出图上传。</p>}
      </div>

      {current && open !== null && (
        <div className="absolute inset-0 flex flex-col bg-[#0b0d10] text-white">
          <div className="flex items-center justify-between px-4 py-3 text-[14px]">
            <button type="button" onClick={() => setOpen(null)} className="h-9 rounded-lg px-2 font-semibold">‹ 返回主页</button>
            <span>{spec.name} 帖子 · {spec.postLabel}</span>
          </div>
          <div className="flex flex-1 items-center justify-center overflow-hidden px-3 pb-3">
            <div className="relative max-h-full overflow-hidden bg-black" style={{ aspectRatio: String(spec.post), height: spec.post < 0.7 ? '100%' : undefined, width: spec.post < 0.7 ? undefined : '100%' }}>
              {picture(current, open, true)}
              {cut > 0 && (
                <>
                  <span className="absolute inset-x-0 top-0 border-b border-dashed border-white/80 bg-black/35" style={{ height: `${cut * 100}%` }} aria-hidden="true" />
                  <span className="absolute inset-x-0 bottom-0 border-t border-dashed border-white/80 bg-black/35" style={{ height: `${cut * 100}%` }} aria-hidden="true" />
                </>
              )}
              {spec.covered.bottom > 0 && (
                <>
                  <span className="absolute inset-x-0 bottom-0 bg-[#ff3b5c]/30" style={{ height: `${spec.covered.bottom * 100}%` }} aria-hidden="true" />
                  <span className="absolute inset-x-0 top-0 bg-[#ff3b5c]/30" style={{ height: `${spec.covered.top * 100}%` }} aria-hidden="true" />
                  <span className="absolute bottom-0 right-0 top-0 bg-[#ff3b5c]/30" style={{ width: `${spec.covered.right * 100}%` }} aria-hidden="true" />
                </>
              )}
            </div>
          </div>
          <ul className="flex flex-col gap-1 px-4 pb-4 text-[12px] leading-[1.5] text-white/85">
            {cut > 0 && <li>虚线外的暗条：主页格子（3:4）里看不到的部分。标题别放在这里。</li>}
            {spec.covered.bottom > 0 && <li>红色区域：发出去后会被标题、按钮等界面盖住的大致范围。</li>}
            {current.image && <li>现在放的是 3:4 的封面图，整张放在 {spec.postLabel} 的画面中间；等出了 {spec.postLabel} 的图会换成真图。</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
