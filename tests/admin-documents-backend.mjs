import assert from 'node:assert/strict';
import { createHash, webcrypto } from 'node:crypto';
import { createHandler } from '../supabase/functions/admin-documents/handler.mjs';
globalThis.crypto ??= webcrypto;
const hash = value => createHash('sha256').update(value).digest('hex');
const user = { id: 1, email: 'admin@maslog.com', full_name: 'Admin', status: 'active', password_hash: hash('test-password'), roles: { role_code: 'admin' } };
const sessions = new Map();
let signCalls = 0;
let missing = false;
const client = {
  from(table) {
    const filters = {};
    let operation = 'select';
    let patch;
    const query = {
      select() { return query; },
      eq(key, value) { filters[key] = value; return query; },
      insert: async row => { sessions.set(row.token_hash, row); return {}; },
      update(row) { operation = 'update'; patch = row; return query; },
      delete() { operation = 'delete'; return query; },
      maybeSingle: async () => {
        if (table === 'users' && operation === 'update') {
          if (filters.id !== user.id || filters.password_hash !== user.password_hash) return { data: null };
          Object.assign(user, patch);
          return { data: { id: user.id } };
        }
        if (table === 'users') return { data: (filters.email === user.email || filters.id === user.id) ? user : null };
        if (table === 'admin_document_sessions') return { data: sessions.get(filters.token_hash) || null };
        if (table === 'client_profiles') return { data: filters.id === 10 ? { selfie_path: 'uid/selfie.jpg', valid_id_path: 'uid/id.jpg' } : null };
        throw new Error('Unexpected table');
      },
      then(resolve) {
        if (operation === 'delete') sessions.delete(filters.token_hash);
        if (operation === 'update') Object.assign(user, patch);
        return Promise.resolve({}).then(resolve);
      },
    };
    return query;
  },
  storage: { from(bucket) {
    assert.equal(bucket, 'client-documents');
    return { createSignedUrl: async (path, seconds) => {
      signCalls++;
      assert.equal(seconds, 900);
      return missing ? { error: new Error('Missing') } : { data: { signedUrl: 'https://example/' + path } };
    } };
  } },
};
const handler = createHandler(client);
async function request(body) {
  const response = await handler(new Request('https://example/functions/admin-documents', { method: 'POST', body: JSON.stringify(body) }));
  return { status: response.status, body: await response.json() };
}
assert.equal((await request({ action: 'login', email: user.email, password: 'wrong' })).status, 401);
user.roles.role_code = 'client';
assert.equal((await request({ action: 'login', email: user.email, password: 'test-password' })).status, 401);
user.roles.role_code = 'admin';
const login = await request({ action: 'login', email: user.email, password: 'test-password' });
assert.equal(login.status, 200);
assert.equal(login.body.session.email, 'admin@maslog.com');
assert.equal(login.body.session.password_hash, undefined);
const token = login.body.session.documentToken;
assert.equal(sessions.has(token), false, 'Only token hashes may be stored');
const doc = { action: 'document', token, profileId: 10, kind: 'selfie', path: 'another-user/stolen.jpg' };
assert.equal((await request(doc)).body.signedUrl, 'https://example/uid/selfie.jpg', 'Use database path, never caller-supplied path');
assert.equal((await request({ ...doc, kind: 'validId' })).body.signedUrl, 'https://example/uid/id.jpg');
assert.equal((await request({ ...doc, token: '0'.repeat(64) })).status, 401);
assert.equal((await request({ ...doc, profileId: 11 })).status, 404);
user.status = 'inactive';
const before = signCalls;
assert.equal((await request(doc)).status, 401);
assert.equal(signCalls, before);
user.status = 'active';
user.password_hash = hash('new-password');
assert.equal((await request(doc)).status, 401);
user.password_hash = hash('test-password');
const saved = sessions.get(hash(token));
const expiry = saved.expires_at;
saved.expires_at = '2000-01-01T00:00:00Z';
assert.equal((await request(doc)).status, 401);
saved.expires_at = expiry;
missing = true;
assert.equal((await request(doc)).status, 404);
missing = false;
const change = { action: 'changePassword', token, currentPassword: 'test-password', newPassword: 'StrongPassword!234' };
assert.equal((await request({ ...change, token: '0'.repeat(64) })).status, 401);
assert.equal((await request({ ...change, currentPassword: 'incorrect' })).status, 400);
for (const newPassword of ['Short!1Aa', 'alllowercase!123', 'ALLUPPERCASE!123', 'MissingNumbers!Abc', 'MissingSymbol123']) {
  assert.equal((await request({ ...change, newPassword })).status, 400);
}
assert.equal(user.password_hash, hash('test-password'));
assert.equal((await request(change)).status, 200);
assert.equal(user.password_hash, hash(change.newPassword));
assert.equal((await request(doc)).status, 401, 'Password change invalidates existing sessions');
assert.equal((await request({ action: 'login', email: user.email, password: 'test-password' })).status, 401);
assert.equal((await request({ action: 'login', email: user.email, password: change.newPassword })).status, 200);
assert.equal((await request({ action: 'logout', token })).status, 200);
assert.equal((await request(doc)).status, 401);
console.log('PASS: existing admin password login, signed documents, access rejection, expiry, password changes and logout');
