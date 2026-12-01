'use client';

import type { CSSProperties } from 'react';

/**
 * 横版封面（16:9），页面当场排出来，不生成图片、不存图片。
 * 只吃几样东西：标题、主色、风格、人物图。尺寸全用 cqw（跟着封面自己的宽度走），放多大都一个样。
 * 给 YouTube 主页预览用：潜在客户还没有任何素材时，也能看到「做出来大概是这样」。
 */
export const COVER_STYLES = ['person', 'dark', 'bold'] as const;
export type CoverStyle = (typeof COVER_STYLES)[number];
export const STYLE_NAME: Record<CoverStyle | 'mix', string> = { mix: '混排', person: '人物 + 主色', dark: '深色', bold: '浅底大字' };

/** 混排时按位置轮着来：人物多一些，看着像同一个账号又不呆板 */
const MIX: CoverStyle[] = ['person', 'dark', 'person', 'bold'];
export const styleAt = (choice: CoverStyle | 'mix', index: number): CoverStyle => (choice === 'mix' ? MIX[index % MIX.length] : choice);

const ACCENT = '#FFD84D';
const title: CSSProperties = {
  margin: 0, fontWeight: 800, lineHeight: 1.18, letterSpacing: '-0.01em',
  display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: 3, overflow: 'hidden',
};

type Props = {
  title: string;
  /** 左上角的小标：第几条、栏目名之类 */
  kicker: string;
  /** 账号名，印在封面角上 */
  brand: string;
  color: string;
  style: CoverStyle;
  /** 抠好的人物图（透明底）；没有就只排字 */
  person?: string | null;
};

export default function Cover({ title: text, kicker, brand, color, style, person }: Props) {
  const box: CSSProperties = {
    containerType: 'inline-size', position: 'relative', aspectRatio: '16 / 9', width: '100%', overflow: 'hidden',
    // 这一层自己就是容器，cqw 在它身上不算数（会按外层算，圆角变成药丸）；圆角用 px
    borderRadius: 12, fontFamily: 'inherit',
  };
  const tag: CSSProperties = {
    alignSelf: 'flex-start', background: ACCENT, color: '#121815', fontWeight: 800, fontSize: '4.2cqw',
    padding: '0.8cqw 2.2cqw', borderRadius: '1.4cqw',
  };
  const corner: CSSProperties = { fontSize: '3.6cqw', fontWeight: 600, opacity: 0.85 };

  if (style === 'dark') {
    return (
      <div style={box}>
        <div style={{ position: 'absolute', inset: 0, background: '#14171d', color: '#ffffff', padding: '6cqw 6cqw 5cqw 8cqw', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <span aria-hidden="true" style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: '2.4cqw', background: color }} />
          <span style={{ fontSize: '4.2cqw', fontWeight: 700, color: ACCENT }}>{kicker}</span>
          <p style={{ ...title, fontSize: '7.4cqw' }}>{text}</p>
          <span style={corner}>{brand}</span>
        </div>
      </div>
    );
  }
  if (style === 'bold') {
    return (
      <div style={box}>
        <div style={{ position: 'absolute', inset: 0, background: `color-mix(in srgb, ${color} 14%, #ffffff)`, color: '#121815', padding: '6cqw', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <span style={{ ...tag, background: color, color: '#ffffff' }}>{kicker}</span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '2.4cqw' }}>
            <p style={{ ...title, fontSize: '7.8cqw' }}>{text}</p>
            <span aria-hidden="true" style={{ width: '18cqw', height: '1.6cqw', background: color, borderRadius: '1cqw' }} />
          </div>
          <span style={{ ...corner, color: '#55605a' }}>{brand}</span>
        </div>
      </div>
    );
  }
  return (
    <div style={box}>
      <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(120% 90% at 78% 40%, rgba(255,255,255,0.18), transparent 60%), ${color}`, color: '#ffffff' }}>
        {person && (
          // eslint-disable-next-line @next/next/no-img-element -- a small local cut-out, no optimisation needed
          <img src={person} alt="" style={{ position: 'absolute', right: '1cqw', bottom: 0, height: '98%', width: 'auto' }} />
        )}
        <div style={{ position: 'absolute', inset: 0, width: person ? '62%' : '100%', padding: '6cqw 0 5cqw 6cqw', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <span style={tag}>{kicker}</span>
          <p style={{ ...title, fontSize: '7cqw', textShadow: '0 0.3cqw 1.2cqw rgba(0,0,0,0.18)' }}>{text}</p>
          <span style={corner}>{brand}</span>
        </div>
      </div>
    </div>
  );
}
