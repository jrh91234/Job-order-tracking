// ทดสอบหน้าเปรียบเทียบกะ A / B (crew.html): ตัวคำนวณ และฟังก์ชันที่คัดลอกจาก barcode.html ต้องตรงกัน
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const html = fs.readFileSync('crew.html', 'utf8');
const dashboard = fs.readFileSync('barcode.html', 'utf8');
function extract(name, src = html) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `missing ${name}`);
  let depth = 0;
  for (let i = src.indexOf(') {', start) + 2; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) return src.slice(start, i + 1);
  }
  throw new Error(`unbalanced ${name}`);
}
// ฟังก์ชันที่ crew.html คัดลอกจาก barcode.html ต้องตรงกันทุกตัวอักษร ถ้าแก้ที่หนึ่งต้องแก้อีกที่ด้วย
for (const name of ['getProductionDateAndShift', 'getScanQuantity', 'parseCapacitySheet', 'parseWithIndices', 'findCapacityInfo',
  'buildGoogleSheetCsvUrl', 'extractGidFromUrl', 'getDowntimeMultiplier', 'breakOverlapMs', 'computeChangeoverEvents']) {
  assert.equal(extract(name), extract(name, dashboard), `${name} ใน crew.html ไม่ตรงกับ barcode.html`);
}
for (const name of ['CHANGEOVER_MAX_GAP_MINUTES', 'CHANGEOVER_CATCHUP_MAX_PCS', 'LINE_IDLE_MINUTES', 'CAPACITY_GID', 'FIXED_BARCODE_SHEET_URL', 'FIXED_OEE_SHEET_URL']) {
  const val = src => (src.match(new RegExp(`const ${name} = ([^;]+);`)) || [])[1];
  assert.equal(val(html), val(dashboard), `${name} ใน crew.html ไม่ตรงกับ barcode.html`);
}
assert.equal(html.match(/const BREAK_MINUTES_BY_HOUR = [^;]+;/)[0], dashboard.match(/const BREAK_MINUTES_BY_HOUR = [^;]+;/)[0]);
// หน้า Dashboard ไม่ต้องคำนวณเปรียบเทียบกะเอง มีแค่ลิงก์ไปหน้าแยก
assert.ok(!dashboard.includes('function renderCrewComparison('), 'barcode.html ไม่ควรมีการ์ดเปรียบเทียบกะแล้ว');
assert.ok(dashboard.includes('href="crew.html"'), 'barcode.html ต้องมีเมนูไปหน้า crew.html');

const ctx = {};
vm.createContext(ctx);
vm.runInContext(['normalizeCrewName', 'findCrewColumn', 'computeCrewComparisonCore', 'crewMetrics'].map(n => extract(n)).join('\n'), ctx);

// ชื่อกะในชีต
assert.equal(ctx.normalizeCrewName('A'), 'A');
assert.equal(ctx.normalizeCrewName(' Shift b '), 'B');
assert.equal(ctx.normalizeCrewName('กะ A'), 'A');
assert.equal(ctx.normalizeCrewName('Day'), '', 'กะเช้า/ดึกไม่ใช่ชื่อทีม');
assert.equal(ctx.normalizeCrewName(''), '');
assert.equal(ctx.findCrewColumn(['Date/Time', 'Barcode', 'Shift']), 'Shift');
assert.equal(ctx.findCrewColumn(['Date/Time', 'Barcode']), null);

const caps = { X: 100, Y: 50 };
const capFor = (line, model) => caps[model];
const full = () => 1;
const scan = (prodDate, shift, line, hour, model, qty, crew) => ({ prodDate, shift, line, hour, model, qty, crew });

const scans = [
  // กะ A เช้า ไลน์ 4: 2 ชม. รุ่น X ได้ 90 + 70 = 160 จากเป้า 200 → 80%
  scan('2026-12-14', 'Day', '4', 8, 'X', 90, 'A'),
  scan('2026-12-14', 'Day', '4', 9, 'X', 70, 'A'),
  scan('2026-12-14', 'Day', '4', 9, 'X', 2, 'B'), // สแกนข้ามทีมปนมา ใช้ทีมที่สแกนมากกว่า
  // กะ B ดึก ไลน์ 4: 1 ชม. รุ่น Y ได้ 45 จากเป้า 50 → 90%
  scan('2026-12-14', 'Night', '4', 20, 'Y', 45, 'B'),
  // ไม่ได้ระบุทีม: ไม่นับ
  scan('2026-12-14', 'Day', '5', 8, 'X', 30, '')
];
const downtime = [
  { prodDate: '2026-12-14', shift: 'Day', line: '4', lostMin: 20, changeover: false },
  { prodDate: '2026-12-14', shift: 'Day', line: '4', lostMin: 40, changeover: true },
  { prodDate: '2026-12-14', shift: 'Night', line: '4', lostMin: 10, changeover: false },
  { prodDate: '2026-12-14', shift: 'Day', line: '5', lostMin: 99, changeover: false } // รอบงานที่ไม่รู้ทีม
];
const r = ctx.computeCrewComparisonCore(scans, downtime, capFor, full);
assert.deepEqual([...r.crews], ['A', 'B']);
assert.equal(r.unassignedQty, 30);

const a = ctx.crewMetrics(r.total.A);
assert.equal(a.qty, 162, 'รอบงานนับยอดทั้งรอบให้ทีมหลัก');
assert.equal(a.sessions, 1);
assert.equal(Math.round(a.eff), 81);
assert.equal(a.perHour, 81);
assert.equal(a.downtimePerSession, 20);
assert.equal(a.changeoverAvg, 40);

const b = ctx.crewMetrics(r.total.B);
assert.equal(b.qty, 45);
assert.equal(Math.round(b.eff), 90, 'เทียบกับ Capacity ของรุ่นที่ผลิตจริง ไม่ใช่ยอดดิบ');
assert.equal(b.downtimePerSession, 10);
assert.equal(b.changeoverAvg, null);

// แยกตามกะเช้า/ดึก และไลน์
assert.ok(r.byShift.Day.A && !r.byShift.Day.B);
assert.ok(r.byShift.Night.B);
assert.equal(r.byLine['4'].A.qty, 162);
assert.equal(r.byLine['4'].B.qty, 45);
assert.deepEqual([...r.byDate['2026-12-14'].A.shifts], ['Day']);

// ตัวคูณเวลาพักลดเป้าหมาย
const half = ctx.computeCrewComparisonCore([scan('2026-12-14', 'Day', '4', 12, 'X', 50, 'A')], [], capFor, h => (h === 12 ? 0.5 : 1));
assert.equal(Math.round(ctx.crewMetrics(half.total.A).eff), 100);

assert.equal(ctx.crewMetrics(undefined), null);
console.log('crew comparison tests passed');
