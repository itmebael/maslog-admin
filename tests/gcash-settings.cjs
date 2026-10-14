const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
let saved = { id: 1, account_name: 'Resort', account_number: '09123456789', qr_image_path: '' };
let lookupError = null;
let writeError = null;
let writes = 0;
const context = { MaslogConfig: {
  getSession: () => ({ userId: 7 }),
  getClient: () => ({ from(table) {
    assert.equal(table, 'gcash_settings');
    return {
      select: () => ({ limit: () => ({ maybeSingle: async () => ({ data: saved, error: lookupError }) }) }),
      update: row => ({ eq: async (key, id) => {
        assert.equal(key, 'id');
        assert.equal(id, saved.id);
        writes++;
        if (!writeError) saved = { ...saved, ...row };
        return { error: writeError };
      } }),
      insert: async row => { writes++; saved = { id: 2, ...row }; return {}; },
    };
  } }),
} };
vm.createContext(context);
vm.runInContext(fs.readFileSync('maslog-db.js', 'utf8'), context);
const db = context.MaslogDB;
const settings = { gcashName: ' Maslog ', gcashNumber: '09123456789', gcashQr: 'data:image/png;base64,' + 'A'.repeat(600) };
(async () => {
  await db.saveGcashSettings(settings);
  assert.equal((await db.getGcashSettings()).gcashQr, settings.gcashQr);
  assert.equal(saved.account_name, 'Maslog');
  await db.saveGcashSettings({ ...settings, gcashQr: '' });
  assert.equal((await db.getGcashSettings()).gcashQr, '');
  const before = writes;
  for (const gcashNumber of ['', '09123', '08123456789', '0912345678a']) {
    await assert.rejects(db.saveGcashSettings({ ...settings, gcashNumber }), /mobile number/);
  }
  await assert.rejects(db.saveGcashSettings({ ...settings, gcashName: ' ' }), /account name/);
  lookupError = new Error('Read unavailable');
  await assert.rejects(db.saveGcashSettings(settings), /Read unavailable/);
  assert.equal(writes, before, 'Failed reads and invalid input must never write');
  lookupError = null;
  writeError = new Error('Save unavailable');
  await assert.rejects(db.saveGcashSettings(settings), /Save unavailable/);
  assert.equal(saved.qr_image_path, '');
  writeError = null;
  saved = null;
  await db.saveGcashSettings(settings);
  assert.equal((await db.getGcashSettings()).gcashNumber, settings.gcashNumber);
  console.log('PASS: GCash save/load, image removal, validation, insert, and database failures');
})().catch(error => { console.error(error); process.exitCode = 1; });
