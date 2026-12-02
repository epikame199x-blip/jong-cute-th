export function createInventory(db, salon, now, requireValue) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS stock_items (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, unit TEXT NOT NULL, threshold INTEGER NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 0, product TEXT NOT NULL, recipe TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS stock_movements (
      id INTEGER PRIMARY KEY, item INTEGER NOT NULL, delta INTEGER NOT NULL, kind TEXT NOT NULL,
      note TEXT NOT NULL, booking TEXT, created TEXT NOT NULL, request_id TEXT UNIQUE
    );
  `);
  const list = () => db.prepare('SELECT * FROM stock_items ORDER BY name').all()
    .map(row => ({ ...row, recipe: JSON.parse(row.recipe) }));
  const recent = () => db.prepare('SELECT m.*,s.name,s.unit FROM stock_movements m JOIN stock_items s ON s.id=m.item ORDER BY m.id DESC LIMIT 40').all();
  const validQuantity = value => Number.isSafeInteger(value) && value >= 0 && value <= 1e9;
  const label = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max;

  function save(body) {
    const { id, name, unit, threshold, recipe, product } = body;
    requireValue(label(name,80) && label(unit,30) && validQuantity(threshold), 'ตรวจสอบชื่อ หน่วย และจุดเตือนสต็อก');
    requireValue(typeof product === 'string' && (!product || salon.items.some(row => row.id === product)), 'สินค้าในบิลไม่ถูกต้อง');
    requireValue(recipe && typeof recipe === 'object' && !Array.isArray(recipe) &&
      Object.entries(recipe).every(([key,value]) => salon.services.some(row => row.id === key) && validQuantity(value)), 'ปริมาณวัสดุต่อบริการไม่ถูกต้อง');
    const items = list();
    const existing = items.find(row => row.id === id);
    requireValue(id == null || existing, 'ไม่พบรายการสต็อก',404);
    requireValue(!items.some(row => row.id !== id && (row.name === name.trim() || product && row.product === product)), 'ชื่อหรือสินค้าในบิลถูกผูกไว้แล้ว',409);
    if (existing) {
      requireValue(existing.unit === unit.trim(), 'หน่วยของรายการที่สร้างแล้วต้องใช้หน่วยเดิม');
      db.prepare('UPDATE stock_items SET name=?,threshold=?,product=?,recipe=? WHERE id=?').run(name.trim(),threshold,product,JSON.stringify(recipe),id);
    } else {
      db.prepare('INSERT INTO stock_items(name,unit,threshold,product,recipe) VALUES(?,?,?,?,?)').run(name.trim(),unit.trim(),threshold,product,JSON.stringify(recipe));
    }
  }

  function apply(item, delta, kind, note, booking = null, requestId = null) {
    requireValue(item.quantity + delta >= 0, `สต็อก ${item.name} ไม่พอ กรุณาตรวจยอดก่อนปิดบิลหรือตัดสต็อก`,409);
    requireValue(validQuantity(item.quantity + delta), 'ยอดคงเหลือเกินขอบเขต');
    db.prepare('UPDATE stock_items SET quantity=quantity+? WHERE id=?').run(delta,item.id);
    db.prepare('INSERT INTO stock_movements(item,delta,kind,note,booking,created,request_id) VALUES(?,?,?,?,?,?,?)')
      .run(item.id,delta,kind,note,booking,now().toISOString(),requestId);
  }

  function move({ id, kind, quantity, note, requestId }) {
    requireValue(['receive','use'].includes(kind) && validQuantity(quantity) && quantity > 0 &&
      label(note,240) && typeof requestId === 'string' && /^[0-9a-f-]{36}$/.test(requestId), 'ตรวจสอบจำนวนและเหตุผล');
    if (db.prepare('SELECT id FROM stock_movements WHERE request_id=?').get(requestId)) return;
    const item = list().find(row => row.id === id);
    requireValue(item, 'ไม่พบรายการสต็อก',404);
    apply(item,kind === 'receive' ? quantity : -quantity,kind,note.trim(),null,requestId);
  }

  function consume(row, retail) {
    const services = row.service.split(',');
    for (const item of list()) {
      const used = services.reduce((sum,id) => sum + (item.recipe[id] ?? 0),0);
      const sold = item.product ? (retail.find(product => product.id === item.product)?.quantity ?? 0) * 1000 : 0;
      if (used + sold) apply(item,-(used + sold),'bill',row.serviceName,row.code);
    }
  }

  return { list, recent, save, move, consume };
}
