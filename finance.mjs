export const expenseCategories = ['supplies', 'rent', 'utilities', 'payroll', 'other'];
export const paymentMethods = ['cash', 'transfer', 'card'];

export function createFinance(db, shopId, now, requireValue) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS expenses (
      id INTEGER PRIMARY KEY, date TEXT NOT NULL, category TEXT NOT NULL, method TEXT NOT NULL,
      amount INTEGER NOT NULL, note TEXT NOT NULL, voided TEXT, request_id TEXT
    );
    CREATE INDEX IF NOT EXISTS expense_date ON expenses(date);
    CREATE UNIQUE INDEX IF NOT EXISTS expense_request ON expenses(request_id);
    CREATE TABLE IF NOT EXISTS cash_closings (date TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS cost_settings (id INTEGER PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS bill_costs (code TEXT PRIMARY KEY, materials INTEGER, commission INTEGER);
    CREATE TABLE IF NOT EXISTS commission_payouts (
      id INTEGER PRIMARY KEY, stylist TEXT NOT NULL, total INTEGER NOT NULL,
      method TEXT NOT NULL, paid_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS commission_paid_bills (code TEXT PRIMARY KEY, payout_id INTEGER NOT NULL);
  `);
  const money = value => Number.isSafeInteger(value) && value >= 0 && value <= 100000000;
  const settings = () => JSON.parse(db.prepare('SELECT value FROM cost_settings WHERE id=1').get()?.value ?? '{"serviceCosts":{},"rates":{}}');

  function recordCosts(row, bill) {
    const { serviceCosts, rates } = settings();
    const serviceIds = row.service.split(',');
    const materials = serviceIds.every(id => Object.hasOwn(serviceCosts, id))
      ? serviceIds.reduce((sum, id) => sum + serviceCosts[id], 0) : null;
    const commission = Object.hasOwn(rates, row.resource)
      ? Math.round(Math.max(0, row.base - bill.discount) * rates[row.resource]) : null;
    db.prepare('INSERT INTO bill_costs VALUES (?, ?, ?)').run(row.code, materials, commission);
  }

  function commissionRows(from, to) {
    const start = new Date(`${from}T00:00:00+07:00`).toISOString();
    const end = new Date(Date.parse(`${to}T00:00:00+07:00`) + 86400000).toISOString();
    return db.prepare(`
      SELECT b.code,b.resource AS stylist,c.commission,p.id AS payout,p.paid_at AS payoutAt,p.method AS payoutMethod,
        json_extract(b.bill,'$.paidAt') AS paidAt,json_extract(b.bill,'$.total') AS total
      FROM bookings b LEFT JOIN bill_costs c ON c.code=b.code
      LEFT JOIN commission_paid_bills pb ON pb.code=b.code
      LEFT JOIN commission_payouts p ON p.id=pb.payout_id
      WHERE b.shop=? AND b.status='paid' AND json_extract(b.bill,'$.paidAt')>=? AND json_extract(b.bill,'$.paidAt')<?
      ORDER BY b.resource,paidAt,b.code
    `).all(shopId,start,end);
  }

  function payCommission(from, to, { stylist, method, codes }, date) {
    requireValue(typeof stylist === 'string' && ['cash','transfer'].includes(method) &&
      Array.isArray(codes) && codes.length > 0, 'เลือกช่างและช่องทางจ่ายค่าคอม');
    const pending = commissionRows(from,to).filter(row => row.stylist === stylist && row.commission > 0 && row.payout === null);
    const selected = new Set(codes);
    requireValue(pending.length === selected.size && pending.every(row => selected.has(row.code)), 'รายการค่าคอมเปลี่ยนแล้ว กรุณาโหลดใหม่',409);
    const amount = pending.reduce((sum,row) => sum + row.commission,0);
    const payout = db.prepare('INSERT INTO commission_payouts(stylist,total,method,paid_at) VALUES(?,?,?,?)')
      .run(stylist,amount,method,now().toISOString());
    const allocate = db.prepare('INSERT INTO commission_paid_bills VALUES(?,?)');
    for (const row of pending) allocate.run(row.code,payout.lastInsertRowid);
    db.prepare("INSERT INTO expenses(date,category,method,amount,note) VALUES(?,'commission',?,?,?)")
      .run(date,method,amount,`จ่ายค่าคอม · ${stylist} · #${payout.lastInsertRowid}`);
  }

  function report(date) {
    const start = new Date(`${date}T00:00:00+07:00`).toISOString();
    const end = new Date(Date.parse(start) + 86400000).toISOString();
    const payments = { cash: 0, transfer: 0, card: 0 };
    let discounts = 0, materials = 0, commission = 0, missingCosts = 0;
    const bills = db.prepare(`
      SELECT b.code, b.bill, c.materials, c.commission
      FROM bookings b LEFT JOIN bill_costs c ON c.code=b.code
      WHERE b.shop=? AND b.status='paid' AND json_extract(b.bill,'$.paidAt')>=? AND json_extract(b.bill,'$.paidAt')<?
      ORDER BY json_extract(b.bill,'$.paidAt'), b.code
    `).all(shopId, start, end).map(row => {
      const bill = JSON.parse(row.bill);
      payments[bill.method] += bill.total * 100;
      discounts += bill.discount * 100;
      materials += row.materials ?? 0;
      commission += row.commission ?? 0;
      if (row.materials === null || row.commission === null) missingCosts++;
      return { code: row.code, method: bill.method, total: bill.total * 100, paidAt: bill.paidAt };
    });
    const expenses = db.prepare('SELECT id,category,method,amount,note,voided FROM expenses WHERE date=? ORDER BY id DESC').all(date);
    const live = expenses.filter(row => !row.voided);
    const expenseTotal = live.reduce((sum,row) => sum + row.amount, 0);
    const cashExpenses = live.reduce((sum,row) => sum + (row.method === 'cash' ? row.amount : 0), 0);
    const operating = live.reduce((sum,row) => sum + (!['supplies','commission'].includes(row.category) ? row.amount : 0), 0);
    const revenue = Object.values(payments).reduce((sum,value) => sum + value, 0);
    const closing = JSON.parse(db.prepare('SELECT value FROM cash_closings WHERE date=?').get(date)?.value ?? 'null');
    return { date, payments, bills, discounts, expenses, expenseTotal, cashExpenses, revenue, materials, commission, operating, missingCosts,
      cashFlow: revenue - expenseTotal, estimate: missingCosts ? null : revenue - materials - commission - operating, closing };
  }

  function addExpense(date, body) {
    const { category, method, amount, note, requestId } = body;
    requireValue(expenseCategories.includes(category) && paymentMethods.includes(method) && money(amount) && amount > 0 &&
      typeof note === 'string' && note.length <= 240 && typeof requestId === 'string' && /^[0-9a-f-]{36}$/.test(requestId), 'ข้อมูลรายจ่ายไม่ถูกต้อง');
    db.prepare('INSERT INTO expenses(date,category,method,amount,note,request_id) VALUES(?,?,?,?,?,?) ON CONFLICT(request_id) DO NOTHING')
      .run(date,category,method,amount,note.trim(),requestId);
  }

  function close(date, { opening, counted }) {
    requireValue(money(opening) && money(counted), 'กรุณากรอกยอดเงินสด');
    const summary = report(date);
    const expected = opening + summary.payments.cash - summary.cashExpenses;
    const value = { opening, counted, expected, variance: counted - expected, at: now().toISOString() };
    db.prepare('INSERT OR REPLACE INTO cash_closings VALUES(?,?)').run(date,JSON.stringify(value));
  }

  function saveSettings(body, salon) {
    const clean = (values, keys, valid) => {
      requireValue(values && typeof values === 'object' && !Array.isArray(values), 'ข้อมูลต้นทุนไม่ถูกต้อง');
      for (const [key,value] of Object.entries(values)) requireValue(keys.includes(key) && valid(value), 'ข้อมูลต้นทุนไม่ถูกต้อง');
      return values;
    };
    const serviceCosts = clean(body.serviceCosts, salon.services.map(row => row.id), money);
    const rates = clean(body.rates, salon.resources.map(row => row.name), value => Number.isFinite(value) && value >= 0 && value <= 100);
    db.prepare('INSERT OR REPLACE INTO cost_settings VALUES(1,?)').run(JSON.stringify({ serviceCosts, rates }));
  }

  return { report, recordCosts, addExpense, close, settings, saveSettings, commissionRows, payCommission,
    voidExpense: (date,id) => db.prepare("UPDATE expenses SET voided=? WHERE id=? AND date=? AND voided IS NULL AND category!='commission'").run(now().toISOString(),id,date) };
}
