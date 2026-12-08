import { test } from 'node:test';
import assert from 'node:assert/strict';
import { approvalState, blankZhLine, countChanged, replaceLine, reviewable, toBlocks, carryZh, cleanBody, wasRecorded } from './review.ts';

const BODY = 'One.\nTwo.\n\nEnd.';
const ZH = '一。\n二。\n\n完。';

test('toBlocks splits on blank lines and keeps raw line numbers', () => {
  const blocks = toBlocks(BODY, ZH, BODY);
  assert.deepEqual(blocks.map((b) => b.lines.map((l) => l.i)), [[0, 1], [3]]);
  assert.deepEqual(blocks[0].lines[1], { i: 1, en: 'Two.', zh: '二。', before: null });
  assert.equal(countChanged(blocks), 0);
});

test('toBlocks marks a line the client changed, with the pushed wording', () => {
  const blocks = toBlocks('One.\nTwo!\n\nEnd.', ZH, BODY);
  assert.equal(blocks[0].lines[1].before, 'Two.');
  assert.equal(blocks[0].lines[0].before, null);
  assert.equal(countChanged(blocks), 1);
});

test('toBlocks ignores zh that does not line up, and compares with the pushed text by content', () => {
  const blocks = toBlocks(BODY, '一。\n二。', 'One.\nTwo.');
  // the pushed text had no third line: it reads as added, the first two as untouched
  assert.deepEqual(blocks.flatMap((b) => b.lines.map((l) => [l.zh, l.before])), [['', null], ['', null], ['', '']]);
  assert.equal(toBlocks(BODY, null, null)[1].lines[0].en, 'End.');
});

test('toBlocks tolerates CRLF and stray spaces', () => {
  const blocks = toBlocks('One. \r\nTwo.\r\n\r\nEnd.', ZH, BODY);
  assert.deepEqual(blocks.map((b) => b.lines.map((l) => l.en)), [['One.', 'Two.'], ['End.']]);
  assert.equal(countChanged(blocks), 0);
});

test('replaceLine swaps one line and flattens the new text', () => {
  assert.deepEqual(replaceLine(BODY, 1, '  Two,\n really. '), { value: 'One.\nTwo, really.\n\nEnd.', error: null });
  assert.deepEqual(replaceLine(BODY, 3, 'Done.'), { value: 'One.\nTwo.\n\nDone.', error: null });
});

test('replaceLine refuses empty text, blank lines, bad indexes and over-long text', () => {
  assert.ok(replaceLine(BODY, 1, '   ').error);
  assert.ok(replaceLine(BODY, 1, 42).error);
  assert.equal(replaceLine(BODY, 2, 'x').error, '找不到这一句，刷新一下再试'); // the blank separator
  assert.ok(replaceLine(BODY, 9, 'x').error);
  assert.ok(replaceLine(BODY, 1.5, 'x').error);
  assert.equal(replaceLine(BODY, 1, 'x'.repeat(500)).error, null);
  assert.ok(replaceLine(BODY, 1, 'x'.repeat(501)).error);
});

test('blankZhLine clears only the edited line, or drops zh that does not line up', () => {
  assert.equal(blankZhLine(ZH, BODY, 1), '一。\n\n\n完。');
  assert.equal(blankZhLine('一。', BODY, 1), null);
  assert.equal(blankZhLine(null, BODY, 1), null);
});

test('approvalState compares the approved fingerprint with the current body', () => {
  assert.equal(approvalState(null, null, 'h'), 'pending');
  assert.equal(approvalState('2026-12-01T00:00:00Z', 'h', 'h'), 'approved');
  assert.equal(approvalState('2026-12-01T00:00:00Z', 'old', 'h'), 'changed');
});

test('reviewable is unrecorded video scripts with text that the studio pushed for review', () => {
  const row = { kind: 'video', status: 'ready', stage: 'draft', body: 'x', review_base: 'x' };
  assert.ok(!reviewable({ ...row, review_base: null })); // not pushed for review: e.g. the client's own script
  assert.ok(reviewable(row));
  assert.ok(reviewable({ ...row, stage: 'final' }));
  assert.ok(!reviewable({ ...row, stage: 'recorded' }));
  assert.ok(!reviewable({ ...row, status: 'archived' }));
  assert.ok(!reviewable({ ...row, kind: 'image' }));
  assert.ok(!reviewable({ ...row, body: '  ' }));
});

test('after a whole-text edit, changed lines pair with what they replaced and extra lines count as added', () => {
  const base = 'One.\nTwo.\n\nThree.';
  const body = 'One.\nTwo, reworded.\nA new line.\n\nThree.';
  const lines = toBlocks(body, null, base).flatMap((b) => b.lines);
  assert.deepEqual(lines.map((l) => l.before), [null, 'Two.', '', null]);
  assert.equal(countChanged(toBlocks(body, null, base)), 2);
});

test('a deleted line does not mark its neighbours as changed', () => {
  const lines = toBlocks('One.\nThree.', null, 'One.\nTwo.\nThree.').flatMap((b) => b.lines);
  assert.deepEqual(lines.map((l) => l.before), [null, null]);
});

test('cleanBody keeps one sentence per line and one blank line between sections', () => {
  assert.equal(cleanBody('  One.  \r\n\r\n\r\n Two   words. \n\n').value, 'One.\n\nTwo words.');
  assert.ok(cleanBody('  \n ').error);
  assert.ok(cleanBody('x'.repeat(501)).error);
});

test('carryZh keeps the Chinese of untouched lines and blanks the rest', () => {
  assert.equal(carryZh('One.\nTwo.\n\nThree.', '一。\n二。\n\n三。', 'One.\nTwo changed.\nNew.\n\nThree.'), '一。\n\n\n\n三。');
  assert.equal(carryZh('One.', null, 'One.'), null);
});

test('a sent script counts as recorded once marked recorded or moved past recording', () => {
  const row = { kind: 'video', status: 'ready', stage: 'draft', body: 'Hi.', review_base: 'Hi.' };
  assert.equal(wasRecorded(row), false);
  assert.equal(wasRecorded({ ...row, status: 'recorded' }), true);
  assert.equal(wasRecorded({ ...row, stage: 'cut' }), true);
  assert.equal(wasRecorded({ ...row, stage: 'published' }), true);
  assert.equal(wasRecorded({ ...row, stage: 'published', status: 'archived' }), false);
  assert.equal(wasRecorded({ ...row, stage: 'published', review_base: null }), false);
});
