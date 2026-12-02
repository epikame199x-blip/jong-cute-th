import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from './server.mjs';
import { buildDaySheetCsv } from './public/day-sheet.js';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createFinance } from './finance.mjs';

test('finance uses Bangkok payment day, snapshots costs and reconciles cash', () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec('CREATE TABLE bookings(code TEXT,shop TEXT,date TEXT,status TEXT,bill TEXT,resource TEXT)');
    const finance = createFinance(db,'salon',() => new Date('2026-12-02T17:30:00Z'), (condition,message) => assert.ok(condition,message));
    const salon = { services: [{id:'cut'}], resources: [{name:'ช่างต้น'}] };
    finance.saveSettings({ serviceCosts:{cut:4000}, rates:{'ช่างต้น':20} },salon);
    const row = { code:'sample', service:'cut', resource:'ช่างต้น', base:350 };
    const bill = { paidAt:'2026-12-02T17:30:00.000Z', method:'cash', total:330, discount:20 };
    db.prepare('INSERT INTO bookings VALUES(?,?,?,?,?,?)').run(row.code,'salon','2026-12-02','paid',JSON.stringify(bill),row.resource);
    finance.recordCosts(row,bill);
    finance.saveSettings({serviceCosts:{cut:8000},rates:{'ช่างต้น':10}},salon);
    assert.equal(finance.report('2026-12-02').revenue,0);
    const day = '2026-12-03';
    const expense = { category:'supplies', method:'cash', amount:10000, note:'ซื้อแชมพู', requestId:'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' };
    finance.addExpense(day,expense);
    finance.addExpense(day,expense);
    finance.close(day,{opening:5000,counted:27000});
    const result = finance.report(day);
    assert.deepEqual([result.revenue,result.expenseTotal,result.cashFlow,result.estimate,result.commission,result.closing.variance],
      [33000,10000,23000,22400,6600,-1000]);
    finance.voidExpense(day,result.expenses[0].id);
    assert.equal(finance.report(day).expenseTotal,0);
    const payout = { stylist:'ช่างต้น', method:'cash', codes:[row.code] };
    assert.equal(finance.commissionRows(day,day)[0].payout,null);
    finance.payCommission(day,day,payout,day);
    assert.equal(finance.commissionRows(day,day)[0].payoutMethod,'cash');
    assert.throws(() => finance.payCommission(day,day,payout,day), /รายการค่าคอมเปลี่ยน/);
    const settled = finance.report(day);
    assert.equal(settled.expenseTotal,6600);
    assert.equal(settled.cashExpenses,6600);
    assert.equal(settled.estimate,result.estimate);
  } finally { db.close(); }
});

test('startup backup is a standalone readable SQLite database', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'jong-backup-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const app = createServer(':memory:', () => new Date('2026-12-02T02:00:00Z'), true, {
    accounts: { owner: { role: 'owner', password: 'owner-test-password' } }, backupDirectory: directory
  });
  await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
  await new Promise(resolve => app.close(resolve));
  const [file] = await readdir(directory);
  const copy = new DatabaseSync(join(directory, file), { readOnly: true });
  try {
    assert.equal(copy.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    assert.ok(copy.prepare('SELECT COUNT(*) AS count FROM bookings').get().count > 0);
  } finally { copy.close(); }
});

test('staff routes require a session and settings require the owner role', async t => {
  const app = createServer(':memory:', undefined, false, { accounts: {
    owner: { role: 'owner', password: 'owner-test-password' },
    staff: { role: 'staff', password: 'staff-test-password' }
  } });
  await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
  t.after(() => app.close());
  const base = `http://127.0.0.1:${app.address().port}/api`;
  assert.equal((await fetch(base + '/staff/customers')).status, 401);
  assert.equal((await fetch(base + '/shops')).status, 200);
  for (const username of ['staff','owner']) {
    const login = await fetch(base + '/session', { method: 'POST', body: JSON.stringify({ username, password: `${username}-test-password` }) });
    assert.equal(login.status, 200);
    const headers = { cookie: login.headers.get('set-cookie').split(';')[0] };
    assert.equal((await fetch(base + '/staff/customers', { headers })).status, 200);
    assert.equal((await fetch(base + '/staff/settings', { method: 'PUT', headers, body: '{}' })).status, username === 'owner' ? 409 : 403);
    assert.equal((await fetch(base + '/staff/finance?date=2026-12-02', { headers })).status, username === 'owner' ? 200 : 403);
    assert.equal((await fetch(base + '/staff/inventory', { headers })).status, username === 'owner' ? 200 : 403);
    assert.equal((await fetch(base + '/staff/finance/commissions?from=2026-12-01&to=2026-12-02', { headers })).status, username === 'owner' ? 200 : 403);
    await fetch(base + '/session', { method: 'DELETE', headers });
    assert.equal((await fetch(base + '/staff/customers', { headers })).status, 401);
  }
});

