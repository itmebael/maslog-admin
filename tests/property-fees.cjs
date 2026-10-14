const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const queries = [];
let queryError = null;
const context = { MaslogConfig: { getClient: () => ({ from(table) {
  queries.push(table);
  assert.equal(table, 'staff_properties');
  return { select: () => ({ order: async () => ({
    data: [{ id: 2, name: 'Cottage', price: '150', is_available: true,
      property_types: { code: 'cottage' }, staff_property_photos: [] }],
    error: queryError,
  }) }) };
} }) } };
vm.createContext(context);
vm.runInContext(fs.readFileSync('maslog-db.js', 'utf8'), context);
(async () => {
  const fees = await context.MaslogDB.loadStaffFees();
  assert.deepEqual(Object.keys(fees), ['properties']);
  assert.equal(fees.properties[0].price, 150);
  assert.equal(fees.properties[0].pictures.length, 5);
  assert.deepEqual(queries, ['staff_properties']);
  queryError = new Error('Catalog unavailable');
  await assert.rejects(() => context.MaslogDB.loadStaffFees(), /Catalog unavailable/);
  console.log('PASS: property catalog loads independently and propagates database errors');
})().catch(error => { console.error(error); process.exitCode = 1; });
