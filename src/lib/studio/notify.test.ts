import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contentHash, pendingNotify, type NotifyRow } from './notify.ts';

const row = (over: Partial<NotifyRow> = {}): NotifyRow => ({
  id: 'a', title: '标题', body: '正文', kind: 'video', stage: 'final', status: 'ready',
  record_by: '2026-12-05', publish_on: '2026-12-10', notified_hash: null, notified_at: null, ...over,
});

test('contentHash: same title and body give the same hash; a change in either gives a new one', () => {
  assert.equal(contentHash('t', 'b'), contentHash('t', 'b'));
  assert.notEqual(contentHash('t', 'b'), contentHash('t', 'b2'));
  assert.notEqual(contentHash('t', 'b'), contentHash('t2', 'b'));
  // 标题和正文的分界不能被挪：「ab」+「c」和「a」+「bc」不是同一份
  assert.notEqual(contentHash('ab', 'c'), contentHash('a', 'bc'));
});

test('pendingNotify: a finished video script never notified is new', () => {
  const [item] = pendingNotify([row()]);
  assert.deepEqual(item, { id: 'a', title: '标题', recordBy: '2026-12-05', publishOn: '2026-12-10', isNew: true });
});

test('pendingNotify: only 定稿 video scripts with a body are listed', () => {
  const out = pendingNotify([
    row({ id: 'draft', stage: 'draft' }),
    row({ id: 'refining', stage: 'refining' }),
    row({ id: 'recorded', stage: 'recorded' }),
    row({ id: 'image', kind: 'image' }),
    row({ id: 'empty', body: '  \n ' }),
    row({ id: 'archived', status: 'archived' }),
    row({ id: 'ok' }),
  ]);
  assert.deepEqual(out.map((x) => x.id), ['ok']);
});

test('pendingNotify: already notified and unchanged is left out; edited since is listed as changed', () => {
  const sent = contentHash('标题', '正文');
  assert.equal(pendingNotify([row({ notified_hash: sent })]).length, 0);
  const [item] = pendingNotify([row({ body: '正文改过', notified_hash: sent })]);
  assert.equal(item.isNew, false);
});

test('pendingNotify: earliest record-by first, undated last, then by title', () => {
  const out = pendingNotify([
    row({ id: 'none', record_by: null, title: '乙' }),
    row({ id: 'late', record_by: '2026-12-09' }),
    row({ id: 'early', record_by: '2026-12-02' }),
    row({ id: 'none2', record_by: null, title: '甲' }),
  ]);
  assert.deepEqual(out.map((x) => x.id), ['early', 'late', 'none2', 'none']);
});
