import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DISAGREE_GRACE_MS, archiveReason, categoriesOf, cleanDecision, cleanNote, cleanSources, defaultFilter, filterCounts, matchesFilter, pairParas, parseTopics, waitingCount,
} from './review-items.ts';

test('a decision is one of the three, or null to take it back', () => {
  assert.equal(cleanDecision('agree').value, 'agree');
  assert.equal(cleanDecision(null).value, null);
  assert.equal(cleanDecision(null).error, null);
  assert.ok(cleanDecision('maybe').error);
});

test('a note needs text and has a length cap', () => {
  assert.equal(cleanNote('  ok  ').value, 'ok');
  assert.ok(cleanNote('   ').error);
  assert.ok(cleanNote('x'.repeat(2001)).error);
});

test('topics are one per line, with an optional explanation after a bar', () => {
  assert.deepEqual(parseTopics('First topic\n\nSecond ｜ why it matters\nThird | another').value, [
    { title: 'First topic', body: '' }, { title: 'Second', body: 'why it matters' }, { title: 'Third', body: 'another' },
  ]);
  assert.ok(parseTopics('').error);
  assert.ok(parseTopics('| no title').error);
});

test('waiting counts only items with no decision yet', () => {
  assert.equal(waitingCount([{ decision: null }, { decision: 'later' }, { decision: 'agree' }]), 1);
});

test('waiting leaves out archived items', () => {
  assert.equal(waitingCount([{ decision: null, archived: '已发布' }, { decision: null, archived: null }]), 1);
});

const NOW = Date.parse('2026-12-07T10:00:00Z');
const base = { id: 'a', decision: null, decidedAt: null, doneRef: null, archivedAt: null } as const;
const ago = (ms: number) => new Date(NOW - ms).toISOString();

test('a topic written into an episode is archived with the episode number', () => {
  assert.equal(archiveReason({ ...base, kind: 'topic', decision: 'agree', doneRef: 'ep07' }, NOW, null), '已写成第 07 集');
});

test('a declined topic stays for a day, then is archived', () => {
  const t = { ...base, kind: 'topic', decision: 'disagree' } as const;
  assert.equal(archiveReason({ ...t, decidedAt: ago(DISAGREE_GRACE_MS - 1000) }, NOW, null), null);
  assert.equal(archiveReason({ ...t, decidedAt: ago(DISAGREE_GRACE_MS) }, NOW, null), '不做');
});

test('agreed and later topics are never archived on their own', () => {
  assert.equal(archiveReason({ ...base, kind: 'topic', decision: 'later', decidedAt: ago(30 * DISAGREE_GRACE_MS) }, NOW, null), null);
  assert.equal(archiveReason({ ...base, kind: 'topic', decision: 'agree', decidedAt: ago(30 * DISAGREE_GRACE_MS) }, NOW, null), null);
});

test('articles and carousels are archived once published, not when agreed', () => {
  assert.equal(archiveReason({ ...base, kind: 'article', decision: 'agree' }, NOW, null), null);
  assert.equal(archiveReason({ ...base, kind: 'article', archivedAt: ago(0) }, NOW, null), '已发布');
  assert.equal(archiveReason({ ...base, kind: 'carousel', archivedAt: ago(0) }, NOW, null), '已发布');
});

test('only the newest direction stays; older ones are replaced', () => {
  assert.equal(archiveReason({ ...base, kind: 'direction', id: 'new' }, NOW, 'new'), null);
  assert.equal(archiveReason({ ...base, kind: 'direction', id: 'old' }, NOW, 'new'), '已被新方向替代');
});

test('filter counts cover live items only, and the default skips an empty waiting list', () => {
  const items = [
    { decision: null, archived: null }, { decision: 'agree', archived: null }, { decision: 'agree', archived: '已发布' },
    { decision: 'later', archived: null },
  ] as const;
  assert.deepEqual(filterCounts([...items]), { waiting: 1, agree: 1, disagree: 0, later: 1, all: 3 });
  assert.equal(defaultFilter(filterCounts([...items])), 'waiting');
  assert.equal(defaultFilter(filterCounts([{ decision: 'agree', archived: null }])), 'all');
  assert.ok(matchesFilter({ decision: 'later' }, 'later'));
  assert.ok(!matchesFilter({ decision: 'later' }, 'waiting'));
});

test('agreed but with sentences Tony has not confirmed counts as waiting, not agreed', () => {
  const open = { decision: 'agree' as const, claims: [{ ok: true }, { ok: null }] };
  const done = { decision: 'agree' as const, claims: [{ ok: true }] };
  assert.ok(matchesFilter(open, 'waiting'));
  assert.ok(!matchesFilter(open, 'agree'));
  assert.ok(matchesFilter(done, 'agree'));
  assert.ok(!matchesFilter(done, 'waiting'));
  assert.ok(matchesFilter({ decision: 'agree', claims: [{ ok: false }] }, 'waiting'));
  assert.ok(matchesFilter({ decision: 'later', claims: [{ ok: null }] }, 'later'));
  assert.equal(waitingCount([{ ...open, archived: null }, { ...done, archived: null }]), 1);
});

test('categories are listed once each, in order, skipping empty ones', () => {
  assert.deepEqual(categoriesOf([{ category: '车贷' }, { category: null }, { category: '生意贷款' }, { category: '车贷' }]), ['车贷', '生意贷款']);
});

test('paragraphs pair with their Chinese only when the counts match', () => {
  assert.deepEqual(pairParas('One.\n\nTwo.', '一。\n\n…'), [{ en: 'One.', zh: '一。' }, { en: 'Two.', zh: '' }]);
  assert.deepEqual(pairParas('One.\n\nTwo.', '一。'), [{ en: 'One.', zh: '' }, { en: 'Two.', zh: '' }]);
  assert.deepEqual(pairParas('One.', null), [{ en: 'One.', zh: '' }]);
});

test('sources keep well-formed rows and only https links', () => {
  assert.deepEqual(cleanSources([{ id: 'F3', fact: 'x', source: 's', date: 'd', url: 'javascript:alert(1)' }, { id: 'nope' }, null]), [
    { id: 'F3', fact: 'x', source: 's', date: 'd', url: null, shot: null },
  ]);
  assert.deepEqual(cleanSources('junk'), []);
});
