import { downloadDaySheet } from './day-sheet.js';

const paths = {
  logo: '<rect x="4" y="5" width="16" height="16" rx="4"/><path d="M8 3v4m8-4v4M4 10h16m-11 5 2 2 4-4"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M16 3v4M8 3v4M3 10h18m-13 5h2m4 0h2"/>',
  receipt: '<path d="M5 3l2 2 2-2 3 2 3-2 2 2 2-2v18l-2-2-2 2-3-2-3 2-2-2-2 2zM9 9h6m-6 5h6"/>',
  store: '<path d="M4 11v9h16v-9M3 8l2-5h14l2 5v2a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0zm7 12v-5h4v5"/>',
  external: '<path d="M12 5H5v14h14v-7M14 4h6v6m0-6-9 9"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  users: '<circle cx="9" cy="8" r="3"/><path d="M2 20v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2m1-15a3 3 0 0 1 0 6m5 9v-2a4 4 0 0 0-3-4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  wallet: '<path d="M20 8V6a2 2 0 0 0-2-2H6a3 3 0 0 0 0 6h14a1 1 0 0 1 1 1v7a2 2 0 0 1-2 2H6a3 3 0 0 1-3-3V7m18 6h-5a2 2 0 0 0 0 4h5"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  flame: '<path d="M12 22c-4.2 0-7-2.9-7-6.5 0-2.3 1.3-4.5 3-6 .1 2 1 2.5 1 2.5C9 7 12 5 13 2c.5 3 4 5 5 8 2 3 2 6 .6 8.5A7.6 7.6 0 0 1 12 22Z"/><path d="M12 21c-3.5 0-4-3.5-2-5.5.5 1.5 1.5 1.5 1.5 1.5.5-1 .5-2 2-3.5 2 2 3 7.5-1.5 7.5Z"/>',
  scissors: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="m8.2 8.2 13.3 13.3M8.2 15.8 21.5 2.5"/>',
  utensils: '<path d="M4 3v6a3 3 0 0 0 6 0V3M7 3v18m12 0V3c-3 2-4 5-4 9h4"/>',
  pin: '<path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  x: '<path d="m6 6 12 12M6 18 18 6"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  print: '<path d="M6 8V3h12v5m0 9h3V8H3v9h3m0-4h12v8H6zm11-2h1"/>'
};
const icon = (name, size = 19) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] ?? ''}</svg>`;
const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
const currency = value => `฿${new Intl.NumberFormat('th-TH').format(value)}`;
const bangkokDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit' });
const thaiDay = (date, options) => new Intl.DateTimeFormat('th-TH', { timeZone: 'UTC', ...options }).format(new Date(`${date}T00:00:00Z`));
const fullDate = date => thaiDay(date, { day: 'numeric', month: 'long', year: 'numeric' });
const statusNames = { booked: 'รอเช็กอิน', arrived: 'เช็กอินแล้ว', paid: 'ชำระแล้ว', canceled: 'ยกเลิก', missed: 'ไม่มาตามนัด' };
const methodNames = { cash: 'เงินสด', transfer: 'เงินโอน', card: 'บัตร' };
const menu = [
  ['overview', 'grid', 'แดชบอร์ด'], ['bookings', 'calendar', 'รายการจอง'],
  ['bills', 'receipt', 'บิลและการชำระเงิน'], ['finance', 'wallet', 'ปิดยอดรายวัน'], ['commissions', 'users', 'ค่าคอมช่าง'], ['inventory', 'store', 'สต็อก'], ['customers', 'users', 'ลูกค้า'], ['shops', 'store', 'ตั้งค่าร้าน']
];
const state = { salon: null, screen: 'overview', date: bangkokDay.format(), rows: [], revenue: 0, filter: 'all', search: '', stylist: '', staffRequest: 0 };
const app = document.querySelector('#app');
const dialog = document.querySelector('#dialog');
const bangkokClock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit' });
const button = (label, glyph, attrs = '', type = 'primary') => `<button type="button" class="btn ${type}" ${attrs}>${glyph ? icon(glyph) : ''}<span>${label}</span></button>`;
const logo = (target = 'overview') => `<a class="brand" href="#${target}"><span class="brand-icon">${icon('scissors', 21)}</span><span>Jong-Cute</span></a>`;
const badge = status => `<span class="badge ${status}"><i></i>${statusNames[status]}</span>`;
const opts = (list, selected) => list.map(([value, label]) => `<option value="${esc(value)}" ${value === selected ? 'selected' : ''}>${esc(label)}</option>`).join('');
const minutes = time => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const timeOf = value => `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
const isOnSchedule = row => ['booked', 'arrived', 'paid'].includes(row.status);
const weekdayNames = ['อาทิตย์','จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์','เสาร์'];
const hoursFor = date => state.salon.weeklyHours?.[new Date(date + 'T00:00:00Z').getUTCDay()] ?? state.salon.hours;

async function api(path, data, method = data ? 'POST' : 'GET') {
  const response = await fetch(`/api${path}`, {
    method,
    ...(data ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) } : {})
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? 'ระบบขัดข้อง กรุณาลองใหม่');
  return result;
}

function navigate() {
  const next = location.hash.slice(1);
  state.screen = [...menu.map(([id]) => id), 'public'].includes(next) ? next : 'overview';
  state.filter = 'all';
  state.search = '';
  if (state.screen !== 'public' && !state.session.role) {
    app.innerHTML = `<main class="public-main"><section class="info-card"><h1>เข้าสู่ระบบ Jong-Cute</h1>
      <form id="login-form">${field('ชื่อผู้ใช้','<input name="username" autocomplete="username" required>')}
      ${field('รหัสผ่าน','<input type="password" name="password" autocomplete="current-password" required>')}
      ${feedback}<button class="btn primary" type="submit">เข้าสู่ระบบ</button>
      <a class="btn secondary" href="#public">หน้าจองลูกค้า</a></form></section></main>`;
    return;
  }
  if (['shops','finance','inventory','commissions'].includes(state.screen) && state.session.role !== 'owner') {
    location.hash = 'overview';
    return;
  }
  if (state.screen === 'public') {
    state.staffRequest += 1;
    render();
  } else if (state.screen === 'customers') {
    loadCustomers();
  } else loadStaff();
}

async function loadCustomers() {
  const request = ++state.staffRequest;
  state.customers = null;
  render();
  try {
    const customers = await api('/staff/customers');
    if (request !== state.staffRequest) return;
    state.customers = customers;
    render();
  } catch (error) {
    if (request !== state.staffRequest) return;
    state.customers = [];
    render();
    notice(error.message);
  }
}

async function loadStaff() {
  const request = ++state.staffRequest;
  try {
    if (state.screen === 'commissions') {
      const today = bangkokDay.format();
      state.commissionPeriod ??= { from: today.slice(0,7) + '-01', to: today };
      const rows = await api(commissionPath(state.commissionPeriod));
      if (request === state.staffRequest) { state.commissions = rows; render(); }
      return;
    }
    if (state.screen === 'inventory') {
      const inventory = await api('/staff/inventory');
      if (request === state.staffRequest) { state.inventory = inventory; render(); }
      return;
    }
    if (state.screen === 'finance') {
      const report = await api(financePath());
      if (request === state.staffRequest) { state.finance = report; render(); }
      return;
    }
    const data = await api(`/staff?${new URLSearchParams({ shop: state.salon.id, date: state.date })}`);
    if (request !== state.staffRequest) return;
    state.rows = data.bookings;
    state.blocks = data.blocks ?? [];
    state.revenue = data.revenue;
    render();
  } catch (error) {
    if (request === state.staffRequest) notice(error.message);
  }
}

function sidebar() {
  const groups = [
    ['หน้าร้าน', ['overview','bookings','customers']],
    ['การเงินและสต็อก', ['bills','finance','commissions','inventory']],
    ['การตั้งค่า', ['shops']]
  ];
  const visible = menu.filter(([id]) => !['shops','finance','inventory','commissions'].includes(id) || state.session.role === 'owner');
  return `<aside class="sidebar">
    ${logo()}
    <div class="shop-switch">
      <span class="shop-icon violet">${icon('store', 19)}</span>
      <div><strong>${esc(state.salon.name)}</strong><small>${esc(state.salon.address)}</small></div>
    </div>
    <nav aria-label="เมนูจัดการร้าน">${groups.map(([group, ids]) => {
      const links = ids.map(id => visible.find(entry => entry[0] === id)).filter(Boolean);
      return links.length ? `<div class="nav-group"><p class="nav-label">${group}</p>
      ${links.map(([id, glyph, label]) => `<a href="#${id}" ${state.screen === id ? 'aria-current="page"' : ''}>${icon(glyph)}<span>${label}</span></a>`).join('')}</div>` : '';
    }).join('')}</nav>
    <div class="sidebar-bottom">
      <a class="store-link" href="#public">${icon('external', 17)} เปิดหน้าจองลูกค้า</a>
      <div class="profile"><span class="avatar profile-avatar">${icon('users', 17)}</span><div><strong>${state.session.role === 'owner' ? 'เจ้าของร้าน' : 'พนักงานหน้าร้าน'}</strong>
      ${state.session.demo ? '<small>โหมดทดลอง</small>' : button('ออกจากระบบ', '', 'data-action="logout"', 'secondary')}</div></div>
    </div>
  </aside>`;
}

