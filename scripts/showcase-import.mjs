// 把一套演示封面导进某家公司的主页预览（整份替换这家原有的笔记，头像和主页文字一起写）。
//   node --env-file=.env.local scripts/showcase-import.mjs <showcase.json> [--dry-run]
// manifest 格式见 docs/superpowers/plans/2026-10-23-showcase-demo-vtax.md Task 6。写的是线上库，先 --dry-run 给 Shawn 看。
import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { showcasePath } from '../src/lib/studio/showcase.ts';
import { pickOrg, planImport, readImage, readManifest } from './showcase-import-lib.mjs';

const BUCKET = 'studio-private';
const [file, ...flags] = process.argv.slice(2);
if (!file) throw new Error('usage: node --env-file=.env.local scripts/showcase-import.mjs <showcase.json> [--dry-run]');
const dry = flags.includes('--dry-run');
const { SUPABASE_URL, SUPABASE_SERVICE_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) throw new Error('缺 SUPABASE_URL / SUPABASE_SERVICE_KEY（用 --env-file=.env.local）');

const m = readManifest(JSON.parse(fs.readFileSync(file, 'utf8')), path.dirname(path.resolve(file)));
const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const must = (res, what) => {
  if (res.error) throw new Error(`${what}失败：${res.error.message}`);
  return res.data;
};

const orgs = must(await db.from('organizations').select('id, name, is_active').eq('name', m.org), '查公司');
const orgId = pickOrg(orgs, m.org);
const existing = must(await db.from('xhs_showcase_notes').select('id, image_path').eq('org_id', orgId), '查原有笔记');
const plan = planImport(orgId, existing, m.notes, (f) => readImage(f).ext);

console.log(`公司：${m.org}（${orgId}，${orgs[0].is_active ? '已开通' : '未开通'}）`);
console.log(`主页：${m.profile.name} · 关注 ${m.profile.follows} · 粉丝 ${m.profile.fans} · 获赞 ${m.profile.likes} · 头像 ${m.avatar ? path.basename(m.avatar) : '不换'}`);
console.log(`删掉原有笔记 ${plan.removeRows.length} 篇，新导入 ${plan.insert.length} 篇：`);
for (const n of plan.insert) console.log(`  ${String(n.position + 1).padStart(2)}. ${n.isVideo ? '视频' : '图文'} · ${n.date} · ♡${n.likes} · ${n.title}`);
if (dry) {
  console.log('\n--dry-run：什么都没写。');
  process.exit(0);
}

const step = (s) => console.log(`✔ ${s}`);
for (const n of plan.insert) {
  const { buf, mime } = readImage(n.file);
  must(await db.storage.from(BUCKET).upload(n.path, buf, { contentType: mime, upsert: false, cacheControl: '31536000' }), `上传 ${path.basename(n.file)} `);
}
step(`上传了 ${plan.insert.length} 张封面`);
if (plan.removeRows.length) must(await db.from('xhs_showcase_notes').delete().eq('org_id', orgId).in('id', plan.removeRows), '删原有笔记');
must(await db.from('xhs_showcase_notes').insert(plan.insert.map((n) => ({
  org_id: orgId, image_path: n.path, title: n.title, likes: n.likes, date_label: n.date, is_video: n.isVideo, position: n.position,
}))), '写新笔记');
step('笔记写好了');

const before = must(await db.from('xhs_showcases').select('avatar_path').eq('org_id', orgId).maybeSingle(), '查主页');
let avatarPath = before?.avatar_path ?? null;
if (m.avatar) {
  const { buf, mime, ext } = readImage(m.avatar);
  avatarPath = showcasePath(orgId, 'avatar', ext);
  must(await db.storage.from(BUCKET).upload(avatarPath, buf, { contentType: mime, upsert: false, cacheControl: '31536000' }), '上传头像');
}
const p = m.profile;
must(await db.from('xhs_showcases').upsert({
  org_id: orgId, name: p.name, red_id: p.redId, ip: p.ip, follows: p.follows, fans: p.fans, likes: p.likes, bio: p.bio,
  tags: p.tags, collections: p.collections, frame: p.frame, avatar_path: avatarPath, updated_at: new Date().toISOString(),
}, { onConflict: 'org_id' }), '写主页');
step('主页和头像写好了');

const stale = [...plan.removeFiles, ...(m.avatar && before?.avatar_path?.startsWith(`showcase/${orgId}/`) ? [before.avatar_path] : [])];
if (stale.length) await db.storage.from(BUCKET).remove(stale).catch(() => {});
step(`清掉旧图片 ${stale.length} 张。完成。`);
