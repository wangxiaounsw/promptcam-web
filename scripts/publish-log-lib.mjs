// 发布记录脚本（publish-log.mjs）里不碰网络的部分，单独放着好测。

/** 平台 → 链接该是哪些域名。website 是客户自己的网站，域名不限 */
export const PLATFORMS = {
  youtube: ['youtube.com', 'youtu.be'],
  xiaohongshu: ['xiaohongshu.com', 'xhslink.com'],
  bilibili: ['bilibili.com', 'b23.tv'],
  tiktok: ['tiktok.com'],
  douyin: ['douyin.com'],
  instagram: ['instagram.com'],
  facebook: ['facebook.com', 'fb.watch'],
  linkedin: ['linkedin.com', 'lnkd.in'],
  wechat: ['weixin.qq.com', 'channels.weixin.qq.com'],
  website: null,
};

export function checkUrl(platform, raw) {
  if (!(platform in PLATFORMS)) throw new Error(`平台不认识：${platform}。可以用：${Object.keys(PLATFORMS).join('、')}`);
  let u;
  try {
    u = new URL(String(raw).trim());
  } catch {
    throw new Error(`这不是一个链接：${raw}`);
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error(`这不是网页链接：${raw}`);
  const hosts = PLATFORMS[platform];
  if (hosts && !hosts.some((h) => u.hostname === h || u.hostname.endsWith(`.${h}`))) {
    throw new Error(`链接不是 ${platform} 的：${u.hostname}`);
  }
  return u.href;
}

export function checkDay(raw) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(raw));
  const d = m && new Date(`${raw}T00:00:00Z`);
  if (!d || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== raw) throw new Error(`日期要写成 2026-12-23 这样：${raw}`);
  return raw;
}

/** 漏发：这家用过的每个「平台 · 账号」，每条发过的内容有没有都发到。只比发过至少一处的内容 */
export function findGaps(rows) {
  const place = (r) => `${r.platform} · ${r.account}`;
  const places = [...new Set(rows.map(place))].sort();
  const byContent = new Map();
  for (const r of rows) {
    const id = r.script_id ?? r.review_item_id;
    if (!id) continue; // 合集这类没挂稿子的，本来就只发一处
    if (!byContent.has(id)) byContent.set(id, { title: r.title, on: new Set() });
    byContent.get(id).on.add(place(r));
  }
  return [...byContent.values()]
    .map((c) => ({ title: c.title, missing: places.filter((p) => !c.on.has(p)) }))
    .filter((c) => c.missing.length > 0);
}
