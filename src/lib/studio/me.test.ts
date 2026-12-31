import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ORG_REF_COLUMNS, orgRef, ownAndViewing } from './me.ts';
import { pickViewingOrg } from './scope.ts';

/** 假的公司表：每行都带着不该给浏览器的字段，看它们会不会漏出去 */
const ORGS: Record<string, Record<string, unknown>> = {
  a: { id: 'a', name: '甲公司', note: '内部备注：甲公司欠款', style_prompt: '甲的风格', email_domains: ['jia.example'], voice_id: 'v-a', is_active: true },
  b: { id: 'b', name: '乙公司', note: '内部备注：乙公司续约中', style_prompt: '乙的风格', email_domains: ['yi.example'], voice_id: 'v-b', is_active: true },
};
function fakeDb() {
  const asked: string[] = [];
  const findOrg = async (id: string) => {
    asked.push(id);
    return { data: ORGS[id] ?? null, error: null };
  };
  return { asked, findOrg };
}

/** 和 requireStudioUser 同一条规则算出「正在看哪家」，再交给接口用的那个函数 */
function me(a: { isAdmin: boolean; ownOrgId: string | null; header?: string }, db = fakeDb()) {
  const requested = a.header ?? null;
  const orgId = pickViewingOrg({ isAdmin: a.isAdmin, ownOrgId: a.ownOrgId, requested, requestedExists: Boolean(requested && ORGS[requested]) });
  return ownAndViewing({ ownOrgId: a.ownOrgId, orgId }, db.findOrg);
}

test('a member of company A gets only A', async () => {
  const out = await me({ isAdmin: false, ownOrgId: 'a' });
  assert.deepEqual(out, { ownOrg: { id: 'a', name: '甲公司' }, viewing: { id: 'a', name: '甲公司' } });
  assert.ok(!JSON.stringify(out).includes('乙公司'));
});

test('a member of company B gets only B', async () => {
  const out = await me({ isAdmin: false, ownOrgId: 'b' });
  assert.deepEqual(out, { ownOrg: { id: 'b', name: '乙公司' }, viewing: { id: 'b', name: '乙公司' } });
  assert.ok(!JSON.stringify(out).includes('甲公司'));
});

test('a member who sends another company in the header still gets only their own', async () => {
  const db = fakeDb();
  const out = await me({ isAdmin: false, ownOrgId: 'a', header: 'b' }, db);
  assert.deepEqual(out, { ownOrg: { id: 'a', name: '甲公司' }, viewing: { id: 'a', name: '甲公司' } });
  assert.deepEqual(db.asked, ['a']); // 乙公司那行根本没查
});

test('an admin viewing another company still gets their own as ownOrg', async () => {
  const out = await me({ isAdmin: true, ownOrgId: 'a', header: 'b' });
  assert.deepEqual(out, { ownOrg: { id: 'a', name: '甲公司' }, viewing: { id: 'b', name: '乙公司' } });
});

test('no company gives null, and nothing is looked up', async () => {
  const db = fakeDb();
  const out = await me({ isAdmin: true, ownOrgId: null }, db);
  assert.deepEqual(out, { ownOrg: null, viewing: null });
  assert.deepEqual(db.asked, []);
  assert.equal(JSON.parse(JSON.stringify(out)).ownOrg, null);
});

test('an admin with no company can still view one', async () => {
  const out = await me({ isAdmin: true, ownOrgId: null, header: 'b' });
  assert.deepEqual(out, { ownOrg: null, viewing: { id: 'b', name: '乙公司' } });
});

test('the internal note and other company fields never reach the response', async () => {
  assert.equal(ORG_REF_COLUMNS, 'id, name'); // 查库时只要这两列
  // 就算库多给了列，出去的也只有 id 和 name
  for (const a of [{ isAdmin: false, ownOrgId: 'a' }, { isAdmin: true, ownOrgId: 'a', header: 'b' }]) {
    const out = await me(a);
    const text = JSON.stringify(out);
    for (const leak of ['note', '内部备注', 'style_prompt', 'email_domains', 'voice_id', 'is_active']) assert.ok(!text.includes(leak), leak);
    assert.deepEqual(Object.keys(out.ownOrg!), ['id', 'name']);
    assert.deepEqual(Object.keys(out.viewing!), ['id', 'name']);
  }
});

test('when the name lookup fails, ownOrg is left out rather than reported as no company', async () => {
  const failing = async () => ({ data: null, error: { message: 'timeout' } });
  const out = await ownAndViewing({ ownOrgId: 'a', orgId: 'a' }, failing);
  assert.equal(out.ownOrg, undefined);
  assert.ok(!('ownOrg' in JSON.parse(JSON.stringify(out))));
  const throwing = async () => {
    throw new Error('network');
  };
  assert.equal((await ownAndViewing({ ownOrgId: 'a', orgId: 'a' }, throwing)).ownOrg, undefined);
});

test('orgRef rejects rows without a usable id and name', () => {
  assert.equal(orgRef({ data: null, error: null }), null);
  assert.equal(orgRef({ data: { id: 'a' }, error: null }), null);
  assert.equal(orgRef({ data: { id: 'a', name: '甲公司' }, error: { message: 'x' } }), null);
});
