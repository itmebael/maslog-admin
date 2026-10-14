const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const storage = new Map();
const localStorage = {
  getItem: key => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, value),
  removeItem: key => storage.delete(key),
};
function loadPage() {
  const redirects = [];
  const listeners = {};
  const ctx = {
    localStorage,
    location: { pathname: '/admin-dashboard.html', replace: url => redirects.push(url) },
    document: { readyState: 'complete', querySelector: () => null, documentElement: { classList: { add() {} } } },
    addEventListener: (name, fn) => { listeners[name] = fn; },
    MaslogDB: { countPendingBookings: async () => 0 },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync('supabase-config.js', 'utf8'), ctx);
  return { ctx, redirects, listeners, guard() { vm.runInContext(fs.readFileSync('portal-nav.js', 'utf8'), ctx); } };
}
const first = loadPage();
first.ctx.MaslogConfig.saveSession({ userId: 1, role: 'admin' });
for (let refresh = 0; refresh < 3; refresh++) {
  const page = loadPage();
  page.guard();
  assert.equal(page.ctx.MaslogConfig.getSession().userId, 1);
  assert.deepEqual(page.redirects, []);
}
storage.set('maslog_session_v2', JSON.stringify({ userId: 2, role: 'staff' }));
const admin = loadPage();
admin.guard();
assert.equal(admin.ctx.MaslogConfig.getSession().userId, 1, 'Shared Staff session cannot replace Admin');
assert.deepEqual(admin.redirects, []);
admin.ctx.MaslogConfig.clearSession();
assert.equal(JSON.parse(storage.get('maslog_session_v2')).role, 'staff', 'Admin logout preserves Staff session');
admin.listeners.pageshow({ persisted: true });
assert.deepEqual(admin.redirects, ['index.html']);
const loggedOut = loadPage();
loggedOut.guard();
assert.deepEqual(loggedOut.redirects, ['index.html']);
storage.clear();
storage.set('maslog_session_v2', JSON.stringify({ userId: 3, role: 'admin' }));
const legacy = loadPage();
legacy.guard();
assert.deepEqual(legacy.redirects, []);
assert.equal(JSON.parse(storage.get('maslog_admin_session_v2')).userId, 3);
legacy.ctx.MaslogConfig.clearSession();
assert.equal(legacy.ctx.MaslogConfig.getSession(), null, 'Logout cannot restore the legacy Admin session');
storage.set('maslog_admin_session_v2', 'invalid json');
const invalid = loadPage();
invalid.guard();
assert.deepEqual(invalid.redirects, ['index.html']);
console.log('PASS: repeated refresh, independent Admin session, legacy migration, explicit logout, history restore, invalid session rejection');
