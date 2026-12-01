// 主页预览导入（演示用）的纯逻辑：读 manifest、按名字找公司、算出要删和要插的笔记。
// 写库的部分在 showcase-import.mjs；这里不碰网络，方便测试。
import fs from 'node:fs';
import path from 'node:path';
import { SHOWCASE_LIMITS, imageExt, showcasePath, sniffImage, validateNote, validateProfile } from '../src/lib/studio/showcase.ts';

/** 图片文件 → { buf, mime, ext }；不是 jpg/png/webp 或超过 3MB 就抛错 */
export function readImage(file) {
  if (!fs.existsSync(file)) throw new Error(`找不到图片：${file}`);
  const buf = fs.readFileSync(file);
  if (buf.length > SHOWCASE_LIMITS.imageBytes) throw new Error(`图片太大（最多 3MB）：${file}`);
  const mime = sniffImage(buf);
  const ext = mime ? imageExt(mime) : null;
  if (!mime || !ext) throw new Error(`图片只支持 jpg / png / webp：${file}`);
  return { buf, mime, ext };
}

/** manifest JSON → 清理好的数据；路径按 baseDir 解析。出错抛中文 */
export function readManifest(raw, baseDir) {
  const m = raw ?? {};
  const org = String(m.org ?? '').trim();
  if (!org) throw new Error('manifest 里没写公司名 org');
  const p = validateProfile(m.profile ?? {});
  if (p.error !== null) throw new Error(p.error);
  const abs = (f) => path.resolve(baseDir, String(f));
  const avatar = m.avatar ? abs(m.avatar) : null;
  if (avatar) readImage(avatar);
  const list = Array.isArray(m.notes) ? m.notes : [];
  if (list.length > SHOWCASE_LIMITS.notes) throw new Error(`最多 ${SHOWCASE_LIMITS.notes} 篇笔记，manifest 里有 ${list.length} 篇`);
  const notes = list.map((n, i) => {
    const v = validateNote({ title: n?.title, likes: n?.likes, date: n?.date, isVideo: n?.isVideo });
    if (v.error !== null) throw new Error(`第 ${i + 1} 篇：${v.error}`);
    const file = abs(n?.file ?? '');
    readImage(file);
    return { file, ...v.value };
  });
  return { org, profile: p.value, avatar, notes };
}

/** 按名字精确找公司，0 家或多家都停下 */
export function pickOrg(rows, name) {
  const hit = rows.filter((r) => r.name === name);
  if (hit.length === 0) throw new Error(`找不到公司 ${name}`);
  if (hit.length > 1) throw new Error(`有 ${hit.length} 家叫 ${name} 的公司`);
  return hit[0].id;
}

/** 整份替换：删掉这家原有的笔记行；只删 showcase/<orgId>/ 下面的文件；新的按顺序 0,1,2… */
export function planImport(orgId, existing, notes, extOf = () => 'jpg') {
  const own = `showcase/${orgId}/`;
  return {
    removeRows: existing.map((r) => r.id),
    removeFiles: existing.map((r) => r.image_path).filter((p) => typeof p === 'string' && p.startsWith(own)),
    insert: notes.map((n, i) => ({ ...n, path: showcasePath(orgId, 'note', extOf(n.file)), position: i })),
  };
}
