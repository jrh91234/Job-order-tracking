// ทดสอบการนับเปลี่ยนรุ่นเมื่อรุ่นใหม่เพิ่งสแกนได้ไม่กี่ชิ้น (computeChangeoverEvents ใน barcode.html)
process.env.TZ = 'Asia/Bangkok';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const html = fs.readFileSync('barcode.html', 'utf8');
function extract(name) {
  const start = html.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `missing ${name}`);
  let depth = 0;
  for (let i = html.indexOf(') {', start) + 2; i < html.length; i++) {
    if (html[i] === '{') depth++;
    else if (html[i] === '}' && --depth === 0) return html.slice(start, i + 1);
  }
  throw new Error(`unbalanced ${name}`);
}
const constLine = name => html.match(new RegExp(`const ${name} = [^;]+;`))[0].replace('const ', 'var ');

const at = hm => new Date(`2026-12-14T${hm}:00+07:00`).getTime();
const ctx = {};
vm.createContext(ctx);
vm.runInContext(
  ['CHANGEOVER_MAX_GAP_MINUTES', 'CHANGEOVER_CATCHUP_MAX_PCS', 'LINE_IDLE_MINUTES', 'BREAK_MINUTES_BY_HOUR'].map(constLine).join('\n') + '\n' +
  'var els = { filterStartDate: { value: "2026-12-14" }, filterEndDate: { value: "2026-12-14" }, filterShift: { value: "All" }, filterLine: { value: "All" }, filterModel: { value: "All" } };\n' +
  'var processedScans = [], changeoverMarks = [], modelCycleSecondsCache = {};\n' +
  ['breakOverlapMs', 'computeChangeoverEvents'].map(extract).join('\n'),
  ctx
);

const scan = (hm, model) => ({ status: 'OK', line: '4', model, ts: at(hm), prodDate: '2026-12-14', shift: 'Day', qty: 1 });
const oldRun = ['11:20', '11:22', '11:24', '11:26', '11:28'].map(t => scan(t, 'A')).concat(scan('11:28', 'A'));
ctx.processedScans = [...oldRun, scan('13:08', 'B'), scan('13:10', 'B')];
ctx.Date = class extends Date {}; // ให้ปรับ Date.now ในบริบทที่ทดสอบได้

// รุ่นใหม่เพิ่งได้ 2 ชิ้นและไลน์ยังเดินอยู่ ต้องนับเป็นเปลี่ยนรุ่น
ctx.Date.now = () => at('13:15');
let events = ctx.computeChangeoverEvents();
assert.equal(events.length, 1, 'ไลน์ที่เพิ่งเปลี่ยนรุ่นต้องนับ');
assert.equal(events[0].fromModel, 'A');
assert.equal(events[0].toModel, 'B');
assert.equal(Math.round(events[0].lostMin), 100 - 60, 'หักพักเที่ยง 60 นาที');

// ไลน์หยุดไปนานแล้ว ไม่มีการยืนยันเปลี่ยนรุ่น: ถือเป็นสแกนเก็บตก
ctx.Date.now = () => at('15:00');
assert.equal(ctx.computeChangeoverEvents().length, 0, 'สแกนเก็บตกไม่นับ');

// มีการกดยืนยันเปลี่ยนรุ่นบนเครื่องสแกน: นับเสมอแม้ได้ไม่กี่ชิ้น
ctx.changeoverMarks = [{ line: '4', toModel: 'B', fromModel: 'A', ts: at('12:50') }];
events = ctx.computeChangeoverEvents();
assert.equal(events.length, 1, 'มีการยืนยันเปลี่ยนรุ่น');
assert.equal(events[0].confirmTs, at('12:50'));

// สแกนเก็บตกคั่นกลางรุ่นเดิม ยังตัดทิ้งเหมือนเดิม
ctx.changeoverMarks = [];
ctx.Date.now = () => at('11:40');
ctx.processedScans = [...oldRun, scan('11:30', 'B'), scan('11:31', 'A'), scan('11:32', 'A'), scan('11:33', 'A'), scan('11:34', 'A'), scan('11:35', 'A'), scan('11:36', 'A')];
assert.equal(ctx.computeChangeoverEvents().length, 0, 'สแกนเก็บตกคั่นกลางไม่นับ');

console.log('changeover short-run tests passed');