function storeDay() {
  return `<div class="day-picker">
    <button type="button" class="icon-btn" data-action="previous-day" aria-label="วันก่อนหน้า">${icon('left', 16)}</button>
    <label class="date-value">${icon('calendar', 17)}<span>${fullDate(state.date)}</span><input id="staff-date" type="date" value="${state.date}" aria-label="เลือกวันที่แสดง"></label>
    <button type="button" class="icon-btn" data-action="next-day" aria-label="วันถัดไป">${icon('right', 16)}</button>
  </div>`;
}

function metrics() {
  const rows = state.rows;
  const cards = [
    ['calendar', 'violet', 'นัดหมายทั้งหมด', rows.filter(isOnSchedule).length, 'รวมคิวที่ปิดบิลแล้ว'],
    ['clock', 'peach', 'รอเช็กอิน', rows.filter(row => row.status === 'booked').length, 'ลูกค้าที่ยังมาไม่ถึง'],
    ['scissors', 'blue', 'เช็กอินแล้ว', rows.filter(row => row.status === 'arrived').length, 'คิวที่ยังเปิดอยู่'],
    ['wallet', 'green', 'ยอดชำระแล้ว', currency(state.revenue), 'จากคิวของวันที่เลือก']
  ];
  return `<section class="metrics" aria-label="สถิติการจอง">${cards.map(([glyph, tone, label, value, hint]) => `<article class="metric"><div class="metric-top"><span>${label}</span><span class="metric-icon ${tone}">${icon(glyph, 18)}</span></div><strong>${value}</strong><small>${hint}</small></article>`).join('')}</section>`;
}

function timelineLane(stylist, rows, start, end) {
  const [open, close] = hoursFor(state.date);
  const cells = [];
  const booked = new Map(rows.map(row => [minutes(row.time), row]));
  const breaks = state.blocks.filter(row => !row.resource || row.resource === stylist.name);
  for (let slot = start; slot < end; slot += 30) {
    const time = timeOf(slot);
    const row = booked.get(slot);
    const column = (slot - start) / 30 + 1;
    const block = breaks.find(item => minutes(item.start) <= slot && minutes(item.end) > slot);
    if (block) {
      if (slot === Math.max(start, minutes(block.start))) {
        const span = (Math.min(end, minutes(block.end)) - slot) / 30;
        cells.push(`<button type="button" class="blocked-time" style="grid-column:${column} / span ${span};grid-row:1" data-action="blocks" title="จัดการเวลาปิดรับคิว">${block.resource ? 'พัก' : 'วันหยุดร้าน'}</button>`);
      }
      continue;
    }
    if (row) {
      const duration = minutes(row.end) - slot;
      const span = Math.ceil(duration / 30);
      const label = `${row.time}–${row.end} ${row.name} · ${row.serviceName} · ${statusNames[row.status]}`;
      cells.push(`<button type="button" class="timeline-event ${row.status}${span === 1 ? ' compact-event' : ''}" data-action="details" data-code="${row.code}" style="grid-column:${column} / span ${span}" title="${esc(label)}" aria-label="${esc(stylist.name + ' · ' + label)}">
        <span class="event-time">${row.time}${span === 1 ? '' : `–${row.end}`}</span><strong>${esc(row.name)}</strong><span class="event-service">${esc(row.serviceName)}</span>
      </button>`);
    } else if (!stylist.retired && slot >= open * 60 && slot < close * 60 && !rows.some(entry => minutes(entry.time) < slot + 30 && minutes(entry.end) > slot)) {
      cells.push(`<button type="button" class="timeline-slot" style="grid-column:${column}" data-action="new-slot" data-resource="${esc(stylist.name)}" data-time="${time}" aria-label="เพิ่มคิว ${esc(stylist.name)} เวลา ${time}" title="เพิ่มคิว ${esc(stylist.name)} เวลา ${time}">${icon('plus', 15)}</button>`);
    }
  }
  return cells.join('');
}

function timelineBounds() {
  const rows = state.rows.filter(isOnSchedule);
  const hours = hoursFor(state.date);
  const [open, close] = hours[0] === hours[1] ? state.salon.hours : hours;
  return [Math.min(open, ...rows.map(row => Math.floor(minutes(row.time) / 60))) * 60,
    Math.max(close, ...rows.map(row => Math.ceil(minutes(row.end) / 60))) * 60];
}

function timeline() {
  const [start, end] = timelineBounds();
  const hours = (end - start) / 60;
  const [open, close] = hoursFor(state.date);
  const activeRows = state.rows.filter(isOnSchedule);
  const roster = [...state.salon.resources];
  for (const row of activeRows) {
    if (!roster.some(person => person.name === row.resource)) roster.push({ name: row.resource, role: 'ประวัติช่าง', tone: 'lilac', initial: '•', retired: true });
  }
  const stylists = roster.filter(stylist => !state.stylist || stylist.name === state.stylist);
  return `<section class="timeline-card" aria-labelledby="timeline-title">
    <header class="timeline-head">
      <div><h2 id="timeline-title">ไทม์ไลน์คิว</h2><p>${open === close ? 'ร้านปิดตามตารางประจำสัปดาห์' : 'กดที่คิวเพื่อจัดการ หรือเลือกช่วงว่างเพื่อเพิ่มนัดหมาย'}</p></div>
      <div class="timeline-controls">
        ${button('ดาวน์โหลด CSV', '', 'data-action="day-sheet"', 'secondary')}
        ${button('วันหยุด / เวลาพัก', 'clock', 'data-action="blocks"', 'secondary')}
        ${button('วันนี้', '', 'data-action="today"', 'secondary')}
        ${storeDay()}
        <select id="stylist-filter" aria-label="กรองตามช่าง">${opts([['', 'ช่างทุกคน'], ...state.salon.resources.map(stylist => [stylist.name, stylist.name])], state.stylist)}</select>
      </div>
    </header>
    <div class="timeline-scroll" tabindex="0" role="region" aria-label="ตารางรายช่าง เลื่อนแนวนอนเพื่อดูเวลาเพิ่มเติม">
      <div class="timeline-layout" style="--hours:${hours}; --slots:${hours * 2}">
        <div class="timeline-label timeline-axis-label">${icon('users', 16)} ช่างในร้าน</div>
        <div class="timeline-axis">${Array.from({ length: hours }, (_, index) => `<time>${timeOf(start + index * 60)}</time>`).join('')}<time class="last-hour">${timeOf(end)}</time></div>
        ${stylists.map(stylist => {
          const rows = activeRows.filter(row => row.resource === stylist.name);
          return `<div class="timeline-label stylist"><span class="avatar stylist-avatar ${stylist.tone}">${esc(stylist.initial)}</span><div><strong>${esc(stylist.name)}</strong><small>${esc(stylist.role)}</small></div></div>
            <div class="timeline-lane" aria-label="${esc(stylist.name)}">${timelineLane(stylist, rows, start, end)}</div>`;
        }).join('')}
        <div class="marker-track" hidden aria-hidden="true"><div class="current-marker"><span></span></div></div>
      </div>
    </div>
    <footer class="timeline-footer"><div class="timeline-legend">${['booked', 'arrived', 'paid'].map(badge).join('')}</div><span>${icon('clock', 15)} เวลาไทย (ICT)</span></footer>
  </section>`;
}

function refreshMarker() {
  const track = app.querySelector('.marker-track');
  if (!track) return;
  const [start, end] = timelineBounds();
  const time = bangkokClock.format();
  const current = minutes(time);
  track.hidden = state.date !== bangkokDay.format() || current < start || current >= end;
  if (!track.hidden) {
    track.style.setProperty('--current', `${(current - start) * 100 / (end - start)}%`);
    track.querySelector('span').textContent = time;
  }
}

function queuePreview() {
  const rows = state.rows.filter(row => row.status === 'booked' &&
    (!state.stylist || row.resource === state.stylist)).slice(0, 4);
  return `<section class="queue-preview">
    <div class="queue-head"><div><h2>คิวรอเช็กอิน</h2><p>เรียงตามเวลานัดหมาย</p></div><a class="btn secondary" href="#bookings">ดูรายการทั้งหมด</a></div>
    ${rows.length ? `<ul>${rows.map(row => `<li><button type="button" data-action="details" data-code="${row.code}"><time>${row.time}</time><span><strong>${esc(row.name)}</strong><small>${esc(row.serviceName)} · ${esc(row.resource)}</small></span>${icon('right', 17)}</button></li>`).join('')}</ul>` : '<p class="queue-empty">ไม่มีคิวรอเช็กอินในวันที่เลือก</p>'}
  </section>`;
}

