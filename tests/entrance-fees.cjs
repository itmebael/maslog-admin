const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

let rows = [
  { fee_key: 'adult', amount: '150' },
  { fee_key: 'child', amount: '100' },
  { fee_key: 'senior', amount: '75' },
  { fee_key: 'infant', amount: '0' },
];
let saveError = null;
const context = { MaslogConfig: { getSession: () => null, getClient: () => ({ from(table) {
  if (table === 'admin_entrance_fees') return {
    select: async () => ({ data: rows }),
    upsert: async updates => {
      if (saveError) return { error: saveError };
      rows = rows.map(row => updates.find(update => update.fee_key === row.fee_key) || row);
      return {};
    },
  };
  if (table === 'booking_settings') return {
    select: () => ({ limit: () => ({ maybeSingle: async () => ({ data: { entrance_adult: 80 } }) }) }),
  };
  if (table === 'unavailable_dates') return { select: () => ({ order: async () => ({ data: [] }) }) };
  throw new Error(`Unexpected table: ${table}`);
} }) } };
vm.createContext(context);
vm.runInContext(fs.readFileSync('maslog-db.js', 'utf8'), context);
const db = context.MaslogDB;
db.getGcashSettings = async () => ({});

(async () => {
  await db.saveAdminEntranceFees({ adult: '200', child: '120', senior: '90', infant: '0' });
  const staffRates = await db.getAdminEntranceFees();
  const clientRates = (await db.getBookingSettings()).entranceFees;
  assert.equal(staffRates.adult, 200);
  assert.deepEqual(clientRates, staffRates, 'Bookings must use the same saved rates as walk-ins');
  assert.equal(clientRates.infant, 0);
  for (const adult of ['', -1, 'invalid', null]) {
    await assert.rejects(() => db.saveAdminEntranceFees({ adult }));
  }
  saveError = new Error('Save failed');
  await assert.rejects(() => db.saveAdminEntranceFees({ adult: 250 }), /Save failed/);
  assert.equal((await db.getAdminEntranceFees()).adult, 200);
  console.log('PASS: shared staff/client entrance rates, zero fees, validation, and save failures');
})().catch(error => { console.error(error); process.exitCode = 1; });
