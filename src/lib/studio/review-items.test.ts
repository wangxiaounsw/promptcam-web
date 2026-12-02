import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanDecision, cleanNote, cleanSources, pairParas, parseTopics, waitingCount } from './review-items.ts';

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