function tableRows() {
  const query = state.search.trim().toLowerCase();
  const rows = state.rows.filter(row => (state.screen !== 'bills' || ['arrived', 'paid'].includes(row.status)) &&
    (state.filter === 'all' || row.status === state.filter) &&
    (!query || [row.name, row.phone, row.code, row.resource].some(value => value.toLowerCase().includes(query))));
  if (!rows.length) return '<tr><td colspan="6" class="empty">ไม่มีรายการที่ตรงกับตัวกรอง</td></tr>';
  return rows.map((row, index) => `<tr>
    <td><div class="person"><span class="avatar tone-${index % 4}">${esc(Array.from(row.name.replace(/^คุณ\s*/, ''))[0])}</span><span><strong>${esc(row.name)}</strong><small>${row.code}</small></span></div></td>
    <td><strong>${row.time} น.</strong><small>${esc(row.resource)}</small></td>
    <td><strong>${esc(row.serviceName)}</strong><small>${row.source === 'online' ? 'จองออนไลน์' : 'หน้าร้าน'}</small></td>
    <td>${badge(row.status)}</td><td class="amount">${currency(row.bill?.total ?? row.base)}</td>
    <td><button type="button" class="icon-btn row-action" data-action="details" data-code="${row.code}" aria-label="รายละเอียดการจองของ ${esc(row.name)}">${icon('more', 19)}</button></td>
  </tr>`).join('');
}

function table() {
  const bills = state.screen === 'bills';
  const states = bills ? ['arrived', 'paid'] : Object.keys(statusNames);
  return `<section class="table-card">
    <div class="table-head">
      <div><h2>${bills ? 'รายการบิล' : 'รายการจอง'}</h2><p>${bills ? 'คิดบิลสำหรับคิวที่เช็กอินและดูยอดที่ชำระแล้ว' : 'ค้นหาและจัดการคิวของร้านตามวันที่เลือก'}</p></div>
      <div class="table-tools"><label class="search">${icon('search', 17)}<input id="search" type="search" aria-label="ค้นหาการจอง" placeholder="ค้นหาชื่อหรือเลขจอง" value="${esc(state.search)}"></label>
      <select id="status-filter" aria-label="กรองสถานะ">${opts([['all', 'ทุกสถานะ'], ...states.map(id => [id, statusNames[id]])], state.filter)}</select></div>
    </div>
    <div class="table-scroll"><table><thead><tr><th>ลูกค้า</th><th>เวลา / ช่าง</th><th>บริการ</th><th>สถานะ</th><th>ยอดเงิน</th><th><span class="sr-only">จัดการ</span></th></tr></thead><tbody id="table-body">${tableRows()}</tbody></table></div>
  </section>`;
}

function shopInfo() {
  const current = state.salon;
  const group = (title, values) => `<section class="info-card"><h2>${title}</h2><ul>${values.map(([name, detail]) => `<li><strong>${esc(name)}</strong><span>${esc(detail)}</span></li>`).join('')}</ul></section>`;
  return `<div class="info-grid">
    ${group('บริการที่เปิดจอง', current.services.map(item => [item.name, `${item.duration} นาที · ${currency(item.price)}`]))}
    <section class="info-card"><h2>ช่างที่รับจอง</h2><ul>${current.resources.map(item => `<li><strong>${esc(item.name)}</strong><span>${esc(item.role)}</span></li>`).join('')}</ul>${button('จัดการช่าง', 'users', 'data-action="roster"', 'secondary')}</section>
    ${group('รายการเพิ่มในบิล', current.items.map(item => [item.name, currency(item.price)]))}
    ${group('ข้อมูลหน้าร้าน', [['ที่ตั้ง', current.address], ['เวลาเปิด', opening(current)]])}
  </div>`;
}

function customerRows() {
  if (!state.customers) return '<tr><td colspan="6" class="empty">กำลังโหลดรายชื่อลูกค้า…</td></tr>';
  const query = state.search.trim().toLowerCase();
  const phone = query.replace(/[\s()-]/g, '').replace(/^\+66/, '0');
  const rows = state.customers.filter(row => row.name.toLowerCase().includes(query) || (phone && row.phone.includes(phone)));
  return rows.map(row => `<tr><td><strong>${esc(row.name)}</strong></td><td>${esc(row.phone)}</td>
    <td>${row.bookings}</td><td>${row.visits}</td><td>${row.lastVisit ? fullDate(row.lastVisit) : '–'}</td>
    <td>${button('ดูประวัติ', '', `data-action="customer-history" data-phone="${esc(row.phone)}"`, 'secondary')}</td></tr>`).join('')
    || '<tr><td colspan="6" class="empty">ไม่พบลูกค้า</td></tr>';
}

function customerTable() {
  return `<section class="table-card"><div class="table-head">
    <div><h2>รายชื่อลูกค้า</h2><p>รวมคิวของลูกค้าตามเบอร์โทรที่ใช้จอง</p></div>
    <label class="search">${icon('search',17)}<input id="customer-search" type="search" aria-label="ค้นหาลูกค้า" placeholder="ค้นหาชื่อหรือเบอร์โทร" value="${esc(state.search)}"></label>
    </div><div class="table-scroll"><table><thead><tr><th>ลูกค้า</th><th>เบอร์โทร</th><th>นัดหมาย</th>
    <th>ปิดบิลแล้ว</th><th>ปิดบิลล่าสุด</th><th><span class="sr-only">จัดการ</span></th></tr></thead>
    <tbody id="customer-rows">${customerRows()}</tbody></table></div></section>`;
}

function showCustomer(history) {
  modal('ประวัติลูกค้า', `<p class="schedule-summary"><strong>${esc(history[0].name)}</strong><span>${esc(history[0].phone)}</span></p>
    <ul class="block-list">${history.map(row => `<li><div><strong>${esc(row.serviceName)}</strong><br>
    <span>${fullDate(row.date)} · ${row.time} น. · ${esc(row.resource)}</span>
    ${row.note ? `<p>${esc(row.note)}</p>` : ''}</div>${badge(row.status)}</li>`).join('')}</ul>`);
}

function opening(entry) {
  if (entry.weeklyHours?.some(Boolean)) return 'เวลาเปิด–ปิดตามวัน';
  return entry.hours.map(hour => `${String(hour).padStart(2, '0')}:00`).join('–') + ' น.';
}

function publicView() {
  const entry = state.salon;
  return `<div class="public-shell">
    <header class="public-nav">${logo('public')}<div>${button('เช็กการจอง', 'search', 'data-action="lookup"', 'secondary')}<a class="btn secondary staff-link" href="#overview">${icon('grid', 17)} หลังร้าน</a></div></header>
    <main class="public-main">
      <section class="hero public-hero"><div class="hero-content"><h1>${esc(entry.name)}</h1>
        <p class="hero-location"><span>${icon('pin', 17)} ${esc(entry.address)}</span><span>${icon('clock', 17)} ${opening(entry)}</span></p>
        ${button('ดูเวลาว่าง', 'calendar', 'data-action="public-book"', 'light')}
      </div><div class="hero-photo" aria-hidden="true"></div></section>
      ${entry.weeklyHours?.some(Boolean) ? `<details class="info-card"><summary>เวลาเปิด–ปิดรายสัปดาห์</summary><ul>${weekdayNames.map((day,i) => {
        const [open, close] = entry.weeklyHours[i] ?? entry.hours;
        return `<li>วัน${day} · ${open === close ? 'ปิด' : timeOf(open*60) + '–' + timeOf(close*60) + ' น.'}</li>`;
      }).join('')}</ul></details>` : ''}
      <h2>เลือกบริการ</h2>
      <div class="public-grid">${entry.services.map(service => `<article class="venue venue-content">
        <div class="service-card-head"><span class="service-icon">${icon(service.id === 'cut' ? 'scissors' : 'calendar', 19)}</span><strong>${currency(service.price)}</strong></div>
        <h3>${esc(service.name)}</h3><p>${icon('clock', 16)} ${service.duration} นาที</p>
        ${button('จองบริการนี้', '', `data-action="public-book" data-service="${service.id}"`, 'secondary')}
      </article>`).join('')}</div>
    </main>
  </div>`;
}

const categories = { supplies:'ซื้อสต็อก / วัสดุ', rent:'ค่าเช่า', utilities:'ค่าน้ำไฟ', payroll:'ค่าแรงประจำ', other:'ค่าใช้จ่ายอื่น' };
const satang = value => currency(value / 100);
const financePath = (suffix = '', date = state.date) => `/staff/finance${suffix}?date=${date}`;
const amountInput = (name, value = '', required = true) => `<input name="${name}" type="number" min="0" max="1000000" step="0.01" value="${value}" ${required ? 'required' : ''}>`;
const readAmount = value => Math.round(Number(value) * 100);

