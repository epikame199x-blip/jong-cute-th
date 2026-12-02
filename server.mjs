import { createServer as httpServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { salon as defaults } from './catalog.mjs';
import { createAccess } from './access.mjs';
import { createFinance } from './finance.mjs';
import { createInventory } from './inventory.mjs';

const timeZone = 'Asia/Bangkok';
const active = "('booked','arrived','paid')";
const statuses = { booked: ['arrived', 'canceled', 'missed'], arrived: ['canceled'] };
const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
const timeFormat = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const assets = { '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/day-sheet.js': ['day-sheet.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'], '/salon-interior.webp': ['salon-interior.webp', 'image/webp'] };

function requireValue(condition, message, status = 400) {
  if (!condition) throw Object.assign(new Error(message), { status });
}

function minutes(time) {
  const [hour, minute] = time.split(':').map(Number);
  return hour * 60 + minute;
}

function timeOf(value) {
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
}

function validDay(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

function normalizePhone(value) {
  return String(value ?? '').trim().replace(/[\s()-]/g, '').replace(/^\+66/, '0');
}

async function readBody(req) {
  let input = '';
  for await (const part of req) {
    input += part;
    requireValue(input.length <= 16384, 'ข้อมูลยาวเกินกำหนด', 413);
  }
  let data;
  try { data = JSON.parse(input); } catch { requireValue(false, 'ข้อมูลไม่ถูกต้อง'); }
  requireValue(data && typeof data === 'object' && !Array.isArray(data), 'ข้อมูลไม่ถูกต้อง');
  return data;
}

export function createServer(filename = './jong-cute.sqlite', now = () => new Date(), seed = true, config = null) {
  const access = createAccess(config);
  const db = new DatabaseSync(filename);
  db.exec('CREATE TABLE IF NOT EXISTS salon_settings (id INTEGER PRIMARY KEY, value TEXT NOT NULL)');
  const saved = db.prepare('SELECT value FROM salon_settings WHERE id=1').get();
  db.exec('CREATE TABLE IF NOT EXISTS blocks (id INTEGER PRIMARY KEY AUTOINCREMENT,date TEXT NOT NULL,resource TEXT NOT NULL,start TEXT NOT NULL,end TEXT NOT NULL); CREATE INDEX IF NOT EXISTS blocks_date ON blocks(date)');
  const blocked = db.prepare('SELECT resource FROM blocks WHERE date=? AND start<? AND end>?');
  const salon = { ...structuredClone(defaults), revision: 0, ...(saved ? JSON.parse(saved.value) : {}) };
  const finance = createFinance(db, salon.id, now, requireValue);
  const inventory = createInventory(db, salon, now, requireValue);
  db.exec(`
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS bookings (
      code TEXT PRIMARY KEY, shop TEXT NOT NULL, service TEXT NOT NULL, serviceName TEXT NOT NULL,
      date TEXT NOT NULL, time TEXT NOT NULL, end TEXT NOT NULL, resource TEXT NOT NULL,
      party INTEGER NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL, note TEXT NOT NULL,
      base INTEGER NOT NULL, status TEXT NOT NULL, source TEXT NOT NULL, bill TEXT
    );
    CREATE INDEX IF NOT EXISTS booking_schedule ON bookings (shop,date,time);
    CREATE INDEX IF NOT EXISTS booking_customer ON bookings (shop,phone,date,time);
    CREATE TABLE IF NOT EXISTS demo_seed (id INTEGER PRIMARY KEY);
  `);
  const insert = db.prepare('INSERT INTO bookings VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  const overlap = db.prepare(`SELECT resource FROM bookings WHERE shop = ? AND date = ? AND time < ? AND end > ? AND code != ? AND status IN ${active}`);
  const find = db.prepare('SELECT * FROM bookings WHERE code = ?');

  function transaction(action) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = action();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function catalog(shopId, serviceId, party) {
    const ids = typeof serviceId === 'string' ? serviceId.split(',') : [];
    const services = ids.map(id => salon.services.find(entry => entry.id === id));
    requireValue(shopId === salon.id && ids.length > 0 && ids.length <= 10 && new Set(ids).size === ids.length &&
      services.every(Boolean) && party === 1, 'กรุณาเลือกบริการสำหรับลูกค้าหนึ่งท่าน');
    return { id: ids.join(','), name: services.map(service => service.name).join(' + '),
      duration: services.reduce((sum, service) => sum + service.duration, 0),
      price: services.reduce((sum, service) => sum + service.price, 0) };
  }

  function resourceFor(date, start, end, requested = '', excluded = '') {
    const unavailable = new Set(blocked.all(date, end, start).map(row => row.resource));
    if (unavailable.has('')) return;
    const used = new Set(overlap.all(salon.id, date, end, start, excluded).map(row => row.resource));
    return salon.resources.find(resource => !used.has(resource.name) && !unavailable.has(resource.name) && (!requested || requested === resource.name));
  }

  function hoursFor(date, settings = salon) {
    return settings.weeklyHours?.[new Date(date + 'T00:00:00Z').getUTCDay()] ?? settings.hours;
  }

  function scheduleEnd(date, time, duration, staff) {
    const current = now();
    const today = dayFormat.format(current);
    requireValue(validDay(date) && typeof time === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time), 'วันหรือเวลาไม่ถูกต้อง');
    requireValue(staff || date > today || (date === today && time >= timeFormat.format(current)), 'กรุณาเลือกเวลาในอนาคต');
    const start = minutes(time);
    const [open, close] = hoursFor(date);
    requireValue(start % 30 === 0 && start >= open * 60 && start + duration <= close * 60, 'เวลานี้อยู่นอกช่วงที่เปิดให้จอง');
    return timeOf(start + duration);
  }

  function view(row, staff = false) {
    const { phone, source, ...booking } = row;
    booking.bill = booking.bill ? JSON.parse(booking.bill) : null;
    return staff ? { ...booking, phone, source } : booking;
  }

  function reserve(body, staff) {
    const { date, time, party, resource: requested = '' } = body;
    const service = catalog(body.shop, body.service, party);
    const end = scheduleEnd(date, time, service.duration, staff);
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const phone = typeof body.phone === 'string' ? normalizePhone(body.phone) : '';
    const note = typeof body.note === 'string' ? body.note.trim() : '';
    requireValue(name.length > 0 && name.length <= 80 && /^0\d{8,9}$/.test(phone) && note.length <= 240, 'กรุณากรอกชื่อและเบอร์โทรให้ถูกต้อง');
    return transaction(() => {
      const resource = resourceFor(date, time, end, requested);
      requireValue(resource, 'ช่วงเวลานี้เต็มแล้ว กรุณาเลือกเวลาอื่น', 409);
      const code = `JC-${randomBytes(5).toString('hex').toUpperCase()}`;
      insert.run(code, salon.id, service.id, service.name, date, time, end, resource.name, party, name, phone, note,
        service.price, 'booked', staff ? 'walk-in' : 'online', null);
      return view(find.get(code), staff);
    });
  }

  function matchCustomer(body) {
    const row = find.get(String(body.code ?? '').trim().toUpperCase());
    requireValue(row?.shop === salon.id && row.phone === normalizePhone(body.phone), 'ไม่พบการจองจากข้อมูลที่กรอก', 404);
    return row;
  }

  function changeStatus(row, status) {
    requireValue(statuses[row.status]?.includes(status), 'เปลี่ยนสถานะรายการนี้ไม่ได้', 409);
    db.prepare('UPDATE bookings SET status = ? WHERE code = ?').run(status, row.code);
    return find.get(row.code);
  }

  function reschedule(row, { date, time, resource }) {
    requireValue(row.status === 'booked', 'เลื่อนคิวได้ก่อนเช็กอินเท่านั้น', 409);
    requireValue(salon.resources.some(stylist => stylist.name === resource), 'กรุณาเลือกช่าง');
    const end = scheduleEnd(date, time, minutes(row.end) - minutes(row.time), true);
    requireValue(resourceFor(date, time, end, resource, row.code), 'ช่างมีคิวซ้อน กรุณาเลือกเวลาอื่น', 409);
    db.prepare('UPDATE bookings SET date = ?, time = ?, end = ?, resource = ? WHERE code = ?').run(date, time, end, resource, row.code);
    return view(find.get(row.code), true);
  }

  function settle(row, body) {
    requireValue(row.status === 'arrived', 'เช็กอินลูกค้าก่อนคิดบิล', 409);
    const { items, discount, method } = body;
    requireValue(Array.isArray(items) && items.length <= salon.items.length &&
      new Set(items.map(item => item?.id)).size === items.length, 'รายการสินค้าไม่ถูกต้อง');
    requireValue(['cash', 'transfer', 'card'].includes(method), 'กรุณาระบุช่องทางชำระเงิน');
    const lines = [];
    if (row.base) lines.push({ name: row.serviceName, quantity: row.party, price: row.base / row.party });
    for (const item of items) {
      const product = salon.items.find(entry => entry.id === item?.id);
      requireValue(product && Number.isInteger(item.quantity) && item.quantity >= 1 && item.quantity <= 99, 'จำนวนสินค้าต้องอยู่ระหว่าง 1–99');
      lines.push({ name: product.name, price: product.price, quantity: item.quantity });
    }
    const subtotal = lines.reduce((sum, line) => sum + line.price * line.quantity, 0);
    requireValue(Number.isInteger(discount) && discount >= 0 && discount <= subtotal, 'ส่วนลดต้องไม่เกินยอดรวม');
    const bill = { lines, subtotal, discount, total: subtotal - discount, method, paidAt: now().toISOString() };
    inventory.consume(row, items);
    db.prepare("UPDATE bookings SET bill = ?, status = 'paid' WHERE code = ?").run(JSON.stringify(bill), row.code);
    finance.recordCosts(row, bill);
    return bill;
  }

  if (seed) transaction(() => {
    if (db.prepare('SELECT id FROM demo_seed WHERE id = 2').get()) return;
    const today = dayFormat.format(now());
    const demos = [
      ['10:00', 0, 'cut', 'ณิชา วัฒนกุล', 'paid', 'online'],
      ['12:00', 0, 'color', 'พิมพ์ชนก สุขใจ', 'booked', 'online'],
      ['15:00', 0, 'repair', 'มนัสวี ทองดี', 'booked', 'walk-in'],
      ['10:30', 1, 'cut', 'กิตติพงษ์ ใจดี', 'arrived', 'walk-in'],
      ['13:30', 1, 'cut', 'ธนกฤต ศรีสุข', 'booked', 'online'],
      ['16:30', 1, 'cut', 'วรพล จันทร์งาม', 'booked', 'online'],
      ['11:00', 2, 'color', 'ณัฐชา พงษ์สวัสดิ์', 'booked', 'online'],
      ['14:00', 2, 'wash', 'สุภัสสรา มีสุข', 'booked', 'walk-in'],
      ['17:00', 2, 'color', 'ชญานิศ กมลชัย', 'booked', 'online']
    ];
    demos.forEach(([time, stylist, serviceId, name, status, source], index) => {
      const resource = salon.resources[stylist].name;
      const service = salon.services.find(entry => entry.id === serviceId);
      const end = timeOf(minutes(time) + service.duration);
      if (!resourceFor(today, time, end, resource)) return;
      const paid = status === 'paid';
      const bill = paid ? JSON.stringify({
        lines: [{ name: service.name, quantity: 1, price: service.price }],
        subtotal: service.price, discount: 0, total: service.price, method: 'transfer', paidAt: now().toISOString()
      }) : null;
      insert.run(`JC-SALON0000${index + 1}`, salon.id, service.id, service.name, today, time, end,
        resource, 1, name, `081000000${index + 1}`, '', service.price, status, source, bill);
    });
    db.prepare('INSERT INTO demo_seed VALUES (2)').run();
  });

  async function route(req, url, res) {
    const { pathname: path, searchParams: query } = url;
    const role = access.role(req);
    if (path === '/api/session' && req.method === 'GET') return [200, { role, demo: !config }];
    if (path === '/api/session' && req.method === 'POST') return access.login(res, await readBody(req));
    if (path === '/api/session' && req.method === 'DELETE') {
      access.logout(req, res);
      return [200, { ok: true }];
    }
    if (path === '/api/staff' || path.startsWith('/api/staff/')) requireValue(role, 'กรุณาเข้าสู่ระบบ', 401);
    if (path === '/api/staff/settings') requireValue(role === 'owner', 'เฉพาะเจ้าของร้านที่แก้การตั้งค่าได้', 403);
    if (path === '/api/staff/inventory' || path === '/api/staff/inventory/move') {
      requireValue(role === 'owner', 'เฉพาะเจ้าของร้านที่จัดการสต็อกได้', 403);
      if (req.method === 'GET' && path === '/api/staff/inventory') return [200, { items: inventory.list(), recent: inventory.recent() }];
      if (req.method === 'PUT' || req.method === 'POST') {
        const body = await readBody(req);
        return [200, transaction(() => {
          if (req.method === 'PUT' && path === '/api/staff/inventory') inventory.save(body);
          else if (req.method === 'POST' && path.endsWith('/move')) inventory.move(body);
          else requireValue(false,'ไม่พบข้อมูล',404);
          return { items: inventory.list(), recent: inventory.recent() };
        })];
      }
    }
    if (path.startsWith('/api/staff/finance')) {
      requireValue(role === 'owner', 'เฉพาะเจ้าของร้านที่ดูข้อมูลการเงินได้', 403);
      if (path === '/api/staff/finance/commissions') {
        const from = query.get('from');
        const to = query.get('to');
        requireValue(validDay(from) && validDay(to) && from <= to && Date.parse(to) - Date.parse(from) <= 365 * 86400000, 'เลือกช่วงวันที่ไม่เกิน 366 วัน');
        if (req.method === 'GET') return [200, finance.commissionRows(from,to)];
        if (req.method === 'POST') {
          const body = await readBody(req);
          return [200, transaction(() => {
            finance.payCommission(from,to,body,dayFormat.format(now()));
            return finance.commissionRows(from,to);
          })];
        }
      }
      if (path === '/api/staff/finance/costs') {
        if (req.method === 'PUT') finance.saveSettings(await readBody(req), salon);
        return [200, finance.settings()];
      }
      const date = query.get('date');
      requireValue(validDay(date), 'วันที่ไม่ถูกต้อง');
      if (req.method === 'GET' && path === '/api/staff/finance') return [200, finance.report(date)];
      if (req.method === 'POST') {
        const body = await readBody(req);
        return [200, transaction(() => {
          if (path === '/api/staff/finance/expense') finance.addExpense(date, body);
          else if (path === '/api/staff/finance/void') finance.voidExpense(date, body.id ?? null);
          else if (path === '/api/staff/finance/close') finance.close(date, body);
          else requireValue(false, 'ไม่พบข้อมูล', 404);
          return finance.report(date);
        })];
      }
    }
    if (req.method === 'GET' && path === '/api/shops') return [200, [salon]];
    if (req.method === 'GET' && path === '/api/staff/customers') {
      const customers = db.prepare(`
        WITH history AS (
          SELECT name, phone, date, status,
            ROW_NUMBER() OVER (PARTITION BY phone ORDER BY date DESC, time DESC, code DESC) AS recency
          FROM bookings WHERE shop = ?
        )
        SELECT phone, MAX(CASE WHEN recency = 1 THEN name END) AS name, COUNT(*) AS bookings,
          MAX(CASE WHEN status = 'paid' THEN date END) AS lastVisit,
          SUM(CASE WHEN status = 'paid' THEN 1 ELSE 0 END) AS visits
        FROM history GROUP BY phone ORDER BY MAX(date) DESC, name, phone
      `).all(salon.id);
      return [200, customers];
    }
    if (req.method === 'POST' && path === '/api/staff/customer-history') {
      const { phone } = await readBody(req);
      requireValue(typeof phone === 'string' && /^0\d{8,9}$/.test(phone), 'เบอร์โทรไม่ถูกต้อง');
      const history = db.prepare('SELECT * FROM bookings WHERE shop = ? AND phone = ? ORDER BY date DESC,time DESC,code DESC').all(salon.id, phone).map(row => view(row, true));
      requireValue(history.length, 'ไม่พบประวัติลูกค้า', 404);
      return [200, history];
    }
    if (req.method === 'POST' && path === '/api/staff/blocks') {
      const { date, resource, start, end } = await readBody(req);
      requireValue(validDay(date) && (resource === '' || salon.resources.some(row => row.name === resource)), 'กรุณาเลือกวันที่และช่าง');
      const from = resource ? start : '00:00';
      const to = resource ? end : '24:00';
      const validTime = time => typeof time === 'string' && /^(?:[01]\d|2[0-3]):(?:00|30)$|^24:00$/.test(time);
      requireValue(validTime(from) && validTime(to) && to > from, 'ช่วงเวลาต้องเรียงจากต้นไปปลาย ทุกครึ่งชั่วโมง');
      return [201, transaction(() => {
        const overlaps = blocked.all(date, to, from);
        requireValue(!overlaps.some(row => !row.resource || !resource || row.resource === resource), 'ช่วงนี้ถูกบล็อกแล้ว', 409);
        const booking = db.prepare(`SELECT code FROM bookings WHERE shop=? AND date=? AND time<? AND end>? AND (?='' OR resource=?) AND status IN ${active} LIMIT 1`).get(salon.id,date,to,from,resource,resource);
        requireValue(!booking, 'ช่วงนี้มีนัดหมาย กรุณาตรวจสอบคิวก่อนบล็อกเวลา', 409);
        const result = db.prepare('INSERT INTO blocks(date,resource,start,end) VALUES(?,?,?,?)').run(date,resource,from,to);
        return { id: Number(result.lastInsertRowid) };
      })];
    }
    if (req.method === 'POST' && path === '/api/staff/unblock') {
      const { id } = await readBody(req);
      requireValue(Number.isSafeInteger(id), 'ช่วงเวลาไม่ถูกต้อง');
      db.prepare('DELETE FROM blocks WHERE id=?').run(id);
      return [200, { ok: true }];
    }
    if (req.method === 'PUT' && path === '/api/staff/settings') {
      const data = await readBody(req);
      const cleanText = (value, limit) => typeof value === 'string' && value.trim().length > 0 && value.length <= limit;
      requireValue(data.revision === salon.revision, 'ข้อมูลร้านมีการแก้ไขแล้ว กรุณาโหลดหน้าใหม่', 409);
      requireValue(cleanText(data.name, 80) && cleanText(data.address, 180), 'กรุณาตรวจสอบชื่อและที่อยู่ร้าน');
      requireValue(Array.isArray(data.hours) && data.hours.length === 2 && data.hours.every(Number.isInteger) &&
        data.hours[0] >= 0 && data.hours[1] <= 24 && data.hours[0] < data.hours[1], 'เวลาปิดต้องอยู่หลังเวลาเปิด');
      requireValue(Array.isArray(data.services) && data.services.length >= salon.services.length && data.services.length <= 80, 'รายการบริการไม่ถูกต้อง');
      const services = data.services.map(item => {
        requireValue(cleanText(item?.name, 80) && Number.isInteger(item.price) && item.price >= 0 && item.price <= 100000 &&
          Number.isInteger(item.duration) && item.duration >= 30 && item.duration <= (data.hours[1] - data.hours[0]) * 60 && item.duration % 30 === 0, 'ตรวจสอบชื่อ ราคา และระยะเวลาบริการ');
        const id = item.id || randomBytes(6).toString('hex');
        requireValue(!item.id || salon.services.some(service => service.id === id), 'รหัสบริการไม่ถูกต้อง');
        return { id, name: item.name.trim(), price: item.price, duration: item.duration };
      });
      const ids = new Set(services.map(item => item.id));
      requireValue(ids.size === services.length && salon.services.every(item => ids.has(item.id)), 'รายการบริการเดิมไม่ครบ');
      const weeklyHours = data.weeklyHours ?? salon.weeklyHours ?? Array(7).fill(null);
      requireValue(Array.isArray(weeklyHours) && weeklyHours.length === 7 && weeklyHours.every(hours =>
        hours === null || Array.isArray(hours) && hours.length === 2 && hours.every(Number.isInteger) &&
        hours[0] >= 0 && hours[1] <= 24 && (hours[0] < hours[1] || hours[0] === 0 && hours[1] === 0)), 'เวลาเปิดรายสัปดาห์ไม่ถูกต้อง');
      const conflict = db.prepare("SELECT date,time,end FROM bookings WHERE shop=? AND date>=? AND status IN ('booked','arrived')")
        .all(salon.id, dayFormat.format(now())).some(row => {
          const [open, close] = hoursFor(row.date, { hours: data.hours, weeklyHours });
          return minutes(row.time) < open * 60 || minutes(row.end) > close * 60;
        });
      requireValue(!conflict, 'มีคิวอยู่นอกเวลาเปิดใหม่ กรุณาเลื่อนคิวนั้นก่อน', 409);
      const input = data.resources ?? salon.resources;
      requireValue(Array.isArray(input) && input.length <= 100, 'รายชื่อช่างไม่ถูกต้อง');
      const resources = input.map(item => {
        requireValue(cleanText(item?.name, 60) && cleanText(item.role, 60), 'กรุณาระบุชื่อและหน้าที่ช่าง');
        const name = item.name.trim();
        const existing = salon.resources.find(row => row.name === name);
        return { name, role: item.role.trim(), capacity: 1, tone: existing?.tone ?? 'lilac', initial: existing?.initial ?? Array.from(name.replace(/^ช่าง/, '') || name)[0] };
      });
      const names = new Set(resources.map(row => row.name));
      requireValue(names.size === resources.length, 'ชื่อช่างซ้ำกัน');
      const removed = salon.resources.filter(row => !names.has(row.name));
      for (const { name } of removed) {
        const pending = db.prepare("SELECT code FROM bookings WHERE shop=? AND resource=? AND status IN ('booked','arrived') LIMIT 1").get(salon.id,name);
        requireValue(!pending, `ยังมีคิวของ${name} กรุณาย้ายคิวหรือปิดรายการก่อนลบ`, 409);
      }
      const changes = { name: data.name.trim(), address: data.address.trim(), hours: data.hours, weeklyHours, services, resources, revision: salon.revision + 1 };
      transaction(() => {
        for (const {name} of removed) db.prepare('DELETE FROM blocks WHERE resource=? AND date>=?').run(name,dayFormat.format(now()));
        db.prepare('INSERT OR REPLACE INTO salon_settings VALUES (1, ?)').run(JSON.stringify(changes));
      });
      Object.assign(salon, changes);
      return [200, salon];
    }
    if (req.method === 'GET' && path === '/api/slots') {
      const date = query.get('date');
      const party = Number(query.get('party'));
      const requested = query.get('resource') ?? '';
      const service = catalog(query.get('shop'), query.get('service'), party);
      requireValue(validDay(date), 'วันไม่ถูกต้อง');
      const current = now();
      const today = dayFormat.format(current);
      const staff = query.get('staff') === '1' && Boolean(role);
      const code = staff ? query.get('code') : null;
      const moving = code ? find.get(code) : null;
      requireValue(!code || moving?.shop === salon.id && moving.status === 'booked' && moving.service === service.id, 'ไม่พบคิวที่สามารถเลื่อนได้', 404);
      const duration = moving ? minutes(moving.end) - minutes(moving.time) : service.duration;
      const slots = [];
      const [open, close] = hoursFor(date);
      for (let slot = open * 60; slot + duration <= close * 60; slot += 30) {
        const start = timeOf(slot);
        if (!staff && (date < today || (date === today && start < timeFormat.format(current)))) continue;
        if (resourceFor(date, start, timeOf(slot + duration), requested, code ?? '')) slots.push(start);
      }
      return [200, slots];
    }
    if (req.method === 'GET' && path === '/api/staff') {
      const date = query.get('date');
      const shop = query.get('shop');
      requireValue(validDay(date) && shop === salon.id, 'ร้านหรือวันไม่ถูกต้อง');
      const bookings = db.prepare('SELECT * FROM bookings WHERE shop = ? AND date = ? ORDER BY time, code').all(shop, date).map(row => view(row, true));
      return [200, { bookings, blocks: db.prepare('SELECT * FROM blocks WHERE date=? ORDER BY start,resource').all(date), revenue: bookings.reduce((sum, row) => sum + (row.bill?.total ?? 0), 0) }];
    }
    if (req.method === 'POST' && ['/api/bookings', '/api/staff/bookings'].includes(path)) return [201, reserve(await readBody(req), path.includes('/staff/'))];
    if (req.method === 'POST' && ['/api/lookup', '/api/cancel'].includes(path)) {
      const body = await readBody(req);
      if (path === '/api/lookup') return [200, view(matchCustomer(body))];
      return [200, transaction(() => {
        const row = matchCustomer(body);
        requireValue(row.status === 'booked', 'ยกเลิกได้ก่อนเช็กอินเท่านั้น', 409);
        return view(changeStatus(row, 'canceled'));
      })];
    }
    const match = /^\/api\/staff\/bookings\/(JC-[A-Z0-9]{10})(?:\/(bill|schedule))?$/.exec(path);
    if (match && req.method === (match[2] === 'bill' ? 'POST' : 'PATCH')) {
      const body = await readBody(req);
      return [200, transaction(() => {
        const row = find.get(match[1]);
        requireValue(row?.shop === salon.id, 'ไม่พบการจอง', 404);
        if (match[2] === 'bill') return settle(row, body);
        if (match[2] === 'schedule') return reschedule(row, body);
        return view(changeStatus(row, body.status), true);
      })];
    }
    return [404, { error: 'ไม่พบข้อมูล' }];
  }

  const server = httpServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    const local = ['127.0.0.1', 'localhost'].includes(req.headers.host?.split(':')[0]);
    const expectedOrigin = config?.origin ?? `http://${req.headers.host}`;
    if ((!local && (!config?.origin || req.headers.host !== new URL(config.origin).host)) ||
        (req.headers.origin && req.headers.origin !== expectedOrigin)) {
      res.writeHead(403).end();
      return;
    }
    try {
      const url = new URL(req.url, 'http://localhost');
      const asset = Object.hasOwn(assets, url.pathname) && assets[url.pathname];
      if (asset && req.method === 'GET') {
        const content = await readFile(new URL(`./public/${asset[0]}`, import.meta.url));
        res.writeHead(200, { 'Content-Type': asset[1].startsWith('image/') ? asset[1] : `${asset[1]}; charset=utf-8` }).end(content);
        return;
      }
      const [status, result] = await route(req, url, res);
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(result));
    } catch (error) {
      if (!error.status) console.error(error);
      res.writeHead(error.status ?? 500, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: error.status ? error.message : 'ระบบขัดข้อง กรุณาลองใหม่' }));
    }
  });
  let backupTimer;
  if (config?.backupDirectory) {
    const directory = resolve(config.backupDirectory);
    mkdirSync(directory, { recursive: true });
    const backup = () => {
      const tag = new Date().toISOString().replaceAll(':', '-');
      db.prepare('VACUUM INTO ?').run(resolve(directory, `jong-cute-${tag}.sqlite`));
    };
    backup();
    backupTimer = setInterval(() => {
      try { backup(); } catch (error) { console.error('SQLite backup failed:', error.message); }
    }, 24 * 3600 * 1000).unref();
  }
  server.on('close', () => { clearInterval(backupTimer); db.close(); });
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT ?? 4173);
  const origin = process.env.JONG_PUBLIC_ORIGIN;
  const accounts = process.env.JONG_ACCOUNTS_FILE;
  if (origin && (!accounts || new URL(origin).origin !== origin || !origin.startsWith('https://'))) throw new Error('Public mode requires HTTPS origin and an accounts file');
  const config = accounts ? { accounts: JSON.parse(await readFile(accounts, 'utf8')), origin, backupDirectory: process.env.JONG_BACKUP_DIR } : null;
  createServer(undefined, undefined, !config, config).listen(port, '127.0.0.1', () => console.log(`Local: http://127.0.0.1:${port}`));
}
