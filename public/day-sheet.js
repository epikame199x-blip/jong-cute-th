// Adapted from OpenSalon src/client/lib/day-sheet.ts (MIT). See THIRD_PARTY_NOTICES.md.
const headers = ['วันที่', 'เริ่ม', 'สิ้นสุด', 'ประเภท', 'เลขจอง', 'ช่าง', 'ลูกค้า', 'เบอร์โทร', 'บริการ', 'สถานะ', 'หมายเหตุ'];

function csvCell(value) {
  let text = String(value ?? '');
  if (/^[\s\uFEFF]*[=+\-@＝＋－＠]/u.test(text) || /^[\t\r\n]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

export function buildDaySheetCsv(date, appointments, blocks, statuses) {
  const rows = [
    ...appointments.map(row => [date, row.time, row.end, 'นัดหมาย', row.code, row.resource, row.name,
      row.phone ? `'${row.phone}` : '', row.serviceName, statuses[row.status] ?? row.status, row.note]),
    ...blocks.map(row => [date, row.start, row.end, row.resource ? 'ช่วงพักช่าง' : 'วันหยุดร้าน', '',
      row.resource, '', '', '', '', ''])
  ].sort((a, b) => a[1].localeCompare(b[1]) || a[5].localeCompare(b[5]) || a[3].localeCompare(b[3]));
  return [headers, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export function downloadDaySheet(date, appointments, blocks, statuses) {
  const csv = buildDaySheetCsv(date, appointments, blocks, statuses);
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `jong-cute-day-sheet-${date}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