test('day sheet includes closures and preserves quoted Thai values as text', () => {
  const date = '2026-12-02';
  const csv = buildDaySheetCsv(date, [{ time: '13:00', end: '14:00', name: 'คุณ "เอ"', phone: '0812345678', note: '=1+1' }],
    [{ start: '12:00', end: '13:00', resource: 'ช่างต้น' }], {});
  assert.ok(csv.indexOf('ช่วงพักช่าง') < csv.indexOf('นัดหมาย'));
  assert.ok(csv.includes('"คุณ ""เอ"""'));
  assert.ok(csv.includes("\"'0812345678\""));
  assert.ok(csv.includes("\"'=1+1\""));
});

test('customer booking, capacity, staff check-in and atomic payment', async (t) => {
  const app = createServer(':memory:', () => new Date('2026-12-02T02:00:00Z'), false);
  await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
  t.after(() => app.close());
  const base = `http://127.0.0.1:${app.address().port}`;
  async function call(path, method = 'GET', data) {
    const response = await fetch(`${base}/api${path}`, {
      method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
    });
    return [response.status, await response.json()];
  }
  const [, shops] = await call('/shops');
  assert.deepEqual(shops.map(shop => shop.id), ['salon']);
  const date = '2026-12-02';
  const booking = { shop: 'salon', service: 'cut', date, time: '10:00', party: 1, name: 'ทดสอบ', phone: '0812345678' };
  assert.equal((await call(`/slots?shop=grill&service=table&party=1&date=${date}`))[0], 400);
  assert.equal((await call('/bookings', 'POST', { ...booking, time: '08:00' }))[0], 400);
  const simultaneous = await Promise.all(Array.from({ length: 4 }, () => call('/bookings', 'POST', booking)));
  assert.deepEqual(simultaneous.map(([status]) => status).sort(), [201, 201, 201, 409]);
  const [, reservation] = simultaneous.find(([status]) => status === 201);
  const [, other] = simultaneous.find(([status, row]) => status === 201 && row.code !== reservation.code);
  const moving = `/staff/bookings/${other.code}/schedule`;
  const nextDate = '2026-12-03';
  assert.equal((await call(moving, 'PATCH', { date, time: '10:30', resource: reservation.resource }))[0], 409);
  const [, available] = await call(`/slots?${new URLSearchParams({ shop: 'salon', service: 'cut', party: 1, date, resource: other.resource, staff: '1', code: other.code })}`);
  assert.ok(available.includes('10:30'));
  const [, moved] = await call(moving, 'PATCH', { date: nextDate, time: '14:00', resource: reservation.resource });
  assert.equal(moved.code, other.code);
  assert.equal(moved.end, '15:00');
  assert.equal(moved.date, nextDate);
  assert.equal(moved.resource, reservation.resource);
  const [, previousDay] = await call(`/staff?shop=salon&date=${date}`);
  assert.equal(previousDay.bookings.some(row => row.code === other.code), false);
  assert.equal((await call('/lookup', 'POST', { code: reservation.code, phone: '0899999999' }))[0], 404);
  assert.equal((await call('/lookup', 'POST', { code: reservation.code, phone: booking.phone }))[1].code, reservation.code);
  assert.equal((await call(`/staff/bookings/${reservation.code}`, 'PATCH', { status: 'arrived' }))[0], 200);
  const bill = { items: [{ id: 'facial', quantity: 2 }], discount: 100, method: 'transfer' };
  const stock = '/staff/inventory';
  const [, firstStock] = await call(stock,'PUT',{name:'A แชมพู',unit:'มล.',threshold:1000,recipe:{cut:1500},product:''});
  const shampoo = firstStock.items[0].id;
  const [, secondStock] = await call(stock,'PUT',{name:'B สินค้าหน้าร้าน',unit:'ชิ้น',threshold:1000,recipe:{},product:'facial'});
  const retail = secondStock.items[1].id;
  const receive = { id:shampoo,kind:'receive',quantity:3500,note:'รับเข้า',requestId:'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' };
  await call(stock+'/move','POST',receive);
  await call(stock+'/move','POST',receive);
  assert.equal((await call(`/staff/bookings/${reservation.code}/bill`, 'POST', bill))[0],409);
  assert.equal((await call(stock))[1].items[0].quantity,3500);
  await call(stock+'/move','POST',{...receive,id:retail,quantity:2000,requestId:'bbbbbbbb-cccc-dddd-eeee-ffffffffffff'});
  const [, paid] = await call(`/staff/bookings/${reservation.code}/bill`, 'POST', bill);
  assert.equal(paid.total, 650);
  assert.equal((await call(`/staff/bookings/${reservation.code}/bill`, 'POST', bill))[0], 409);
  assert.deepEqual((await call(stock))[1].items.map(row=>row.quantity),[2000,0]);
  const [, dashboard] = await call(`/staff?shop=salon&date=${date}`);
  assert.equal(dashboard.bookings.find(row => row.code === reservation.code).status, 'paid');
  assert.equal(dashboard.revenue, 650);
  const [, daily] = await call(`/staff/finance?date=${date}`);
  assert.equal(daily.payments.transfer, 65000);
  assert.equal(daily.missingCosts, 1);
  assert.equal((await call('/cancel', 'POST', { code: reservation.code, phone: booking.phone }))[0], 409);
  assert.equal((await call(`/staff/bookings/${reservation.code}/schedule`, 'PATCH', { date, time: '14:00', resource: other.resource }))[0], 409);
  assert.equal((await call('/cancel', 'POST', { code: other.code, phone: booking.phone }))[0], 200);
  assert.equal((await call('/bookings', 'POST', booking))[0], 201);
  const salon = shops[0];
  const settings = { ...salon, name: 'ร้านทดสอบ', hours: [9, 19], services: [
    ...salon.services.map(service => ({ ...service, price: 450 })),
    { name: 'จัดทรงพิเศษ', price: 800, duration: 90 }
  ] };
  assert.equal((await call('/staff/settings', 'PUT', { ...settings, hours: [11, 20] }))[0], 409);
  const [saved, changed] = await call('/staff/settings', 'PUT', settings);
  assert.equal(saved, 200);
  assert.equal(changed.services.length, salon.services.length + 1);
  assert.equal((await call('/staff/settings', 'PUT', settings))[0], 409);
  assert.equal((await call('/shops'))[1][0].name, settings.name);
  const [, newBooking] = await call('/bookings', 'POST', { ...booking, date: nextDate, time: '09:00' });
  assert.equal(newBooking.base, 450);
  assert.equal((await call('/lookup', 'POST', { code: reservation.code, phone: booking.phone }))[1].base, 350);
  const person = { name: 'ช่างใหม่', role: 'ช่างทำผม' };
  const [, expanded] = await call('/staff/settings', 'PUT', { ...changed, resources: [...changed.resources, person] });
  const block = { resource: person.name, date: nextDate, start: '12:00', end: '13:00' };
  const [created, pause] = await call('/staff/blocks', 'POST', block);
  assert.equal(created, 201);
  const requested = { ...booking, date: nextDate, resource: person.name, time: '11:30' };
  assert.equal((await call('/bookings', 'POST', requested))[0], 409);
  assert.equal((await call('/bookings', 'POST', { ...requested, resource: changed.resources[0].name }))[0], 201);
  assert.equal((await call('/staff/unblock', 'POST', { id: pause.id }))[0], 200);
  const [, confirmed] = await call('/bookings', 'POST', requested);
  assert.equal(confirmed.resource, person.name);
  const reduced = { ...expanded, resources: changed.resources };
  assert.equal((await call('/staff/settings', 'PUT', reduced))[0], 409);
  assert.equal((await call('/staff/blocks', 'POST', block))[0], 409);
  await call('/cancel', 'POST', { code: confirmed.code, phone: booking.phone });
  assert.equal((await call('/staff/settings', 'PUT', reduced))[0], 200);
  assert.equal((await call('/bookings', 'POST', requested))[0], 409);
  const holiday = '2026-12-05';
  const [, closure] = await call('/staff/blocks', 'POST', { date: holiday, resource: '' });
  const query = `/slots?shop=salon&service=cut&party=1&date=${holiday}`;
  assert.deepEqual((await call(query))[1], []);
  assert.equal((await call('/staff/bookings', 'POST', { ...booking, date: holiday }))[0], 409);
  assert.equal((await call('/staff/unblock', 'POST', { id: closure.id }))[0], 200);
  assert.ok((await call(query))[1].length);
  const [, customers] = await call('/staff/customers');
  assert.equal(customers.length, 1);
  assert.equal(customers[0].visits, 1);
  assert.equal(customers[0].lastVisit, date);
  const [, history] = await call('/staff/customer-history', 'POST', { phone: booking.phone });
  assert.equal(customers[0].bookings, history.length);
  assert.ok(history.some(row => row.code === reservation.code && row.bill.total === 650));
  assert.equal((await call('/staff/customer-history', 'POST', { phone: '0899999999' }))[0], 404);
  const [combinedStatus, combined] = await call('/bookings', 'POST', { ...booking, date: holiday, service: 'cut,wash', phone: '+66 81 234 5678' });
  assert.equal(combinedStatus, 201);
  assert.equal(combined.end, '11:30');
  assert.equal(combined.base, 900);
  assert.equal((await call('/lookup', 'POST', { code: combined.code, phone: booking.phone }))[0], 200);
  const [, currentShops] = await call('/shops');
  const weeklyHours = Array(7).fill(null);
  weeklyHours[0] = [0,0];
  weeklyHours[1] = [11,16];
  assert.equal((await call('/staff/settings', 'PUT', { ...currentShops[0], weeklyHours }))[0], 200);
  assert.deepEqual((await call('/slots?shop=salon&service=cut&party=1&date=2026-12-06'))[1], []);
  assert.equal((await call('/slots?shop=salon&service=cut&party=1&date=2026-12-07'))[1][0], '11:00');
});
