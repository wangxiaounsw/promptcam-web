'use client';

import type { CSSProperties, ReactNode } from 'react';
import { COVER_STYLES, type CoverStyle } from '@/lib/studio/showcase';

/**
 * 封面，页面当场排出来，不生成图片、不存图片。横版 16:9（视频频道），竖版 3:4（小红书）。
 * 只吃几样东西：标题、主色、风格、人物图。尺寸全用 cqw（跟着封面自己的宽度走），放多大都一个样。
 * 潜在客户还没有任何素材时，也能看到「做出来大概是这样」。
 * 加一种风格：在 lib/studio/showcase.ts 的 COVER_STYLES 里加名字，这里加 STYLE_NAME 和一段排版。
 */
export { COVER_STYLES, type CoverStyle };
export const STYLE_NAME: Record<CoverStyle | 'mix', string> = {
  mix: '混排', person: '人物 + 主色', split: '分栏', night: '深色 + 人物', banner: '白条大字',
  dark: '深色', bold: '浅底大字', number: '大期号', frame: '白底边框',
};

/** 混排时按位置轮着来：人物多一些，看着像同一个账号又不呆板 */
const MIX: CoverStyle[] = ['person', 'split', 'night', 'banner', 'person', 'number', 'dark', 'frame'];
export const styleAt = (choice: CoverStyle | 'mix', index: number): CoverStyle => (choice === 'mix' ? MIX[index % MIX.length] : choice);

const ACCENT = '#FFD84D';
const INK = '#121815';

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
  /** 竖版 3:4；不传是横版 16:9 */
  vertical?: boolean;
};

