import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SHOWCASE_LIMITS, emptyProfile } from '../src/lib/studio/showcase.ts';
import { pickOrg, planImport, readManifest } from './showcase-import-lib.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'showcase-import-'));
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]);
fs.writeFileSync(path.join(dir, 'a.jpg'), JPEG);
const base = { org: 'Vtax', profile: { ...emptyProfile(), name: 'Vtax 周会计' }, notes: [{ file: 'a.jpg', title: '标题', likes: '36', date: '10-21', isVideo: true }] };

test('a manifest resolves paths against its folder', () => {
  const m = readManifest(base, dir);
  assert.equal(m.org, 'Vtax');
  assert.equal(m.notes[0].file, path.join(dir, 'a.jpg'));
  assert.equal(m.notes[0].likes, '36');
});

test('an empty account name stops the import', () => {
  assert.throws(() => readManifest({ ...base, profile: { ...base.profile, name: ' ' } }, dir), /账号名称不能为空/);
});

test('too many notes stop the import', () => {
  const notes = Array.from({ length: SHOWCASE_LIMITS.notes + 1 }, () => base.notes[0]);
  assert.throws(() => readManifest({ ...base, notes }, dir), /最多/);
});

test('a missing image is named in the error', () => {
  assert.throws(() => readManifest({ ...base, notes: [{ ...base.notes[0], file: 'nope.jpg' }] }, dir), /nope\.jpg/);
});

test('the company must match exactly once', () => {
  assert.throws(() => pickOrg([], 'Vtax'), /找不到公司 Vtax/);
  assert.throws(() => pickOrg([{ id: '1', name: 'Vtax' }, { id: '2', name: 'Vtax' }], 'Vtax'), /有 2 家叫 Vtax 的公司/);
  assert.equal(pickOrg([{ id: '1', name: 'Vtax' }, { id: '2', name: 'Other' }], 'Vtax'), '1');
});

test('an import replaces the old notes and only deletes this company files', () => {
  const plan = planImport('org1', [{ id: 'r1', image_path: 'showcase/org1/note-aa.jpg' }, { id: 'r2', image_path: 'other/x.jpg' }], [{ file: 'a' }, { file: 'b' }, { file: 'c' }]);
  assert.deepEqual(plan.removeRows, ['r1', 'r2']);
  assert.deepEqual(plan.removeFiles, ['showcase/org1/note-aa.jpg']);
  assert.deepEqual(plan.insert.map((n) => n.position), [0, 1, 2]);
  for (const n of plan.insert) assert.match(n.path, /^showcase\/org1\/note-[0-9a-f]{12}\.jpg$/);
});
