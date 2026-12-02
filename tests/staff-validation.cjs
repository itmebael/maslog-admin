const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const ctx = { MaslogConfig: { getSession() { return {role:'admin', userId:1}; }, getClient() { throw new Error('validated: database reached'); } } };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync('maslog-db.js', 'utf8'), ctx);
const valid = { firstName: 'José', middleName: 'Santos', lastName: 'Dela Cruz', phone: '09123456789', email: 'staff@example.com', password: 'Q7#mP2x!' };

(async () => {
  for (const editingId of [null, 7]) {
    for (const field of ['firstName', 'middleName', 'lastName']) {
      for (const name of ['Juan1', 'Juan!', 'a'.repeat(81), ...(field === 'middleName' ? [] : ['   '])]) {
        await assert.rejects(() => ctx.MaslogDB.saveStaffAccount({ ...valid, [field]: name }, editingId), /name must/);
      }
    }
    await assert.rejects(() => ctx.MaslogDB.saveStaffAccount({ ...valid, middleName: '' }, editingId), /validated: database reached/);
    for (const phone of ['0912345678', '091234567890', '0912345678a', '']) {
      await assert.rejects(() => ctx.MaslogDB.saveStaffAccount({ ...valid, phone }, editingId), /exactly 11/);
    }
    for (const password of ['Q7#mP2x', 'Q7#mP2x!Z']) {
      await assert.rejects(() => ctx.MaslogDB.saveStaffAccount({ ...valid, password }, editingId), /exactly 8/);
    }
    for (const password of ['12345678', 'password', 'abc123', 'Password', 'ABC123', 'Juan@1234', 'Ana@4321', 'Ana@1111', 'Admin!29']) {
      await assert.rejects(() => ctx.MaslogDB.saveStaffAccount({ ...valid, password }, editingId), /too common/);
    }
    await assert.rejects(() => ctx.MaslogDB.saveStaffAccount(valid, editingId), /validated: database reached/);
  }
  await assert.rejects(() => ctx.MaslogDB.saveStaffAccount({ ...valid, password: '' }, null), /exactly 8/);
  await assert.rejects(() => ctx.MaslogDB.saveStaffAccount({ ...valid, password: '' }, 7), /validated: database reached/);

  const html = fs.readFileSync('staff-account.html', 'utf8');
  const inputs = {};
  for (const id of ['performanceFrom', 'performanceTo', 'performancePeriod']) {
    inputs[id] = { value: '', addEventListener() {}, setCustomValidity(message) { this.error = message; } };
  }
  ctx.document = { getElementById: id => inputs[id] };
  vm.runInContext(html.slice(html.indexOf('    function dateInputValue('), html.indexOf('    function renderPerformance(')), ctx);
  inputs.performancePeriod.value = 'custom';
  inputs.performanceFrom.value = '2020-01-20';
  inputs.performanceTo.value = '2020-01-10';
  assert.equal(ctx.performanceRange(), null, 'Reversed custom ranges must be rejected, not swapped');
  assert.equal(inputs.performanceFrom.max, '2020-01-10');
  assert.equal(inputs.performanceTo.min, '2020-01-20');
  assert.match(inputs.performanceFrom.error, /earlier than or equal/);
  inputs.performanceFrom.value = '2020-01-10';
  const equal = ctx.performanceRange();
  assert.ok(equal && equal.from <= equal.to, 'Same-day ranges remain valid');
  assert.equal(inputs.performanceFrom.error, '');
  inputs.performanceFrom.value = '2020-01-01';
  assert.ok(ctx.performanceRange(), 'Earlier From date remains valid');

  for (const match of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
    if (match[1].trim()) new vm.Script(match[1]);
  }
  console.log('PASS: add/edit name, phone, password validation; optional edit password; ordered custom dates and script syntax');
})().catch(error => { console.error(error); process.exitCode = 1; });