export default function Cover({ title: text, kicker, brand, color, style, person, vertical }: Props) {
  const V = Boolean(vertical);
  /** 横版 / 竖版各用一个尺寸（都是封面宽度的百分之几） */
  const u = (h: number, v: number) => `${V ? v : h}cqw`;
  const box: CSSProperties = {
    containerType: 'inline-size', position: 'relative', aspectRatio: V ? '3 / 4' : '16 / 9', width: '100%', overflow: 'hidden',
    // 这一层自己就是容器，cqw 在它身上不算数（会按外层算，圆角变成药丸）；圆角用 px
    borderRadius: V ? 0 : 12, fontFamily: 'inherit',
  };
  const fill: CSSProperties = { position: 'absolute', inset: 0, boxSizing: 'border-box' };
  const col: CSSProperties = { ...fill, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: u(6, 8) };
  const title = (size: string, lines = V ? 5 : 3): CSSProperties => ({
    margin: 0, fontWeight: 800, lineHeight: 1.18, letterSpacing: '-0.01em', fontSize: size,
    display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: lines, overflow: 'hidden',
  });
  const tag = (bg: string, fg: string): CSSProperties => ({
    alignSelf: 'flex-start', background: bg, color: fg, fontWeight: 800, fontSize: u(4.2, 6.2),
    padding: V ? '1.2cqw 3.2cqw' : '0.8cqw 2.2cqw', borderRadius: u(1.4, 2),
  });
  const corner: CSSProperties = { fontSize: u(3.6, 5.2), fontWeight: 600, opacity: 0.85 };
  const wrap = (inner: ReactNode) => <div style={box}>{inner}</div>;
  const who = person ?? null;
  const img = (css: CSSProperties) =>
    // eslint-disable-next-line @next/next/no-img-element -- a small local cut-out, no optimisation needed
    who && <img src={who} alt="" style={{ position: 'absolute', width: 'auto', ...css }} />;

  /** 人物在右（横版）或在下（竖版），字让出位置 */
  const withPerson = (background: string, kickerNode: ReactNode) =>
    wrap(
      <div style={{ ...fill, background, color: '#ffffff' }}>
        {img(V ? { right: '3cqw', bottom: 0, height: '56%' } : { right: '1cqw', bottom: 0, height: '98%' })}
        <div
          style={{
            ...fill, display: 'flex', flexDirection: 'column',
            width: who && !V ? '62%' : '100%', height: who && V ? '58%' : '100%',
            padding: V ? '8cqw 8cqw 0' : '6cqw 0 5cqw 6cqw',
            justifyContent: who && V ? 'flex-start' : 'space-between', gap: V ? '5cqw' : 0,
          }}
        >
          {kickerNode}
          <p style={{ ...title(u(7, 11), V && who ? 4 : undefined), textShadow: '0 0.3cqw 1.2cqw rgba(0,0,0,0.18)' }}>{text}</p>
          {!(who && V) && <span style={corner}>{brand}</span>}
        </div>
        {who && V && <span style={{ ...corner, position: 'absolute', left: '8cqw', bottom: '6cqw', maxWidth: '42%' }}>{brand}</span>}
      </div>,
    );

  if (style === 'night') {
    return withPerson(
      `radial-gradient(${V ? '90% 60% at 70% 85%' : '70% 110% at 82% 60%'}, color-mix(in srgb, ${color} 75%, transparent), transparent 70%), #101318`,
      <span style={{ fontSize: u(4.2, 6.2), fontWeight: 700, color: ACCENT }}>{kicker}</span>,
    );
  }
  if (style === 'split') {
    const panel: CSSProperties = V ? { left: 0, right: 0, bottom: 0, height: '42%' } : { right: 0, top: 0, bottom: 0, width: '38%' };
    return wrap(
      <div style={{ ...fill, background: '#ffffff', color: INK }}>
        <div style={{ position: 'absolute', background: color, ...panel }}>
          {img(V ? { right: '6cqw', bottom: 0, height: '118%' } : { left: '50%', transform: 'translateX(-50%)', bottom: 0, height: '96%' })}
          {V && <span style={{ ...corner, position: 'absolute', left: '8cqw', bottom: '6cqw', color: '#ffffff', maxWidth: '46%' }}>{brand}</span>}
        </div>
        <div
          style={{
            ...fill, display: 'flex', flexDirection: 'column', justifyContent: V ? 'flex-start' : 'space-between', gap: V ? '5cqw' : 0,
            width: V ? '100%' : '62%', height: V ? '58%' : '100%', padding: V ? '8cqw 8cqw 0' : '6cqw 3cqw 5cqw 6cqw',
          }}
        >
          <span style={tag(color, '#ffffff')}>{kicker}</span>
          <p style={title(u(6.8, 11), V ? 4 : 3)}>{text}</p>
          {!V && <span style={{ ...corner, color: '#55605a' }}>{brand}</span>}
        </div>
      </div>,
    );
  }
  if (style === 'banner') {
    return wrap(
      <div style={{ ...col, background: `linear-gradient(160deg, ${color}, color-mix(in srgb, ${color} 72%, #000000))`, color: '#ffffff' }}>
        <span style={{ ...corner, opacity: 1, fontWeight: 800 }}>{kicker}</span>
        <p style={{ ...title(u(7, 10.5), V ? 5 : 3), lineHeight: 1.62 }}>
          <span style={{ background: '#ffffff', color: INK, padding: V ? '0.6cqw 2.4cqw' : '0.4cqw 1.8cqw', boxDecorationBreak: 'clone', WebkitBoxDecorationBreak: 'clone' }}>{text}</span>
        </p>
        <span style={corner}>{brand}</span>
      </div>,
    );
  }
  if (style === 'dark') {
    return wrap(
      <div style={{ ...col, background: '#14171d', color: '#ffffff', paddingLeft: u(8, 11) }}>
        <span aria-hidden="true" style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: u(2.4, 3.4), background: color }} />
        <span style={{ fontSize: u(4.2, 6.2), fontWeight: 700, color: ACCENT }}>{kicker}</span>
        <p style={title(u(7.4, 11.5))}>{text}</p>
        <span style={corner}>{brand}</span>
      </div>,
    );
  }
  if (style === 'bold') {
    return wrap(
      <div style={{ ...col, background: `color-mix(in srgb, ${color} 14%, #ffffff)`, color: INK }}>
        <span style={tag(color, '#ffffff')}>{kicker}</span>
        <div style={{ display: 'flex', flexDirection: 'column', gap: u(2.4, 4) }}>
          <p style={title(u(7.8, 12))}>{text}</p>
          <span aria-hidden="true" style={{ width: u(18, 26), height: u(1.6, 2.4), background: color, borderRadius: '1cqw' }} />
        </div>
        <span style={{ ...corner, color: '#55605a' }}>{brand}</span>
      </div>,
    );
  }
  if (style === 'number') {
    const no = kicker.match(/\d+/)?.[0] ?? '';
    return wrap(
      <div style={{ ...col, background: `color-mix(in srgb, ${color} 9%, #ffffff)`, color: INK }}>
        <span aria-hidden="true" style={{ position: 'absolute', right: u(2, 3), bottom: V ? '10cqw' : '-6cqw', fontSize: u(44, 70), lineHeight: 1, fontWeight: 900, color, opacity: 0.16, letterSpacing: '-0.04em' }}>{no}</span>
        <span style={{ fontSize: u(4.2, 6.2), fontWeight: 800, color }}>{kicker}</span>
        <p style={{ ...title(u(7.4, 11.5)), position: 'relative' }}>{text}</p>
        <span style={{ ...corner, color: '#55605a', position: 'relative' }}>{brand}</span>
      </div>,
    );
  }
  if (style === 'frame') {
    return wrap(
      <div style={{ ...col, background: '#ffffff', color: INK, border: `${u(2.2, 3.2)} solid ${color}`, alignItems: 'center', textAlign: 'center', padding: u(5, 7) }}>
        <span style={{ ...tag(color, '#ffffff'), alignSelf: 'center', borderRadius: '99cqw' }}>{kicker}</span>
        <p style={title(u(7.2, 11))}>{text}</p>
        <span style={{ ...corner, color }}>{brand}</span>
      </div>,
    );
  }
  return withPerson(
    `radial-gradient(${V ? '120% 70% at 70% 80%' : '120% 90% at 78% 40%'}, rgba(255,255,255,0.18), transparent 60%), ${color}`,
    <span style={tag(ACCENT, INK)}>{kicker}</span>,
  );
}
