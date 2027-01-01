import assert from 'node:assert/strict';
import test from 'node:test';
import { checkDay, checkUrl, findGaps } from './publish-log-lib.mjs';

test('checkUrl: accepts the platform own hosts, refuses look-alikes and other platforms', () => {
  assert.equal(checkUrl('youtube', ' https://youtube.com/shorts/abc '), 'https://youtube.com/shorts/abc');
  assert.ok(checkUrl('xiaohongshu', 'https://www.xiaohongshu.com/explore/1?xsec_token=x').includes('xsec_token'));
  assert.ok(checkUrl('website', 'https://bizzyfinance.com.au/a'));
  assert.throws(() => checkUrl('youtube', 'https://notyoutube.com/x'), /不是 youtube/);
  assert.throws(() => checkUrl('youtube', 'https://www.xiaohongshu.com/explore/1'), /不是 youtube/);
  assert.throws(() => checkUrl('youtube', 'javascript:alert(1)'), /不是网页链接/);
  assert.throws(() => checkUrl('myspace', 'https://a.com'), /平台不认识/);
});

test('checkDay: real calendar days only', () => {
  assert.equal(checkDay('2026-12-23'), '2026-12-23');
  for (const bad of ['2026-02-30', '23/12/2026', '']) assert.throws(() => checkDay(bad));
});

test('findGaps: names the place an episode has not reached', () => {
  const row = (script_id, platform) => ({ script_id, title: script_id, platform, account: '@a' });
  const rows = [row('1', 'youtube'), row('1', 'xiaohongshu'), row('3', 'xiaohongshu'), { title: '合集', platform: 'youtube', account: '@a' }];
  assert.deepEqual(findGaps(rows), [{ title: '3', missing: ['youtube · @a'] }]);
  assert.deepEqual(findGaps([]), []);
});
