const assert = require('node:assert/strict');
const fs = require('fs');
const vm = require('vm');
const html = fs.readFileSync(__dirname + '/../barcode.html', 'utf8');
function extract(name) {
  const i = html.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('missing ' + name);
  let d = 0, j = html.indexOf('{', i);
  for (let k = j; k < html.length; k++) {
    if (html[k] === '{') d++;
    else if (html[k] === '}' && --d === 0) return html.slice(i, k + 1);
  }
}
const ctx = {};
vm.createContext(ctx);
vm.runInContext(`
  function escapeHtml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;'); }
  var forecastOffPlanOpen = new Set();
  ${extract('forecastOffPlanItems')}
  ${extract('forecastOffPlanListHtml')}
`, ctx);
const t = (h, m) => new Date(2026, 11, 4, h, m).getTime();
const scans = [
  { jobOrder: 'J1', model: 'A', ts: t(8, 10) },
  { jobOrder: 'X9', model: 'B', ts: t(9, 5) },
  { jobOrder: 'X9 ', model: 'B', ts: t(9, 40), qty: 2 },
  { jobOrder: 'X7', model: 'C', ts: t(8, 30) },
  { jobOrder: '', model: 'D', ts: t(10, 0) }
];
const items = ctx.forecastOffPlanItems(scans, ['J1', 'J2']);
assert.equal(items.map(i => i.job).join(','), 'X7,X9,', 'เรียงตามเวลาเริ่ม ไม่รวม Job ในแผน');
assert.equal(items[1].qty, 3);
assert.equal(items[1].firstTs, t(9, 5));
assert.equal(items[1].lastTs, t(9, 40));
assert.equal(items.reduce((a, i) => a + i.qty, 0), 5);
assert.equal(ctx.forecastOffPlanItems([], ['J1']).length, 0);

let out = ctx.forecastOffPlanListHtml('p1', items, false);
assert.match(out, /class="hidden/, 'ซ่อนไว้ก่อน');
assert.match(out, /09:05–09:40/);
assert.match(out, /\(ไม่มี Job\)/);
assert.doesNotMatch(out, /ไลน์<\/th>/);
ctx.forecastOffPlanOpen.add('total');
out = ctx.forecastOffPlanListHtml('total', items.map(i => ({ ...i, line: '4' })), true);
assert.doesNotMatch(out, /class="hidden/, 'จำสถานะเปิดไว้หลังรีเฟรช');
assert.match(out, /L4/);
console.log('forecast-offplan tests passed');
