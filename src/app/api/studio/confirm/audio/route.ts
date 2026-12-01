import { createHash } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { admin } from '@/lib/auth';
import { synthesize, ttsReady } from '@/lib/tts';
import { resolveStudioVoice } from '@/lib/voice';
import { existsPrivate, putPrivate, signedUrl } from '@/lib/studio/audio';
import { orgAudioDir } from '@/lib/studio/preview';
import { reviewable, toBlocks } from '@/lib/studio/review';
import { json, requireStudioUser } from '@/lib/studio/server';

export const runtime = 'nodejs';
export const maxDuration = 60;

/**
 * 审稿页的试听：一段一段念（正文按空行分段），不是整篇一次念 ——
 * 一篇英文稿两三千字符，整篇念会超过接口的时间上限；一段只有几百字符，十几秒念完。
 *   POST { id, block, peek? } → { url }；peek 只问有没有现成的，没有回 url: null，不念。
 * 文件名 = 声音 + 这一段文字的指纹：文字没变就一直用同一份，客户改了一句，只重念那一段（省 Fish 额度）。
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest) {
  const user = await requireStudioUser(request);
  if (!user) return json({ error: 'Not authorised.' }, 403);
  if (!user.orgId) return json({ error: '先选一家公司' }, 400);
  if (!ttsReady) return json({ error: 'FISH_API_KEY 没配' }, 503);

  let body: { id?: unknown; block?: unknown; peek?: unknown };
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Bad request.' }, 400);
  }
  if (typeof body.id !== 'string' || !UUID.test(body.id) || !Number.isInteger(body.block)) {
    return json({ error: 'Bad request.' }, 400);
  }

  const { data, error } = await admin()
    .from('scripts')
    .select('id, org_id, body, kind, status, stage, review_base')
    .eq('id', body.id)
    .eq('org_id', user.orgId)
    .maybeSingle();
  if (error) return json({ error: '读取失败，稍后再试' }, 502);
  const row = data as {
    id: string; org_id: string; body: string; kind: string; status: string; stage: string; review_base: string | null;
  } | null;
  if (!row || !reviewable(row)) return json({ error: '找不到这条稿子，刷新一下再试' }, 404);

  const block = toBlocks(row.body, null, null)[body.block as number];
  if (!block) return json({ error: '找不到这一段，刷新一下再试' }, 404);
  const text = block.lines.map((l) => l.en).join('\n');

  try {
    const { voiceId } = await resolveStudioVoice(user);
    const mark = createHash('sha256').update(`${voiceId}\u0000${text}`).digest('hex').slice(0, 32);
    const path = `${orgAudioDir(row.org_id)}/review-${mark}.mp3`;
    const exists = await existsPrivate(path);
    if (body.peek === true) return json({ url: exists ? await signedUrl(path) : null });
    // 文件名带内容指纹、从不覆盖，可以放心缓存
    if (!exists) await putPrivate(path, await synthesize(text, voiceId), 'audio/mpeg', '3600');
    return json({ url: await signedUrl(path) });
  } catch (e) {
    console.error('review audio', e);
    return json({ error: '试听没生成出来，稍后再试' }, 502);
  }
}
