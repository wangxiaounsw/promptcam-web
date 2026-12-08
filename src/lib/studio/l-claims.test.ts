import { test } from 'node:test';
import assert from 'node:assert/strict';
import { claimsOf, cleanChecks, markClaims, openClaims, splitMark, stripMarks } from './l-claims.ts';

const body = [
  '# Title',
  '',
  'Intro line (F1).',
  '',
  '**[L]** Lenders differ here. Some **won\'t** proceed (F2).',
  '',
  'Fact first (F3). **[L]** Then the lender part.',
  '',
  '- **Amount.** [L] Often limited.',
].join('\n');

test('each [L] is one claim: from the mark to the end of its line, plain text, numbered in order', () => {
  const c = claimsOf(body, {});
  assert.deepEqual(c.map((x) => [x.n, x.text]), [
    [1, "Lenders differ here. Some won't proceed."],
    [2, 'Then the lender part.'],
    [3, 'Often limited.'],
  ]);
  assert.ok(c.every((x) => x.ok === null && x.note === null));
});

test('a claim stops at the next [L] on the same line', () => {
  const c = claimsOf('[L] One. [L] Two.', {});
  assert.deepEqual(c.map((x) => x.text), ['One.', 'Two.']);
});

test('a confirmation is kept by the sentence text: same text keeps it, edited text needs confirming again', () => {
  const key = claimsOf(body, {})[0].key;
  const checks = { [key]: { ok: true, note: null, by: 'u1', at: '2026-12-09T01:00:00Z' } };
  assert.equal(claimsOf(body, checks)[0].ok, true);
  assert.equal(claimsOf(body.replace('differ here', 'differ a lot'), checks)[0].ok, null);
  assert.equal(openClaims(body, checks), 2);
  assert.equal(openClaims('no marks', {}), 0);
});

test('an [L] line ending in a colon takes the list under it along (items with their own [L] stay separate)', () => {
  const b = '**[L]** Lenders weigh these:\n\n- **Time** trading (F2)\n- Cash flow\n- [L] Own claim.\n\nNext para.';
  assert.deepEqual(claimsOf(b, {}).map((x) => x.text), ['Lenders weigh these:\n- Time trading\n- Cash flow', 'Own claim.']);
});

test('a mark with nothing after it still needs confirming (the whole line is the sentence)', () => {
  assert.deepEqual(claimsOf('Lenders vary. [L]', {}).map((x) => x.text), ['Lenders vary.']);
  assert.equal(openClaims('[L]', {}), 1);
});

test('"wrong" still counts as open', () => {
  const key = claimsOf(body, {})[1].key;
  assert.equal(openClaims(body, { [key]: { ok: false, note: 'not true for trucks', by: null, at: null } }), 3);
});

test('stored checks: junk is dropped', () => {
  assert.deepEqual(cleanChecks(null), {});
  assert.deepEqual(cleanChecks([1]), {});
  assert.deepEqual(cleanChecks({ a: { ok: 'yes' }, b: { ok: true, note: 5 }, c: { ok: false, note: 'x', by: 'u', at: 't' } }), {
    b: { ok: true, note: null, by: null, at: null },
    c: { ok: false, note: 'x', by: 'u', at: 't' },
  });
});

test('markClaims swaps each [L] for a numbered marker; splitMark finds it; stripMarks removes it', () => {
  const m = markClaims(body);
  assert.ok(!m.includes('[L]'));
  assert.equal(m.match(/\uE000\d+\uE001/g)?.length, 3);
  const line = m.split('\n')[6];
  const s = splitMark(line);
  assert.deepEqual(s && [s.before, s.n, s.after], ['Fact first (F3).', 2, 'Then the lender part.']);
  assert.equal(splitMark('nothing here'), null);
  const lines = stripMarks(m).split('\n');
  assert.equal(lines[6], 'Fact first (F3). Then the lender part.');
  assert.equal(lines[8], '- **Amount.** Often limited.');
  assert.equal(lines[4], "Lenders differ here. Some **won't** proceed (F2).");
  assert.ok(!/[\uE000\uE001]/.test(stripMarks(m)));
});
