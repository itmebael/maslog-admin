const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const context = { MaslogConfig: { getSession: () => ({ userId: 7 }) } };
vm.createContext(context);
vm.runInContext(fs.readFileSync('maslog-db.js', 'utf8'), context);
const db = context.MaslogDB;
db.getBookingSettings = async () => ({ entranceFees: { adult: 999, child: 50, senior: 60 } });
let checkedIn = false;
db.listAdminBookings = async () => [
  { id: 1, code: 'BK1', status: 'confirmed', paymentStatus: 'pending', total: 500, adults: 2,
    lineItems: [{ item_type: 'entrance', line_total: 160 }], reviewedBy: 7,
    checkedInAt: checkedIn ? '2026-09-07T03:00:00Z' : null, checkedInBy: checkedIn ? 9 : null,
    reviewedAt: '2026-09-06T03:00:00Z', date: '2026-10-01', createdAt: '2026-09-01T00:00:00Z' },
  { id: 2, code: 'BK2', status: 'cancelled', paymentStatus: 'paid', total: 900, reviewedBy: 8 },
  { id: 3, code: 'BK3', status: 'pending', paymentStatus: 'pending', total: 300 },
];
db.listAdminWalkIns = async () => [
  { id: 1, code: 'WI1', cashierUserId: 7, status: 'completed', total: 200, entranceTotal: 80, propertyTotal: 120, createdAt: '2026-09-06T02:00:00Z' },
  { id: 2, code: 'WI2', cashierUserId: 8, status: 'completed', total: 100 },
];
(async () => {
  const beforeCheckIn = await db.listAdminTransactions();
  assert.equal(beforeCheckIn.find(row => row.code === 'BK1').status, 'confirmed');
  assert.equal(beforeCheckIn.filter(db.isRevenueTransaction).reduce((sum, row) => sum + row.total, 0), 800,
    'Confirmed bookings and completed walk-ins count toward revenue');
  checkedIn = true;
  const rows = await db.listAdminTransactions();
  assert.equal(rows.length, 5);
  const online = rows.find(row => row.code === 'BK1');
  assert.equal(online.date, '2026-09-07T03:00:00Z', 'Revenue belongs to the check-in date');
  assert.equal(online.createdAt, '2026-09-01T00:00:00Z', 'Keep the original booking date for Sales Monitoring');
  const salesHtml = fs.readFileSync('sales-monitoring.html', 'utf8');
  assert.match(salesHtml, /data-date-range data-default="all"/);
  const salesContext = { transactions: rows, MaslogDB: db };
  vm.createContext(salesContext);
  vm.runInContext(salesHtml.match(/salesRows = transactions[\s\S]*?;/)[0], salesContext);
  assert.equal(salesContext.salesRows.find(row => row.code === 'BK1').date, '2026-09-07T03:00:00Z', 'Sales history uses the date staff processed the booking');
  assert.equal(salesContext.salesRows.length, 3, 'Sales Monitoring counts only revenue transactions');
  assert.ok(!salesContext.salesRows.some(row => row.code === 'BK2'), 'Cancelled bookings must not appear in sales, even when paid');
  assert.ok(!salesContext.salesRows.some(row => row.code === 'BK3'), 'Pending bookings must not appear in sales');
  assert.equal(salesContext.salesRows.reduce((sum, row) => sum + row.total, 0), 800, 'Sales total excludes cancelled and pending amounts');
  assert.deepEqual(Array.from(online.staffUserIds), ['9', '7'], 'Both check-in staff and reviewer can find the booking');
  assert.equal(salesContext.salesRows.find(row => row.code === 'WI1').date, '2026-09-06T02:00:00Z', 'Walk-ins use their transaction date');
  assert.equal(online.entranceTotal, 160, 'Historical fees must survive rate changes');
  assert.equal(online.propertyTotal, 340);
  assert.equal(rows.filter(db.isRevenueTransaction).reduce((sum, row) => sum + row.total, 0), 800);
  const staff = await db.listStaffTransactions();
  assert.equal(staff.length, 1);
  assert.ok(staff.some(row => row.source === 'Walk-in'));
  assert.ok(staff.every(row => row.staffUserId === 7));
  for (const file of fs.readdirSync('.').filter(file => /\.(js|html)$/.test(file))) {
    const source = fs.readFileSync(file, 'utf8');
    const scripts = file.endsWith('.js') ? [source] : [...source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(match => match[1]);
    scripts.forEach(script => new vm.Script(script, { filename: file }));
  }
  console.log('PASS: mixed sources, staff ownership, revenue statuses, transaction dates, historical rates, and script syntax');
})().catch(error => { console.error(error); process.exitCode = 1; });