function financePage() {
  const report = state.finance;
  if (!report || report.date !== state.date) return '<p>กำลังโหลดสรุปยอด…</p>';
  const closing = report.closing;
  const stale = closing && closing.expected !== closing.opening + report.payments.cash - report.cashExpenses;
  const metrics = [['รับชำระ', satang(report.revenue)], ['รายจ่าย', satang(report.expenseTotal)],
    ['เงินรับสุทธิหลังรายจ่าย', satang(report.cashFlow)], ['ผลต่างหลังหักต้นทุนที่บันทึก', report.estimate === null ? 'ข้อมูลไม่ครบ' : satang(report.estimate)]];
  return `<section class="metrics">${metrics.map(([name,value]) => `<article class="metric"><span>${name}</span><strong>${value}</strong></article>`).join('')}</section>
  <div class="info-grid">
    <section class="info-card"><h2>ยอดรับตามช่องทาง</h2><ul>${Object.entries(report.payments).map(([method,total]) => `<li><span>${methodNames[method]}</span><strong>${satang(total)}</strong></li>`).join('')}
      <li><span>บิลที่ชำระ / ส่วนลดรวม</span><strong>${report.bills.length} บิล · ${satang(report.discounts)}</strong></li>
    </ul></section>
    <section class="info-card"><h2>ตรวจนับเงินสด</h2><ul>
      <li><span>รับเงินสดสุทธิระหว่างวัน</span><strong>${satang(report.payments.cash-report.cashExpenses)}</strong></li>
      ${closing ? `<li><span>ยอดที่คาด / ยอดที่นับ</span><strong>${satang(closing.expected)} / ${satang(closing.counted)}</strong></li><li><span>ส่วนต่างล่าสุด</span><strong>${satang(closing.variance)}</strong></li>` : ''}
      </ul>${stale ? '<p>ยอดเงินสดเปลี่ยนหลังตรวจนับ กรุณาตรวจอีกครั้ง</p>' : ''}
      ${button('บันทึกผลตรวจนับ','wallet','data-action="finance-close"','secondary')}
    </section>
    <section class="info-card"><h2>รายจ่าย</h2><ul>${report.expenses.map(row => `<li><span>${row.category === 'commission' ? 'ค่าคอมช่าง' : categories[row.category]} · ${methodNames[row.method]} ${esc(row.note)}</span><strong>${satang(row.amount)}</strong>
      ${row.voided ? '<small>ยกเลิกแล้ว</small>' : row.category === 'commission' ? '' : button('ยกเลิก','','data-action="finance-void" data-id="'+row.id+'"','secondary')}</li>`).join('') || '<li>ยังไม่มีรายจ่าย</li>'}</ul>
      ${button('เพิ่มรายจ่าย','plus','data-action="finance-expense"')}
    </section>
    <section class="info-card"><h2>ต้นทุนและค่าคอม</h2><ul><li><span>วัสดุบริการที่บันทึก</span><strong>${satang(report.materials)}</strong></li>
      <li><span>ค่าคอมที่บันทึก</span><strong>${satang(report.commission)}</strong></li><li><span>ค่าใช้จ่ายดำเนินงาน</span><strong>${satang(report.operating)}</strong></li>
      </ul><p>${report.missingCosts ? `มี ${report.missingCosts} บิลที่ยังไม่มีต้นทุนหรือค่าคอมครบ` : 'คำนวณจากต้นทุนบริการและรายจ่ายที่บันทึก'} · ยอดซื้อสต็อกอยู่ในรายจ่าย</p>
      ${button('ตั้งต้นทุนและค่าคอม','store','data-action="finance-costs"','secondary')}
    </section>
  </div>
  <section class="table-card finance-bills"><div class="table-head"><h2>บิลที่รับชำระในวันที่เลือก</h2></div>
    <div class="table-scroll"><table><thead><tr><th>เลขจอง</th><th>เวลาชำระ</th><th>ช่องทาง</th><th>ยอดรับ</th></tr></thead>
    <tbody>${report.bills.map(bill => `<tr><td>${esc(bill.code)}</td><td>${bangkokClock.format(new Date(bill.paidAt))}</td>
    <td>${methodNames[bill.method]}</td><td>${satang(bill.total)}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">ยังไม่มีบิลที่ชำระ</td></tr>'}</tbody></table></div>
  </section>`;
}

function financeForm(type, costs) {
  const report = state.finance;
  let fields;
  let title;
  if (type === 'expense') {
    title = 'เพิ่มรายจ่าย';
    fields = field('ประเภท', `<select name="category">${opts(Object.entries(categories))}</select>`) +
      field('วิธีจ่าย', `<select name="method">${opts(Object.entries(methodNames))}</select>`) +
      field('จำนวนเงิน (บาท)', amountInput('amount')) + field('หมายเหตุ', '<input name="note" maxlength="240">');
  } else if (type === 'close') {
    title = 'บันทึกผลตรวจนับเงินสด';
    fields = field('เงินทอนตอนเปิดร้าน (บาท)', amountInput('opening', (report.closing?.opening ?? 0)/100)) +
      field('เงินสดที่นับได้ (บาท)', amountInput('counted', report.closing ? report.closing.counted/100 : ''));
  } else {
    title = 'ตั้งต้นทุนและค่าคอม';
    fields = '<p>เว้นว่างเมื่อยังไม่ทราบ ใส่ 0 ถ้าไม่มีต้นทุนหรือค่าคอม ใช้กับบิลที่ปิดหลังบันทึก</p>' +
      state.salon.services.map((item,i) => field(`${esc(item.name)} (บาท)`, amountInput('cost'+i, Object.hasOwn(costs.serviceCosts,item.id) ? costs.serviceCosts[item.id]/100 : '', false))).join('') +
      '<h3>ค่าคอมจากค่าบริการหลังส่วนลด (%)</h3>' +
      state.salon.resources.map((item,i) => field(esc(item.name), `<input name="rate${i}" type="number" min="0" max="100" step="0.01" value="${costs.rates[item.name] ?? ''}">`)).join('');
  }
  modal(title, `<form id="finance-form" data-type="${type}" data-date="${report.date}" data-request="${crypto.randomUUID()}">${fields}${feedback}
    <button class="btn primary" type="submit">บันทึก</button></form>`);
}

const quantity = value => new Intl.NumberFormat('th-TH', { maximumFractionDigits: 3 }).format(value / 1000);
const qtyInput = (name,value = '',min = '0') => `<input name="${name}" type="number" min="${min}" max="1000000" step="0.001" value="${value}" required>`;
const stockAmount = value => Math.round(Number(value) * 1000);

function inventoryPage() {
  const { items, recent } = state.inventory ?? { items: [], recent: [] };
  const labels = { receive:'รับเข้า',use:'ตัดเอง',bill:'ตัดจากบิล' };
  return `<section class="table-card"><div class="table-head">
    <div><h2>รายการสต็อก</h2><p>${items.filter(row => row.quantity <= row.threshold).length} รายการถึงจุดเตือน</p></div>
    ${button('เพิ่มรายการ','plus','data-action="stock-edit"')}
    </div><div class="table-scroll"><table><thead><tr><th>สินค้า / วัสดุ</th><th>คงเหลือ</th><th>จุดเตือน</th><th>จัดการ</th></tr></thead>
    <tbody>${items.map(row => `<tr><td><strong>${esc(row.name)}</strong></td><td>${quantity(row.quantity)} ${esc(row.unit)}
      ${row.quantity <= row.threshold ? '<small>ใกล้หมด</small>' : ''}</td><td>${quantity(row.threshold)}</td>
      <td><div class="dialog-actions">${button('รับเข้า','','data-action="stock-receive" data-id="'+row.id+'"','secondary')}
      ${button('ตัดเอง','','data-action="stock-use" data-id="'+row.id+'"','secondary')}
      ${button('แก้ไข','','data-action="stock-edit" data-id="'+row.id+'"','secondary')}</div></td></tr>`).join('') || '<tr><td colspan="4" class="empty">ยังไม่มีรายการสต็อก</td></tr>'}</tbody>
    </table></div></section>
    <section class="table-card finance-bills"><div class="table-head"><h2>ความเคลื่อนไหวล่าสุด</h2></div><div class="table-scroll"><table>
    <thead><tr><th>วันที่</th><th>รายการ</th><th>ประเภท</th><th>จำนวน</th><th>หมายเหตุ</th></tr></thead><tbody>
    ${recent.map(row => `<tr><td>${fullDate(bangkokDay.format(new Date(row.created)))}</td><td>${esc(row.name)}</td>
    <td>${labels[row.kind]}</td><td>${row.delta > 0 ? '+' : ''}${quantity(row.delta)} ${esc(row.unit)}</td>
    <td>${esc(row.note)}${row.booking ? ' · ' + esc(row.booking) : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">ยังไม่มีความเคลื่อนไหว</td></tr>'}
    </tbody></table></div></section>`;
}

function stockForm(type, item) {
  const form = type === 'edit' ? field('ชื่อ', `<input name="name" maxlength="80" value="${esc(item?.name)}" required>`) +
    field('หน่วย เช่น มล. ขวด หรือชิ้น', `<input name="unit" maxlength="30" value="${esc(item?.unit)}" ${item ? 'readonly' : ''} required>`) +
    field('เตือนเมื่อเหลือไม่เกิน', qtyInput('threshold',(item?.threshold ?? 0)/1000)) +
    field('ผูกสินค้าในบิล (ตัด 1 หน่วยต่อชิ้นที่ขาย)', `<select name="product">${opts([['','ไม่ผูกสินค้า'],...state.salon.items.map(row=>[row.id,row.name])],item?.product ?? '')}</select>`) +
    '<details><summary>วัสดุที่ใช้ต่อบริการ (ตามหน่วยที่ระบุ)</summary>' +
    state.salon.services.map((row,i) => field(esc(row.name),qtyInput('recipe'+i,(item?.recipe[row.id] ?? 0)/1000))).join('') + '</details>'
    : field(`จำนวน (${esc(item.unit)})`,qtyInput('quantity','','0.001')) + field('เหตุผล', '<input name="note" maxlength="240" required>');
  const title = type === 'edit' ? (item ? 'แก้ไขสต็อก' : 'เพิ่มรายการสต็อก') : (type === 'receive' ? 'รับเข้าสต็อก' : 'ตัดสต็อก');
  modal(title,`<form id="stock-form" data-type="${type}" data-id="${item?.id ?? ''}" data-request="${crypto.randomUUID()}">
    ${form}${feedback}<button class="btn primary" type="submit">บันทึก</button></form>`);
}

const commissionPath = period => '/staff/finance/commissions?' + new URLSearchParams(period);
const totalCommission = rows => rows.reduce((sum,row)=>sum+(row.commission ?? 0),0);

function commissionPage() {
  const rows = state.commissions ?? [];
  const teams = new Map();
  for (const row of rows) {
    if (!teams.has(row.stylist)) teams.set(row.stylist,[]);
    teams.get(row.stylist).push(row);
  }
  return `<section class="info-card"><form id="commission-period"><div class="form-grid">
    ${field('ตั้งแต่วันที่',`<input name="from" type="date" value="${state.commissionPeriod.from}" required>`)}
    ${field('ถึงวันที่',`<input name="to" type="date" value="${state.commissionPeriod.to}" required>`)}
    </div>${feedback}<button class="btn primary" type="submit">แสดงรอบนี้</button></form></section>
    <section class="table-card finance-bills"><div class="table-head"><div><h2>สรุปค่าคอมตามช่าง</h2><p>อิงวันที่ชำระบิลตามเวลาไทย</p></div></div>
    <div class="table-scroll"><table><thead><tr><th>ช่าง</th><th>ยอดบิล</th><th>ค่าคอมค้างจ่าย</th><th>ค่าคอมจ่ายแล้ว</th><th>บิลขาดข้อมูล</th><th>จัดการ</th></tr></thead>
    <tbody>${Array.from(teams,([stylist,bills]) => {
      const pending = totalCommission(bills.filter(row=>row.payout === null));
      return `<tr><td><strong>${esc(stylist)}</strong></td><td>${currency(bills.reduce((sum,row)=>sum+row.total,0))}</td>
        <td>${satang(pending)}</td><td>${satang(totalCommission(bills.filter(row=>row.payout !== null)))}</td>
        <td>${bills.filter(row=>row.commission === null).length}</td><td>${button('รายละเอียด','','data-action="commission-detail" data-stylist="'+esc(stylist)+'"','secondary')}</td></tr>`;
    }).join('') || '<tr><td colspan="6" class="empty">ไม่มีบิลที่ชำระในช่วงนี้</td></tr>'}</tbody></table></div></section>`;
}

function commissionDetails(stylist) {
  const rows = state.commissions.filter(row=>row.stylist === stylist);
  const pending = rows.filter(row=>row.payout === null && row.commission > 0);
  modal('ค่าคอม · ' + esc(stylist), `<ul class="block-list">${rows.map(row=>`<li><span>${esc(row.code)} · ${fullDate(bangkokDay.format(new Date(row.paidAt)))}
    ${row.payout !== null ? ` · จ่ายแล้ว #${row.payout} · ${fullDate(bangkokDay.format(new Date(row.payoutAt)))} · ${methodNames[row.payoutMethod]}` : ''}</span><strong>${row.commission === null ? 'ไม่มีข้อมูล' : satang(row.commission)}</strong></li>`).join('')}</ul>
    ${pending.length ? `<form id="commission-pay" data-stylist="${esc(stylist)}"><p>ยอดค้างจ่าย ${satang(totalCommission(pending))}</p>
    ${field('ช่องทางที่จ่ายแล้ว','<select name="method"><option value="cash">เงินสด</option><option value="transfer">เงินโอน</option></select>')}
    ${feedback}<button class="btn primary" type="submit">บันทึกว่าจ่ายแล้ว</button></form>` : ''}`);
}

function render() {
  if (state.screen === 'public') { app.innerHTML = publicView(); return; }
  const overview = state.screen === 'overview';
  const info = state.screen === 'shops';
  const customers = state.screen === 'customers';
  const inventory = state.screen === 'inventory';
  const commissions = state.screen === 'commissions';
  const label = menu.find(([id]) => id === state.screen)[2];
  const scroll = app.querySelector('.timeline-scroll')?.scrollLeft ?? 0;
  app.innerHTML = `<div class="workspace">${sidebar()}<div class="main">
    <header class="topbar"><div class="breadcrumb"><span>จัดการร้าน</span>${icon('right', 13)}<strong>${label}</strong></div>
      <div class="topbar-actions"><a href="#public" class="btn secondary header-public">${icon('external', 17)} หน้าจองลูกค้า</a>
      ${state.session.demo ? '' : button('ออกจากระบบ', '', 'data-action="logout"', 'secondary mobile-logout')}</div>
    </header>
    <main class="content ${overview ? 'dashboard-content' : ''}">
      <div class="section-heading"><div><h1>${overview ? 'ตารางนัดหมาย' : label}</h1><p class="eyebrow">${info || customers || inventory ? esc(state.salon.name) : thaiDay(state.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p></div>
      <div class="heading-controls">${info || overview || customers || inventory || commissions ? '' : storeDay()}${overview || state.screen === 'bookings' ? button('เพิ่มการจอง', 'plus', 'data-action="new"') : ''}${info ? button('แก้ไขข้อมูลร้าน', 'store', 'data-action="settings"') : ''}</div></div>
      ${overview ? metrics() + timeline() + queuePreview() : info ? shopInfo() : customers ? customerTable() : inventory ? inventoryPage() : commissions ? commissionPage() : state.screen === 'finance' ? financePage() : table()}
    </main>
  </div></div>`;
  if (overview) {
    app.querySelector('.timeline-scroll').scrollLeft = scroll;
    refreshMarker();
  }
}

function modal(title, content) {
  dialog.innerHTML = `<header class="dialog-head"><h2 id="dialog-title">${title}</h2><button type="button" class="icon-btn" data-action="close" aria-label="ปิด">${icon('x')}</button></header><div class="dialog-body">${content}</div>`;
  if (!dialog.open) dialog.showModal();
}

function message(form, value) {
  const feedback = form.querySelector('.form-error');
  feedback.textContent = value;
  feedback.hidden = !value;
}

function notice(value) {
  const toast = document.querySelector('#toast');
  toast.textContent = value;
  toast.hidden = false;
  clearTimeout(notice.timeout);
  notice.timeout = setTimeout(() => { toast.hidden = true; }, 4000);
}

function field(label, html) {
  return `<label class="field"><span>${label}</span>${html}</label>`;
}

const feedback = '<p class="form-error" role="alert" hidden></p>';

function serviceFields(service = { id: '', name: '', price: 0, duration: 30 }) {
  return `<fieldset class="service-editor" data-id="${esc(service.id)}"><legend>บริการ</legend>
    ${field('ชื่อบริการ', `<input name="serviceName" maxlength="80" value="${esc(service.name)}" required>`)}
    <div class="form-grid">${field('ราคา (บาท)', `<input type="number" name="price" min="0" max="100000" step="1" value="${service.price}" required>`)}
    ${field('ระยะเวลา (นาที)', `<input type="number" name="duration" min="30" step="30" value="${service.duration}" required>`)}</div>
    ${service.id ? '' : button('นำรายการใหม่นี้ออก', '', 'data-action="remove-new-service"', 'secondary')}</fieldset>`;
}

function settingsForm() {
  const salon = state.salon;
  const hourSelect = (name, current, first) => `<select name="${name}">${opts(Array.from({length: 24}, (_, i) => [first+i, timeOf((first+i)*60)]), current)}</select>`;
  modal('แก้ไขข้อมูลร้าน', `<form id="settings-form" data-revision="${salon.revision}">
    ${field('ชื่อร้าน', `<input name="shopName" maxlength="80" value="${esc(salon.name)}" required>`)}
    ${field('ที่อยู่ / สาขา', `<input name="address" maxlength="180" value="${esc(salon.address)}" required>`)}
    <div class="form-grid">${field('เวลาเปิดมาตรฐาน', hourSelect('openHour', salon.hours[0], 0))}${field('เวลาปิดมาตรฐาน', hourSelect('closeHour', salon.hours[1], 1))}</div>
    <details><summary>เวลาเปิดแยกตามวัน</summary>
    ${weekdayNames.map((day,i) => {
      const hours = salon.weeklyHours?.[i];
      return `<fieldset><legend>วัน${day}</legend>
        ${field('รูปแบบ', `<select name="dayMode${i}">${opts([['default','ใช้เวลามาตรฐาน'],['custom','ใช้เวลาที่ระบุ'],['closed','ปิดทั้งวัน']], !hours ? 'default' : hours[1] ? 'custom' : 'closed')}</select>`)}
        <div class="form-grid">${field('เปิด',hourSelect('dayOpen'+i,hours?.[0] ?? salon.hours[0],0))}
        ${field('ปิด',hourSelect('dayClose'+i,hours?.[1] || salon.hours[1],1))}</div></fieldset>`;
    }).join('')}</details>
    <div id="service-editors">${salon.services.map(serviceFields).join('')}</div>
    ${button('เพิ่มบริการ', 'plus', 'data-action="add-service"', 'secondary')}
    ${feedback}<button class="btn primary full" type="submit">บันทึกข้อมูลร้าน</button></form>`);
}

function stylistField(person) {
  return `<fieldset class="stylist-editor"><legend>ช่าง</legend>
    ${field('ชื่อช่าง', `<input name="stylistName" maxlength="60" value="${esc(person?.name)}" ${person ? 'readonly' : ''} required>`)}
    ${field('ตำแหน่ง', `<input name="stylistRole" maxlength="60" value="${esc(person?.role ?? 'ช่างทำผม')}" required>`)}
    ${button('ลบจากรายชื่อ', '', 'data-action="remove-stylist"', 'danger')}</fieldset>`;
}

function rosterForm() {
  modal('จัดการช่าง', `<form id="roster-form" data-revision="${state.salon.revision}"><p>การเพิ่มหรือลบจะมีผลเมื่อกดบันทึกรายชื่อ</p>
    <div id="stylist-list">${state.salon.resources.map(stylistField).join('')}</div>
    ${button('เพิ่มช่าง', 'plus', 'data-action="add-stylist"', 'secondary')}${feedback}
    <button type="submit" class="btn primary full">บันทึกรายชื่อ</button></form>`);
}

function blocksForm() {
  const options = [['', 'วันหยุดทั้งร้าน'], ...state.salon.resources.map(person => [person.name, person.name])];
  const hours = hoursFor(state.date);
  const [open, close] = hours[0] === hours[1] ? state.salon.hours : hours;
  const times = Array.from({length:(close-open)*2+1}, (_,i)=>timeOf(open*60+i*30));
  modal('วันหยุดร้านและช่วงพักช่าง', `<p>${fullDate(state.date)}</p>
    <ul class="block-list">${state.blocks.map(block => `<li><span>${block.resource ? esc(block.resource) + ' · ' + block.start + '–' + block.end : 'วันหยุดทั้งร้าน'}</span>${button('เปิดรับคิว', '', `data-action="unblock" data-id="${block.id}"`, 'secondary')}</li>`).join('')}</ul>
    <form id="block-form">${field('ปิดรับคิวสำหรับ', `<select name="resource" id="block-resource">${opts(options,state.stylist)}</select>`)}
    <div class="form-grid" id="block-times" ${state.stylist ? '' : 'hidden'}>${field('ตั้งแต่', `<select name="start">${opts(times.slice(0,-1).map(t=>[t,t]))}</select>`)}
    ${field('ถึง', `<select name="end">${opts(times.slice(1).map(t=>[t,t]))}</select>`)}</div>
    ${feedback}<button class="btn primary full" type="submit">บันทึกเวลาปิดรับคิว</button></form>`);
}

function stylistOptions(any = false) {
  return [...(any ? [['', 'ช่างคนไหนก็ได้']] : []), ...state.salon.resources.map(stylist => [stylist.name, stylist.name])];
}

function bookingForm(staff, { time = '', resource = '', service = '' } = {}) {
  const entry = state.salon;
  const today = bangkokDay.format();
  if (time && resource && !service) {
    const next = state.rows.find(row => row.resource === resource && isOnSchedule(row) && row.time > time);
    const stops = state.blocks.filter(block => (!block.resource || block.resource === resource) && block.start > time);
    const available = Math.min(next ? minutes(next.time) : hoursFor(state.date)[1]*60, ...stops.map(block=>minutes(block.start))) - minutes(time);
    service = entry.services.find(item => item.duration <= available)?.id ?? '';
  }
  modal(staff ? 'เพิ่มนัดหมาย' : `จองคิว · ${esc(entry.name)}`, `<form id="booking-form" data-staff="${staff ? 1 : 0}" data-time="${esc(time)}">
    ${field('บริการหลัก', `<select name="service">${opts(entry.services.map(item => [item.id, `${item.name} · ${item.duration} นาที · ${currency(item.price)}`]), service)}</select>`)}
    <details><summary>เพิ่มบริการในคิวเดียว</summary>
    ${entry.services.map(item => `<label class="field"><span><input type="checkbox" name="extra-service" value="${esc(item.id)}"> ${esc(item.name)} · ${item.duration} นาที · ${currency(item.price)}</span></label>`).join('')}</details>
    <p id="service-total" aria-live="polite"></p>
    ${field('เลือกช่าง', `<select name="resource">${opts(stylistOptions(true), resource || (staff ? state.stylist : ''))}</select>`)}
    <div class="form-grid">${field('วันที่', `<input type="date" name="date" required value="${staff ? state.date : today}" ${staff ? '' : `min="${today}"`}>`)}
    ${field('เวลาเริ่ม', '<select name="time" required disabled><option value="">กำลังโหลด…</option></select>')}</div>
    <div class="form-grid">${field('ชื่อผู้จอง', '<input name="name" maxlength="80" autocomplete="name" required>')}
    ${field('เบอร์โทร', '<input name="phone" type="tel" maxlength="20" autocomplete="tel" required>')}</div>
    ${field('หมายเหตุ (ถ้ามี)', '<textarea name="note" rows="2" maxlength="240"></textarea>')}
    ${feedback}<button class="btn primary full" type="submit" disabled>${icon('check', 18)} ยืนยันการจอง</button>
  </form>`);
  loadSlots(dialog.querySelector('form'));
}

function scheduleForm(row) {
  modal('เลื่อนนัดหมาย', `<form id="schedule-form" data-staff="1" data-time="${row.time}" data-code="${row.code}" data-service="${esc(row.service)}">
    <p class="schedule-summary"><strong>${esc(row.name)}</strong><span>${esc(row.serviceName)} · ${minutes(row.end) - minutes(row.time)} นาที</span></p>
    ${field('เลือกช่าง', `<select name="resource">${opts(stylistOptions(), row.resource)}</select>`)}
    <div class="form-grid">${field('วันที่', `<input name="date" type="date" value="${row.date}" required>`)}
    ${field('เวลาเริ่ม', '<select name="time" required disabled><option value="">กำลังโหลด…</option></select>')}</div>
    ${feedback}<div class="dialog-actions">${button('ย้อนกลับ', '', 'data-action="back-details"', 'secondary')}
    <button class="btn primary" type="submit" disabled>${icon('check', 18)} บันทึกการเลื่อนคิว</button></div>
  </form>`);
  loadSlots(dialog.querySelector('form'));
}

async function loadSlots(form) {
  const { service, date, time, resource } = form.elements;
  const preferred = time.value || form.dataset.time;
  const request = form.slotRequest = (form.slotRequest ?? 0) + 1;
  const submit = form.querySelector('[type="submit"]');
  time.disabled = submit.disabled = true;
  time.innerHTML = '<option value="">กำลังโหลด…</option>';
  message(form, '');
  if (!date.value) { time.innerHTML = '<option value="">เลือกวันที่ก่อน</option>'; return; }
  try {
    const ids = service ? bookingServices(form) : [form.dataset.service];
    const total = form.querySelector('#service-total');
    if (total) {
      const selected = state.salon.services.filter(item => ids.includes(item.id));
      total.textContent = `${selected.reduce((sum,item) => sum + item.duration,0)} นาที · ${currency(selected.reduce((sum,item) => sum + item.price,0))}`;
    }
    const slots = await api(`/slots?${new URLSearchParams({
      shop: state.salon.id, staff: form.dataset.staff, service: ids.join(','),
      date: date.value, party: 1, resource: resource.value, code: form.dataset.code ?? ''
    })}`);
    if (request !== form.slotRequest) return;
    time.innerHTML = slots.length ? opts([['', 'เลือกเวลา'], ...slots.map(slot => [slot, `${slot} น.`])], preferred) : '<option value="">ไม่มีช่วงเวลาว่าง</option>';
    time.disabled = submit.disabled = !slots.length;
  } catch (error) {
    if (request !== form.slotRequest) return;
    time.innerHTML = '<option value="">โหลดเวลาไม่สำเร็จ</option>';
    message(form, error.message);
  }
}

function bookingServices(form) {
  const values = new FormData(form);
  return [...new Set([values.get('service'), ...values.getAll('extra-service')])];
}

function lookupForm() {
  modal('เช็กการจอง', `<form id="lookup-form">
    ${field('เลขการจอง', '<input name="code" placeholder="JC-…" maxlength="13" required>')}
    ${field('เบอร์โทรที่ใช้จอง', '<input name="phone" type="tel" maxlength="20" required>')}
    ${feedback}<button class="btn primary full" type="submit">${icon('search', 18)} ค้นหาการจอง</button>
  </form>`);
}

function details(row, staff, phone) {
  const entry = state.salon;
  const staffActions = [];
  if (row.status === 'booked') staffActions.push(button('เช็กอิน', 'check', 'data-action="status" data-status="arrived"'),
    button('เลื่อนคิว', 'calendar', 'data-action="reschedule"', 'secondary'),
    button('ไม่มาตามนัด', '', 'data-action="status" data-status="missed"', 'secondary'));
  if (row.status === 'arrived') staffActions.push(button('คิดบิล', 'receipt', 'data-action="bill"'));
  if (['booked', 'arrived'].includes(row.status)) staffActions.push(button('ยกเลิกการจอง', '', 'data-action="status" data-status="canceled"', 'danger'));
  dialog.context = { row, phone };
  modal('รายละเอียดการจอง', `
    <div class="reservation-id"><span>เลขการจอง <strong>${row.code}</strong></span>${badge(row.status)}</div>
    <dl class="detail-list"><div><dt>ร้าน</dt><dd>${esc(entry.name)}</dd></div><div><dt>ผู้จอง</dt><dd>${esc(row.name)}${staff ? ` · ${esc(row.phone)}` : ''}</dd></div>
    <div><dt>วันและเวลา</dt><dd>${fullDate(row.date)} · ${row.time}–${row.end} น.</dd></div>
    <div><dt>บริการ</dt><dd>${esc(row.serviceName)}</dd></div><div><dt>ช่าง</dt><dd>${esc(row.resource)}</dd></div>
    ${row.note ? `<div><dt>หมายเหตุ</dt><dd>${esc(row.note)}</dd></div>` : ''}</dl>
    ${row.bill ? receipt(row.bill) : ''}
    <div class="dialog-actions">${staff ? staffActions.join('') : row.status === 'booked' && phone ? button('ยกเลิกการจอง', '', 'data-action="customer-cancel"', 'danger') : ''}
    ${row.bill ? button('พิมพ์บิล', 'print', 'data-action="print"', 'secondary') : ''}</div>`);
}

function receipt(bill) {
  return `<section class="receipt"><h3>บิลที่ชำระแล้ว</h3>
    ${bill.lines.map(line => `<div><span>${esc(line.name)} × ${line.quantity}</span><strong>${currency(line.quantity * line.price)}</strong></div>`).join('')}
    ${bill.discount ? `<div><span>ส่วนลด</span><strong>−${currency(bill.discount)}</strong></div>` : ''}
    <div class="total"><strong>ยอดชำระ</strong><strong>${currency(bill.total)}</strong></div><p>ช่องทางชำระเงิน · ${methodNames[bill.method]}</p></section>`;
}

function billingForm(row) {
  const products = state.salon.items;
  modal('คิดบิล', `<form id="bill-form" data-base="${row.base}">
    <div class="base-line"><strong>${esc(row.serviceName)} × ${row.party}</strong><strong>${currency(row.base)}</strong></div>
    <fieldset><legend>เพิ่มรายการในบิล</legend>${products.map(product => `<label class="bill-item"><span>${esc(product.name)} <small>${currency(product.price)}</small></span><input type="number" name="${product.id}" aria-label="จำนวน ${esc(product.name)}" min="0" max="99" value="0" required data-price="${product.price}"></label>`).join('')}</fieldset>
    <div class="form-grid">${field('ส่วนลด (บาท)', '<input type="number" name="discount" min="0" step="1" value="0" required>')}
    ${field('ช่องทางชำระเงิน', `<select name="method">${opts(Object.entries(methodNames))}</select>`)}</div>
    <div class="base-line total"><strong>ยอดสุทธิ</strong><output id="bill-total">${currency(row.base)}</output></div>
    ${feedback}<button type="submit" class="btn primary full">${icon('check', 18)} บันทึกการชำระเงิน</button>
  </form>`);
  updateBillTotal(dialog.querySelector('form'));
}

function updateBillTotal(form) {
  const subtotal = Array.from(form.querySelectorAll('[data-price]')).reduce((sum, input) => sum + (input.valueAsNumber || 0) * Number(input.dataset.price), Number(form.dataset.base));
  form.elements.discount.max = subtotal;
  form.querySelector('#bill-total').value = currency(subtotal - (form.elements.discount.valueAsNumber || 0));
}

function confirmAction(question, action, back) {
  modal(question, `<div class="dialog-actions">${button('ย้อนกลับ', '', 'data-action="back-confirm"', 'secondary')}${button('ยืนยัน', 'check', 'data-action="confirm"', 'danger')}</div>`);
  dialog.confirm = { action, back };
}

async function updateStatus(row, status) {
  const result = await api(`/staff/bookings/${row.code}`, { status }, 'PATCH');
  details(result, true);
  notice('บันทึกสถานะแล้ว');
  await loadStaff();
}

document.addEventListener('click', async event => {
  const control = event.target.closest('[data-action]');
  if (!control) return;
  const { action, code, status, time, resource, service } = control.dataset;
  const context = dialog.context;
  try {
    if (action === 'commission-detail') commissionDetails(control.dataset.stylist);
    if (['stock-edit','stock-receive','stock-use'].includes(action)) {
      stockForm(action.slice(6),state.inventory.items.find(item => item.id === Number(control.dataset.id)));
    }
    if (action === 'finance-expense') financeForm('expense');
    if (action === 'finance-close') financeForm('close');
    if (action === 'finance-costs') financeForm('costs', await api(financePath('/costs')));
    if (action === 'finance-void') {
      const date = state.date;
      confirmAction('ยืนยันยกเลิกรายจ่ายนี้?', async () => {
        await api(financePath('/void',date), { id: Number(control.dataset.id) });
        dialog.close();
        await loadStaff();
      }, () => dialog.close());
    }
    if (action === 'logout') {
      await api('/session', null, 'DELETE');
      state.session.role = null;
      navigate();
    }
    if (action === 'day-sheet') {
      const date = state.date;
      const { bookings, blocks } = await api(`/staff?${new URLSearchParams({ shop: state.salon.id, date })}`);
      downloadDaySheet(date, bookings, blocks, statusNames);
    }
    if (action === 'customer-history') {
      const history = await api('/staff/customer-history', { phone: control.dataset.phone });
      if (state.screen === 'customers') showCustomer(history);
    }
    if (action === 'settings') settingsForm();
    if (action === 'roster') rosterForm();
    if (action === 'add-stylist') {
      const list = dialog.querySelector('#stylist-list');
      list.insertAdjacentHTML('beforeend', stylistField());
      list.lastElementChild.querySelector('input').focus();
    }
    if (action === 'remove-stylist') control.closest('fieldset').remove();
    if (action === 'blocks') blocksForm();
    if (action === 'unblock') {
      await api('/staff/unblock', { id: Number(control.dataset.id) });
      await loadStaff();
      blocksForm();
    }
    if (action === 'add-service') {
      const list = dialog.querySelector('#service-editors');
      list.insertAdjacentHTML('beforeend', serviceFields());
      list.lastElementChild.querySelector('input').focus();
    }
    if (action === 'remove-new-service') control.closest('fieldset').remove();
    if (action === 'new') bookingForm(true);
    if (action === 'new-slot') bookingForm(true, { time, resource });
    if (action === 'public-book') bookingForm(false, { service });
    if (action === 'lookup') lookupForm();
    if (action === 'details') details(state.rows.find(row => row.code === code), true);
    if (action === 'close') dialog.close();
    if (action === 'bill') billingForm(context.row);
    if (action === 'reschedule') scheduleForm(context.row);
    if (action === 'back-details') details(context.row, true);
    if (action === 'print') window.print();
    if (action === 'back-confirm') dialog.confirm.back();
    if (action === 'confirm') {
      control.disabled = true;
      try { await dialog.confirm.action(); } finally { control.disabled = false; }
    }
    if (action === 'status') {
      if (status === 'arrived') {
        control.disabled = true;
        try { await updateStatus(context.row, status); } finally { control.disabled = false; }
      } else confirmAction(status === 'canceled' ? 'ยืนยันยกเลิกการจอง?' : 'ยืนยันว่าลูกค้าไม่มาตามนัด?', () => updateStatus(context.row, status), () => details(context.row, true));
    }
    if (action === 'customer-cancel') confirmAction('ยืนยันยกเลิกการจอง?', async () => {
      const result = await api('/cancel', { code: context.row.code, phone: context.phone });
      details(result, false);
      notice('ยกเลิกการจองแล้ว');
    }, () => details(context.row, false, context.phone));
    if (['previous-day', 'next-day'].includes(action)) {
      const date = new Date(`${state.date}T00:00:00Z`);
      date.setUTCDate(date.getUTCDate() + (action === 'next-day' ? 1 : -1));
      state.date = date.toISOString().slice(0, 10);
      await loadStaff();
    }
    if (action === 'today') {
      state.date = bangkokDay.format();
      await loadStaff();
    }
  } catch (error) { notice(error.message); }
});

document.addEventListener('change', event => {
  const input = event.target;
  if (input.id === 'block-resource') dialog.querySelector('#block-times').hidden = !input.value;
  if (input.id === 'stylist-filter') {
    state.stylist = input.value;
    render();
    document.querySelector('#stylist-filter').focus();
  }
  if (input.id === 'staff-date' && input.value) { state.date = input.value; loadStaff(); }
  if (input.id === 'status-filter') {
    state.filter = input.value;
    document.querySelector('#table-body').innerHTML = tableRows();
  }
  if (['booking-form', 'schedule-form'].includes(input.form?.id) && ['date', 'service', 'resource', 'extra-service'].includes(input.name)) loadSlots(input.form);
});

document.addEventListener('input', event => {
  if (event.target.id === 'customer-search') {
    state.search = event.target.value;
    document.querySelector('#customer-rows').innerHTML = customerRows();
  }
  if (event.target.id === 'search') {
    state.search = event.target.value;
    document.querySelector('#table-body').innerHTML = tableRows();
  }
  if (event.target.form?.id === 'bill-form') updateBillTotal(event.target.form);
});

document.addEventListener('submit', async event => {
  const form = event.target;
  event.preventDefault();
  const values = Object.fromEntries(new FormData(form));
  const submit = form.querySelector('[type="submit"]');
  submit.disabled = true;
  message(form, '');
  try {
    if (form.id === 'commission-period') {
      const period = { from:values.from,to:values.to };
      const rows = await api(commissionPath(period));
      state.commissionPeriod = period;
      state.commissions = rows;
      if (state.screen === 'commissions') render();
    }
    if (form.id === 'commission-pay') {
      const stylist = form.dataset.stylist;
      const codes = state.commissions.filter(row=>row.stylist === stylist && row.commission > 0 && row.payout === null).map(row=>row.code);
      state.commissions = await api(commissionPath(state.commissionPeriod),{stylist,method:values.method,codes});
      dialog.close();
      if (state.screen === 'commissions') render();
      notice('บันทึกการจ่ายค่าคอมแล้ว');
    }
    if (form.id === 'stock-form') {
      const { type, id, request } = form.dataset;
      if (type === 'edit') {
        const recipe = Object.fromEntries(state.salon.services.flatMap((row,i) => Number(values['recipe'+i]) > 0 ? [[row.id,stockAmount(values['recipe'+i])]] : []));
        state.inventory = await api('/staff/inventory',{ name:values.name,unit:values.unit,product:values.product,threshold:stockAmount(values.threshold),
          id: id ? Number(id) : null,recipe },'PUT');
      } else {
        state.inventory = await api('/staff/inventory/move',{id:Number(id),kind:type,quantity:stockAmount(values.quantity),note:values.note,requestId:request});
      }
      dialog.close();
      render();
      notice('บันทึกสต็อกแล้ว');
    }
    if (form.id === 'finance-form') {
      const { date, type, request } = form.dataset;
      if (type === 'expense') await api(financePath('/expense',date), { ...values, amount: readAmount(values.amount), requestId: request });
      if (type === 'close') await api(financePath('/close',date), { opening: readAmount(values.opening), counted: readAmount(values.counted) });
      if (type === 'costs') {
        const serviceCosts = Object.fromEntries(state.salon.services.flatMap((item,i) => values['cost'+i] === '' ? [] : [[item.id,readAmount(values['cost'+i])]]));
        const rates = Object.fromEntries(state.salon.resources.flatMap((item,i) => values['rate'+i] === '' ? [] : [[item.name,Number(values['rate'+i])]]));
        await api(financePath('/costs'), { serviceCosts, rates }, 'PUT');
      }
      dialog.close();
      await loadStaff();
      notice('บันทึกแล้ว');
    }
    if (form.id === 'login-form') {
      Object.assign(state.session, await api('/session', values));
      navigate();
    }
    if (form.id === 'roster-form') {
      const resources = Array.from(form.querySelectorAll('.stylist-editor'), row => ({
        name: row.querySelector('[name="stylistName"]').value, role: row.querySelector('[name="stylistRole"]').value
      }));
      state.salon = await api('/staff/settings', { ...state.salon, revision: Number(form.dataset.revision), resources }, 'PUT');
      if (!resources.some(person => person.name === state.stylist)) state.stylist = '';
      dialog.close();
      await loadStaff();
      notice('บันทึกรายชื่อช่างแล้ว');
    }
    if (form.id === 'block-form') {
      await api('/staff/blocks', { ...values, date: state.date });
      dialog.close();
      await loadStaff();
      notice('ปิดรับคิวตามช่วงที่เลือกแล้ว');
    }
    if (form.id === 'settings-form') {
      const services = Array.from(form.querySelectorAll('.service-editor'), row => ({
        id: row.dataset.id, name: row.querySelector('[name="serviceName"]').value,
        price: row.querySelector('[name="price"]').valueAsNumber, duration: row.querySelector('[name="duration"]').valueAsNumber
      }));
      state.salon = await api('/staff/settings', { revision: Number(form.dataset.revision), name: values.shopName, address: values.address,
        hours: [Number(values.openHour), Number(values.closeHour)], services,
        weeklyHours: weekdayNames.map((_, i) => values['dayMode'+i] === 'closed' ? [0,0] : values['dayMode'+i] === 'custom'
          ? [Number(values['dayOpen'+i]), Number(values['dayClose'+i])] : null) }, 'PUT');
      dialog.close();
      render();
      notice('บันทึกข้อมูลร้านแล้ว');
    }
    if (form.id === 'booking-form') {
      const staff = form.dataset.staff === '1';
      const row = await api(staff ? '/staff/bookings' : '/bookings', { ...values, service: bookingServices(form).join(','), shop: state.salon.id, party: 1 });
      details(row, staff, values.phone);
      notice('จองคิวสำเร็จ');
      if (staff) { state.date = row.date; await loadStaff(); }
    }
    if (form.id === 'schedule-form') {
      const row = await api(`/staff/bookings/${form.dataset.code}/schedule`, values, 'PATCH');
      state.date = row.date;
      if (state.stylist && state.stylist !== row.resource) state.stylist = row.resource;
      details(row, true);
      notice('เลื่อนนัดหมายแล้ว');
      await loadStaff();
    }
    if (form.id === 'lookup-form') details(await api('/lookup', values), false, values.phone);
    if (form.id === 'bill-form') {
      const { row } = dialog.context;
      const items = [...form.querySelectorAll('[data-price]')].filter(input => input.valueAsNumber > 0)
        .map(input => ({ id: input.name, quantity: input.valueAsNumber }));
      const bill = await api(`/staff/bookings/${row.code}/bill`, { items, discount: Number(values.discount), method: values.method });
      details({ ...row, status: 'paid', bill }, true);
      notice('บันทึกการชำระเงินแล้ว');
      await loadStaff();
    }
  } catch (error) {
    if (['booking-form', 'schedule-form'].includes(form.id)) await loadSlots(form);
    message(form, error.message);
  } finally {
    if (!form.elements.time?.disabled) submit.disabled = false;
  }
});

try {
  [state.salon] = await api('/shops');
  state.session = await api('/session');
  if (!state.salon) throw new Error('ไม่พบข้อมูลร้าน');
  window.addEventListener('hashchange', navigate);
  setInterval(refreshMarker, 15_000);
  navigate();
} catch (error) {
  app.innerHTML = `<p class="initial" role="alert">${esc(error.message)}</p>`;
}
