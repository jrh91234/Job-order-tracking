// ทดสอบ "ดึงแผนจาก On-Hand": แปลงชื่อรุ่น (index.html) และการเขียนแท็บ Plan (scr/เพิ่มงานจาก OnHand.js)
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const root = __dirname + '/..';

// ---------- หน้าเว็บ ----------
const html = fs.readFileSync(root + '/index.html', 'utf8');
function extract(name) {
  const start = html.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `missing ${name}`);
  const oneLine = html.slice(start, html.indexOf('\n', start));
  return /\}\s*$/.test(oneLine) ? oneLine : html.slice(start, html.indexOf('\n        }\n', start) + 10);
}
const web = {};
vm.createContext(web);
vm.runInContext([
  html.match(/const JR_ONLY_MODEL = .*;/)[0], html.match(/const PLAN_IMPORT_RECENT_DAYS = .*;/)[0],
  html.match(/const PLAN_MODEL_ALIAS = \{[\s\S]*?\};/)[0],
  ...['modelKeyOf', 'capKey', 'planModelName', 'planBoxOwner', 'planHideReasons', 'isDraftOrder'].map(extract)
].join('\n'), web);

const caps = { S9HCL16: 'S9HCL16', 'SDVS3100EZ18G/S': 'SDVS3100EZ18G/S', EZ9EPL104: 'EZ9EPL104' };
assert.equal(web.planModelName({ code: 'x', spec: 'S9HCL16-S' }, caps), 'S9HCL16');
assert.equal(web.planModelName({ code: 'x', spec: 'SDVS3100EZ18G/S-S-J' }, caps), 'SDVS3100EZ18G/S', 'ตัดเฉพาะท้ายสเปก ไม่ตัด /S');
assert.equal(web.planModelName({ code: 'x', spec: 'ez9epl104-S' }, caps), 'EZ9EPL104', 'ใช้ตัวสะกดตาม Cap');
assert.equal(web.planModelName({ code: '6001ZZ00245', spec: 'SDEL14X4RCCB40-T-S' }, caps), 'SDEL14X4RCCB40');
assert.equal(web.planModelName({ code: 'x', spec: '' }, null), '');

const owner = (spec, box) => web.planBoxOwner({ spec, box });
assert.equal(owner('EZ9EPL114-S', 'jr'), 'jr', 'ดูจาก Part ไม่ใช่ท้ายสเปก');
assert.equal(owner('R9HSB215F-S', 'cust'), 'cust');
assert.equal(owner('QWKDE3100EZ12-S', 'cust'), 'jr', 'QWKDE เป็นของ JR ทั้งหมด');
assert.equal(owner('QO3-CON1PH-S', ''), '', 'อะไหล่ไม่มี Box');

const now = Date.UTC(2026, 11, 24);
const base = { mo: 'MO-20261223-005451', qty: 450, reported: 150, doc: 'Approved' };
const why = (o, model = 'S9HCL16') => [...web.planHideReasons({ ...base, ...o }, model, caps, now)];
assert.deepEqual(why({}), []);
assert.equal(web.isDraftOrder({ doc: 'Draft' }), true);
assert.equal(web.isDraftOrder(base), false);
assert.match(html, /\.filter\(o => !isDraftOrder\(o\)\)/, 'Draft ต้องไม่เข้ารายการ');
assert.deepEqual(why({ mo: 'MO-20261101-000001' }), ['เก่ากว่า 30 วัน']);
assert.deepEqual(why({ reported: 450 }), ['รายงานผลิตครบแล้ว']);
assert.deepEqual(why({ qty: 0 }, 'S1B29292-JR'), ['ไม่มีจำนวน', 'ไม่มีใน Cap']);

