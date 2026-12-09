import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coverOf, hideL, liveOnSite, siteBadge, sitePreview, publishBlocker, siteNote, slugify, toWebArticle } from './web-articles.ts';

const row = (body: string, sources: unknown = []) => ({
  web_slug: 'x', title: 'T', body, sources, category: '车贷', web_published_at: '2026-12-08T00:00:00Z', updated_at: '2026-12-08T01:00:00Z', web_cover: null as string | null,
});
const src = (id: string, url?: string) => ({ id, fact: '中文说明', source: '来源', date: '更新于 2026-11-30', ...(url ? { url } : {}) });

test('slug: lower case words joined by hyphens', () => {
  assert.equal(slugify('Car Loan Balloon Payments: Are They Worth It, and What Can You Do When Yours Is Due?'), 'car-loan-balloon-payments');
  assert.equal(slugify("Buying a Business Car Over the Car Limit? Here's How Much GST You Can Claim"), 'buying-a-business-car-over-the-car-limit');
  assert.equal(slugify('Can I Get a Car Loan with a New ABN in Australia?'), 'can-i-get-a-car-loan-with-a-new-abn-in-australia');
  assert.equal(slugify('GST: Explained'), 'gst-explained');
  assert.equal(slugify("What's the Difference — GST & Utes"), 'what-s-the-difference-gst-utes');
});

test('slug: at most 80 characters, cut at a hyphen', () => {
  const s = slugify('word '.repeat(40));
  assert.ok(s.length <= 80);
  assert.ok(!s.endsWith('-'));
  assert.ok(s.startsWith('word-word'));
});

test('only articles Tony agreed to and with no [L] can be published', () => {
  assert.equal(publishBlocker({ decision: null, body: 'ok' }), '要 Tony 同意才能发');
  assert.equal(publishBlocker({ decision: 'later', body: 'ok' }), '要 Tony 同意才能发');
  assert.equal(publishBlocker({ decision: 'agree', body: 'needs [L] check' }), '还有 1 句要 Tony 确认');
  assert.equal(publishBlocker({ decision: 'agree', body: 'fine' }), null);
  // Tony 点了「对」的不再挡；点「不对」的照样挡
  const ok = { 'check': { ok: true, note: null, by: 'u', at: 't' } };
  assert.equal(publishBlocker({ decision: 'agree', body: 'needs [L] check', l_checks: ok }), null);
  assert.equal(publishBlocker({ decision: 'agree', body: 'needs [L] check', l_checks: { check: { ok: false } } }), '还有 1 句要 Tony 确认');
  assert.equal(publishBlocker({ decision: 'agree', body: 'a [L] b [L] c', l_checks: { b: { ok: true } } }), '还有 1 句要 Tony 确认');
  // 审稿页的条目带的是 claims（接口算好的）
  assert.equal(publishBlocker({ decision: 'agree', body: 'x [L] y', claims: [{ ok: true }] }), null);
});

test('(F#) marks become footnotes numbered by first use; sources without a web address drop out', () => {
  const a = toWebArticle(row('a (F2, F3). b (F9). c (F2).', [src('F2', 'https://moneysmart.gov.au/a'), src('F3', 'https://ato.gov.au/b'), src('F9')]));
  assert.equal(a.body, 'a[^1][^2]. b. c[^1].');
  assert.deepEqual(a.sources, [{ n: 1, url: 'https://moneysmart.gov.au/a' }, { n: 2, url: 'https://ato.gov.au/b' }]);
});

test('two marks pointing at the same page share one number and one source line', () => {
  const same = 'https://ato.gov.au/x';
  const a = toWebArticle(row('a (F7). b (F9, F7). c (F1).', [src('F7', same), src('F9', same), src('F1', 'https://asic.gov.au/y')]));
  assert.equal(a.body, 'a[^1]. b[^1]. c[^2].');
  assert.deepEqual(a.sources, [{ n: 1, url: same }, { n: 2, url: 'https://asic.gov.au/y' }]);
});

test('an article whose sources have no web address gets no footnotes and no sources', () => {
  const a = toWebArticle(row('Rule here (F1). Another (F2, F3).', [src('F1'), src('F2'), src('F3', 'http://not-secure.example')]));
  assert.equal(a.body, 'Rule here. Another.');
  assert.deepEqual(a.sources, []);
});

test('the closing Bizzy Finance signature is removed, the disclaimer kept', () => {
  const a = toWebArticle(row('Body.\n\n---\n\n*General information only.*\n\n*Bizzy Finance*\n'));
  assert.equal(a.body, 'Body.\n\n---\n\n*General information only.*');
});

test('description: first paragraph as plain text, at most 160 characters', () => {
  assert.equal(toWebArticle(row('You **need** a ute (F1).\n\n## Next')).description, 'You need a ute.');
  const long = toWebArticle(row(`${'word '.repeat(60)}end.\n\nmore`)).description;
  assert.ok(long.length <= 160);
  assert.ok(long.endsWith('…'));
  assert.ok(!long.includes('  '));
});

test('the article carries its slug, dates and category; nothing in Chinese leaks into sources', () => {
  const a = toWebArticle(row('x (F1)', [src('F1', 'https://a.gov.au')]));
  assert.equal(a.slug, 'x');
  assert.equal(a.publishedAt, '2026-12-08T00:00:00Z');
  assert.equal(a.updatedAt, '2026-12-08T01:00:00Z');
  assert.equal(a.category, '车贷');
  assert.ok(!/[一-鿿]/.test(JSON.stringify(a.sources)));
});


