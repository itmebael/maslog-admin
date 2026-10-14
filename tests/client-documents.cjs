const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
let profile;
let storageError = null;
const user = { id: 42, full_name: 'Test Client', email: 'client@gmail.com', phone: '09123456789' };
const client = {
  storage: { from(bucket) {
    assert.equal(bucket, 'client-documents');
    return { createSignedUrl: async (path, seconds) => {
      assert.equal(seconds, 3600);
      if (storageError) return { error: storageError };
      return { data: { signedUrl: 'https://storage.example/' + path + '?token=test' } };
    } };
  } },
  auth: {
    getUser: async () => ({ data: { user: { email: user.email } } }),
    signOut: async () => {},
  },
  from(table) {
    return {
      select() { return this; },
      eq() { return this; },
      maybeSingle: async () => ({ data: table === 'roles' ? { id: 3 } : null }),
      insert(row) {
        if (table === 'client_profiles') {
          profile = { ...row, id: 9 };
          return Promise.resolve({ error: null });
        }
        return { select: () => ({ single: async () => ({ data: user }) }) };
      },
      order: async () => ({ data: [profile] }),
      in: async () => ({ data: [user] }),
    };
  },
};
function loadDb() {
  const context = {
    MaslogConfig: { getClient: () => client, sha256: async () => 'hash' },
    fetch: async (url, options) => {
      const body = JSON.parse(options.body);
      assert.equal(body.action, 'document');
      assert.equal(body.profileId, profile.id);
      assert.equal(body.token, 'test-session');
      const path = body.kind === 'selfie' ? profile.selfie_path : profile.valid_id_path;
      return {
        ok: !storageError,
        json: async () => storageError ? { error: storageError.message } : { signedUrl: 'https://storage.example/' + path + '?token=test' },
      };
    },
    localStorage: {
      setItem() { throw new Error('Browser storage must not be needed'); },
      getItem: () => null,
    },
  };
  context.MaslogConfig.getSession = () => ({ documentToken: 'test-session' });
  vm.createContext(context);
  vm.runInContext(fs.readFileSync('maslog-db.js', 'utf8'), context);
  return context.MaslogDB;
}
(async () => {
  const selfie = 'data:image/png;base64,c2VsZmll';
  const validId = 'data:image/png;base64,aWQ=';
  await loadDb().signUpClient({ email: user.email, password: 'password', firstName: 'Test', lastName: 'Client', phone: user.phone, gmailVerified: true, selfie, validId });
  assert.equal(profile.selfie_path, selfie);
  assert.equal(profile.valid_id_path, validId);
  const [registration] = await loadDb().listPendingClients();
  assert.equal(registration.userId, user.id);
  assert.equal(registration.selfie, selfie);
  assert.equal(registration.validId, validId);
  profile.selfie_path = 'auth-uid/USR-42-selfie.jpg';
  profile.valid_id_path = 'auth-uid/USR-42-valid-id.jpg';
  const [stored] = await loadDb().listPendingClients();
  assert.equal(stored.selfie, 'https://storage.example/auth-uid/USR-42-selfie.jpg?token=test');
  assert.equal(stored.validId, 'https://storage.example/auth-uid/USR-42-valid-id.jpg?token=test');
  storageError = new Error('Object not found');
  const [denied] = await loadDb().listPendingClients();
  assert.equal(denied.userId, user.id, 'An image access failure must not hide the registration');
  assert.equal(denied.selfie, '');
  assert.match(denied.selfieError, /Object not found/);
  storageError = null;
  profile.selfie_path = 'local-doc:OLD:selfie';
  assert.equal((await loadDb().listPendingClients())[0].selfie, '', 'Unavailable legacy photos must not resolve to another image');
  console.log('PASS: Submitted selfie and ID survive across browsers and stay linked to the user');
})().catch(error => { console.error(error); process.exitCode = 1; });