// ---------- Apps Script ----------
const HEAD = ['ประทับเวลา', 'โปรดยืนยันตัวตนของท่าน', 'Date วันที่', 'Job order No. หมายเลขกำกับงาน', 'Issue date', 'Plan finish date', 'Order model', 'Plan จำนวน'];
const FORMULA_COLS = [3, 5, 9, 11, 12, 13];
function fakeSheet(jobs, spareRows) {
  const blank = f => Array.from({ length: 17 }, (_, i) => (f && FORMULA_COLS.includes(i + 1) ? '=f' : ''));
  const rows = [HEAD.concat(Array(8).fill(''), 'Status')];
  jobs.forEach(j => { const r = blank(true); if (j) [r[3], r[6], r[7]] = j; rows.push(r); });
  for (let i = 0; i < spareRows; i++) rows.push(blank(true));
  const range = (r, c, h = 1, w = 1) => ({
    getValues: () => rows.slice(r - 1, r - 1 + h).map(x => x.slice(c - 1, c - 1 + w)),
    setValues: v => v.forEach((line, i) => line.forEach((x, k) => {
      assert.ok(![...FORMULA_COLS].includes(c + k), 'ห้ามเขียนทับช่องสูตร');
      rows[r - 1 + i][c - 1 + k] = x;
    })),
    getFormulas: () => rows.slice(r - 1, r - 1 + h).map(x => x.slice(c - 1, c - 1 + w).map(v => (String(v)[0] === '=' ? v : ''))),
    getFormula: () => (String(rows[r - 1][c - 1])[0] === '=' ? rows[r - 1][c - 1] : ''),
    copyTo: t => t.put(rows[r - 1][c - 1]),
    put: v => { rows[r - 1][c - 1] = v; }
  });
  return {
    rows, getRange: range, getLastRow: () => rows.length, getMaxRows: () => rows.length,
    getLastColumn: () => rows[0].reduce((n, v, i) => (v ? i + 1 : n), 0), getMaxColumns: () => rows[0].length,
    insertColumnsAfter: (_, n) => rows.forEach(r => { for (let i = 0; i < n; i++) r.push(''); }),
    insertRowsAfter: (_, n) => { for (let i = 0; i < n; i++) rows.push(blank(false)); }
  };
}
function script(sheet, locked = true) {
  const ctx = {
    LockService: { getScriptLock: () => ({ tryLock: () => locked, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: 1 }, createTextOutput: t => ({ setMimeType: () => JSON.parse(t) }) },
    SpreadsheetApp: { flush() {}, getActiveSpreadsheet: () => ({ getSheetByName: n => (n === 'Plan' ? sheet : null) }) }
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(root + '/scr/เพิ่มงานจาก OnHand.js', 'utf8'), ctx);
  const event = body => ({ postData: { contents: JSON.stringify(body) } });
  return { ctx, event, add: planOrders => ctx.addPlanOrders_(event({ jobNo: '__PLAN_IMPORT__', planOrders })) };
}
const order = (n, model = 'S9HCL16', qty = 10) => ({ jobNo: `MO-20261224-00${n}`, model, qty });

{ // ลงแถวว่างถัดจาก Job สุดท้าย ไม่ใช่ท้ายชีต และไม่แทรกในช่องว่างกลางตาราง
  const sheet = fakeSheet([['M0-20261224-001111', 'A', 5], null, ['MO-20261224-002222', 'B', 5]], 5);
  const { add } = script(sheet);
  const res = add([order(3333), order(1111), order(3333), order(4444, '=IMPORTXML("x")'), order(5555, 'QO3-100EZ18G/SN', 456), order(6666, 'A', 1.5)]);
  assert.equal(res.result, 'success'); assert.equal(res.planImport, true);
  assert.deepEqual(res.added, ['MO-20261224-003333', 'MO-20261224-005555']);
  assert.deepEqual(res.duplicates, ['MO-20261224-001111', 'MO-20261224-003333'], 'M0- กับ MO- เป็นเลขเดียวกัน');
  assert.deepEqual(res.invalid, ['MO-20261224-004444', 'MO-20261224-006666']);
  assert.deepEqual(sheet.rows[4].slice(3, 8), ['MO-20261224-003333', '=f', '', 'S9HCL16', 10]);
  assert.deepEqual(sheet.rows[5].slice(3, 8), ['MO-20261224-005555', '=f', '', 'QO3-100EZ18G/SN', 456]);
  for (const i of [4, 5]) assert.ok(Math.abs(Date.now() - new Date(sheet.rows[i][0]).getTime()) < 60000, 'ต้องประทับเวลาที่ลง Plan');
  assert.equal(sheet.rows[3][0], '', 'แถวเดิมต้องไม่ถูกแก้'); assert.equal(sheet.rows[6][0], '');
  assert.equal(sheet.rows[2][3], ''); assert.equal(sheet.rows[6][3], '');
}
{ // แถวสูตรหมด: เพิ่มแถวและคัดลอกสูตร
  const sheet = fakeSheet([['MO-20261224-002222', 'B', 5]], 1);
  script(sheet).add([order(3333), order(4444)]);
  assert.equal(sheet.rows.length, 4);
  FORMULA_COLS.forEach(c => assert.equal(sheet.rows[3][c - 1], '=f'));
  assert.equal(sheet.rows[3][3], 'MO-20261224-004444');
}
{ // ไม่เขียนเมื่อตรวจสถานะ / หัวตารางเปลี่ยน / ระบบไม่ว่าง
  const sheet = fakeSheet([], 2), before = JSON.stringify(sheet.rows);
  assert.equal(script(sheet).add([]).result, 'ready');
  assert.equal(script(sheet, false).add([order(3333)]).result, 'busy');
  assert.equal(JSON.stringify(sheet.rows), before);
  sheet.rows[0][6] = 'Line';
  assert.equal(script(sheet).add([order(3333)]).result, 'invalid');
}
{ // ค่า Box / Cover ที่คนแก้: สร้างคอลัมน์ต่อท้ายครั้งแรก ครั้งต่อไปใช้คอลัมน์เดิม และไม่แตะแถวเดิม
  const sheet = fakeSheet([['MO-20261224-002222', 'B', 5]], 6);
  const { add } = script(sheet);
  add([order(3333)]);
  assert.equal(sheet.rows[0].length, 17, 'ไม่มีการแก้ ไม่ต้องสร้างคอลัมน์');
  add([{ ...order(4444), box: 'jr' }, { ...order(5555), box: '=x' }]);
  add([{ ...order(6666), box: 'cust', cover: 'jr' }]);
  assert.deepEqual(sheet.rows[0].slice(16), ['Status', 'Box', 'Cover']);
  assert.deepEqual(sheet.rows.slice(1, 6).map(r => [r[17], r[18]]), [['', ''], ['', ''], ['JR', ''], ['', ''], ['ลูกค้า', 'JR']]);
  assert.equal(add([]).boxEdit, true);
}
{ // ไม่แย่งคำขออื่นของหน้าลงยอด
  const { ctx, event } = script(fakeSheet([], 1));
  assert.equal(ctx.isPlanOrdersRequest_(event({ action: 'close_job', jobNo: 'MO-1', isClosed: 'true' })), false);
  assert.equal(ctx.isPlanOrdersRequest_(event({ recorder: 'A', jobNo: 'MO-1' })), false);
  assert.equal(ctx.isPlanOrdersRequest_({}), false);
  assert.match(fs.readFileSync(root + '/scr/ลงยอดผ่านแอป.js', 'utf8'), /function doPost\(e\) \{\s*if \(isPlanOrdersRequest_\(e\)\) return addPlanOrders_\(e\);/);
}
console.log('plan-import tests passed');