test('排在将来的不出现，日子到了、Tony 同意、没有 [L] 才出现', () => {
  const now = Date.parse('2026-12-10T00:00:00Z');
  const a = { decision: 'agree', body: 'ok', web_published_at: '2026-12-09T20:00:00Z' };
  assert.equal(liveOnSite(a, now), true);
  assert.equal(liveOnSite({ ...a, web_published_at: '2026-12-15T20:00:00Z' }, now), false);
  assert.equal(liveOnSite({ ...a, decision: null }, now), false);
  assert.equal(liveOnSite({ ...a, body: 'x [L] y' }, now), false);
  assert.equal(liveOnSite({ ...a, body: 'x [L] y', l_checks: { y: { ok: true } } }, now), true);
  assert.equal(liveOnSite({ ...a, web_published_at: null }, now), false);
  assert.equal(liveOnSite({ ...a, web_published_at: 'not a date' }, now), false);
});

test('发给网站的正文和摘要不带 [L] 记号（Tony 确认过的文章才发得出去，记号本身不上网站）', () => {
  const a = toWebArticle(row('**[L]** Lenders differ (F2).\n\n- **Amount.** [L] Often limited.\n\nFact (F2). **[L]** Then this.', [src('F2', 'https://ato.gov.au/a')]));
  assert.equal(a.body, 'Lenders differ[^1].\n\n- **Amount.** Often limited.\n\nFact[^1]. Then this.');
  assert.equal(a.description, 'Lenders differ.');
  assert.ok(!/[[［]L[\]］]/.test(JSON.stringify(a)));
});

test('封面只认 https 的图片网址', () => {
  const ok = 'https://x.supabase.co/storage/v1/object/public/article-images/bizzy/ep07.jpg';
  assert.equal(toWebArticle({ ...row('b'), web_cover: ok }).cover, ok);
  assert.equal(toWebArticle({ ...row('b'), web_cover: 'http://x/ep07.jpg' }).cover, null);
  assert.equal(toWebArticle({ ...row('b'), web_cover: 'javascript:alert(1)' }).cover, null);
  assert.equal(toWebArticle(row('b')).cover, null);
});

test('审稿页那句：没排、排在将来、已上网站、过了日子还在等', () => {
  const now = Date.parse('2026-12-10T00:00:00Z');
  const a = { decision: 'agree', body: 'ok', webOn: '2026-12-08T20:00:00Z' };
  assert.equal(siteNote({ ...a, webOn: null }, now), null);
  assert.match(siteNote(a, now)!, /^已在 bizzyfinance\.com\.au 上（12月9日/);
  assert.match(siteNote({ ...a, decision: null, webOn: '2026-12-14T20:00:00Z' }, now)!, /^排在 12月15日.*要先选「同意」，到日子自动上网站/);
  assert.match(siteNote({ ...a, body: 'x [L] y' }, now)!, /^原定 12月9日.*等确认标出来的 1 句后马上上/);
  assert.match(siteNote({ ...a, body: 'x [L] y', claims: [{ ok: true }] }, now)!, /^已在 bizzyfinance/);
});

test('审稿页的封面网址也过同一道检查（横版、竖版都是）', () => {
  assert.equal(coverOf(' https://x.supabase.co/a/ep07-v-1234abcd.jpg '), 'https://x.supabase.co/a/ep07-v-1234abcd.jpg');
  assert.equal(coverOf('https://x.supabase.co/a/ep07.gif'), null);
  assert.equal(coverOf('https://x.supabase.co/a b.jpg'), null);
  assert.equal(coverOf(null), null);
});

test('审稿页的网站预览：[L] 换成编号记号（摘要里不带），角标和网站一样编号', () => {
  const p = sitePreview({
    title: 'T', body: 'Lenders check this **[L]** first (F2).\n\nMore (F2, F5).\n\n*Bizzy Finance*',
    sources: [{ id: 'F2', url: 'https://ato.gov.au/a' }, { id: 'F5', url: 'https://asic.gov.au/b' }],
    webOn: null, cover: null,
  });
  assert.equal(p.body, 'Lenders check this \uE0001\uE001first[^1].\n\nMore[^1][^2].');
  assert.equal(p.description, 'Lenders check this first.');
  assert.deepEqual(p.sources.map((s) => s.n), [1, 2]);
  assert.equal(p.publishedAt, null);
  assert.equal(hideL('a [L] b ［L］'), 'a b');
});

test('列表卡片上的网站状态', () => {
  const now = Date.parse('2026-12-10T00:00:00Z');
  const a = { decision: 'agree', body: 'ok', webOn: '2026-12-08T20:00:00Z' };
  assert.deepEqual(siteBadge(a, now), { text: '已在网站上 · 12/9起', live: true });
  assert.deepEqual(siteBadge({ ...a, webOn: '2026-12-14T20:00:00Z' }, now), { text: '排在 12/15 上网站', live: false });
  assert.deepEqual(siteBadge({ ...a, decision: null }, now), { text: '原定 12/9 上网站，还在等', live: false });
  assert.equal(siteBadge({ ...a, webOn: null }, now), null);
});
