'use client';

import { useEffect, useRef, useState } from 'react';
import type { ReviewBlock } from '@/lib/studio/review';
import { errorText, send, studioFetch } from '../studio/api';
import { showToast } from '../studio/ui';

/**
 * 审稿页的试听：点一下，从第一段念到最后一段。一段一段向接口要（一段十几秒），
 * 第一段好了就开始放，后面的边放边要。客户改了某一句，只有那一段要重新念。
 * 链接按「这一段的文字」记着：文字没变的段，再听不用再要。
 */
type Phase = 'idle' | 'loading' | 'playing' | 'paused' | 'done';

const textOf = (b: ReviewBlock) => b.lines.map((l) => l.en).join('\n');

export default function ReviewAudio({ scriptId, blocks }: { scriptId: string; blocks: ReviewBlock[] }) {
  const [phase, setPhase] = useState<Phase>('idle');
  const [at, setAt] = useState(0);
  const audio = useRef<HTMLAudioElement | null>(null);
  const urls = useRef(new Map<string, string>()); // 这一段的文字 → 链接
  const run = useRef(0); // 每次从头念领一个号；号变了，旧的那一轮就不再动播放器
  const texts = blocks.map(textOf);
  const key = texts.join('\n\n');

  // 稿子改了、或换了一篇：停下来，回到开头
  useEffect(() => {
    run.current += 1;
    audio.current?.pause();
    setPhase('idle');
    setAt(0);
  }, [scriptId, key]);

  useEffect(() => () => { run.current += 1; }, []);

  const fetchUrl = async (index: number): Promise<string> => {
    const cached = urls.current.get(texts[index]);
    if (cached) return cached;
    const { url } = await studioFetch<{ url: string }>('/api/studio/confirm/audio', send('POST', { id: scriptId, block: index }));
    urls.current.set(texts[index], url);
    return url;
  };

  const playFrom = async (index: number, mine: number) => {
    if (index >= texts.length) {
      setPhase('done');
      return;
    }
    setAt(index);
    setPhase('loading');
    try {
      const url = await fetchUrl(index);
      if (mine !== run.current || !audio.current) return;
      audio.current.src = url;
      await audio.current.play();
      setPhase('playing');
      // 趁这一段在放，先把下一段要好
      if (index + 1 < texts.length) void fetchUrl(index + 1).catch(() => {});
    } catch (e) {
      if (mine !== run.current) return;
      showToast(errorText(e));
      setPhase('idle');
    }
  };

  const start = () => {
    run.current += 1;
    void playFrom(0, run.current);
  };

  const toggle = () => {
    const el = audio.current;
    if (!el) return;
    if (phase === 'playing') {
      el.pause();
      setPhase('paused');
    } else if (phase === 'paused') {
      void el.play().then(() => setPhase('playing')).catch((e) => showToast(errorText(e)));
    }
  };

  const active = phase === 'loading' || phase === 'playing' || phase === 'paused';
  const status =
    phase === 'loading' ? `正在用你的声音念第 ${at + 1} 段（共 ${texts.length} 段），十几秒…`
      : phase === 'playing' ? `正在放第 ${at + 1} / ${texts.length} 段`
        : phase === 'paused' ? `停在第 ${at + 1} / ${texts.length} 段`
          : phase === 'done' ? '念完了。改过句子以后再点一次，听到的就是新的。'
            : '';

  return (
    <div className="flex flex-col gap-2">
      <audio
        ref={audio}
        preload="none"
        onEnded={() => void playFrom(at + 1, run.current)}
        onError={() => {
          // 链接一小时过期：丢掉这一段记着的链接，下次重新要
          urls.current.delete(texts[at]);
        }}
      />
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={start}
          disabled={phase === 'loading'}
          className={`h-12 rounded-2xl px-5 text-[15px] font-bold disabled:opacity-60 ${
            active || phase === 'done' ? 'text-[var(--accent)] hover:bg-[var(--accent-tint)]' : 'border-[1.5px] border-[var(--accent)] text-[var(--accent)]'
          }`}
        >
          {active || phase === 'done' ? '从头再听' : '用你的声音念一遍'}
        </button>
        {(phase === 'playing' || phase === 'paused') && (
          <button type="button" onClick={toggle} className="h-12 rounded-2xl bg-[var(--accent)] px-5 text-[15px] font-bold text-white">
            {phase === 'playing' ? '暂停' : '继续'}
          </button>
        )}
      </div>
      {status && <p role="status" className="text-[13px] leading-[1.6] text-[var(--muted)]">{status}</p>}
    </div>
  );
}
