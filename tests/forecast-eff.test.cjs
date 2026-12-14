// ทดสอบเป้าหมายทั้งกะที่ใช้คิด %Eff ที่คาดว่าจะได้ (forecastShiftTargetCore ใน barcode.html)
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
const ctx = {};
vm.createContext(ctx);
vm.runInContext(
  html.match(/const BREAK_MINUTES_BY_HOUR = [^;]+;/)[0].replace('const ', 'var ') + '\n' +
  ['getDowntimeMultiplier', 'forecastShiftTargetCore', 'forecastEffClass', 'isTargetBreakMinute', 'simulateForecastCore'].map(extract).join('\n'),
  ctx
);

const at = hm => new Date(`2026-12-04T${hm}:00+07:00`).getTime();
const win = { startMs: at('08:00'), endMs: at('12:00') }; // 4 ชั่วโมง ไม่มีพัก
const caps = { A: 100, B: 50 };
const capFor = m => caps[m];
const full = () => 1;

// ชั่วโมงละรุ่นเดียว: 100 + 100 + ผสม A/B ครึ่งต่อครึ่ง (75) + ชั่วโมงว่างใช้รุ่นล่าสุด (ผสม 75)
const byHourModel = {
  [at('08:00')]: { A: { qty: 90, actual: 0 } },
  [at('09:00')]: { A: { qty: 95, actual: 0 } },
  [at('10:00')]: { A: { qty: 40, actual: 0 }, B: { qty: 40, actual: 0 } },
};
assert.equal(ctx.forecastShiftTargetCore(win, byHourModel, 'A', capFor, full), 100 + 100 + 75 + 75);

// ชั่วโมงแรกไม่มีชิ้นงาน (เปลี่ยนรุ่นทั้งชั่วโมง) ใช้รุ่นแรกในแผน
assert.equal(ctx.forecastShiftTargetCore({ startMs: at('08:00'), endMs: at('10:00') },
  { [at('09:00')]: { B: { qty: 10 } } }, 'B', capFor, full), 50 + 50);

// หักพักตามตัวคูณเดียวกับการ์ด Eff% (12:00-13:00 พักเต็มชั่วโมง = 0)
const lunch = { startMs: at('11:00'), endMs: at('14:00') };
const allA = { [at('11:00')]: { A: { qty: 1 } }, [at('12:00')]: {}, [at('13:00')]: { A: { qty: 1 } } };
const expected = 100 * ctx.getDowntimeMultiplier(11) + 100 * ctx.getDowntimeMultiplier(12) + 100 * ctx.getDowntimeMultiplier(13);
assert.equal(ctx.forecastShiftTargetCore(lunch, allA, 'A', capFor, ctx.getDowntimeMultiplier), expected);
assert.equal(ctx.getDowntimeMultiplier(12), 0);

// ไม่มีรุ่นเลย = เป้า 0 (ไม่แสดง Eff คาด)
assert.equal(ctx.forecastShiftTargetCore(win, {}, null, capFor, full), 0);

assert.equal(ctx.forecastEffClass(70), 'text-rose-600');
assert.equal(ctx.forecastEffClass(90), 'text-amber-500');
assert.equal(ctx.forecastEffClass(118), 'text-emerald-600');

console.log('forecast-eff tests passed');

// วางแผนตาม Capacity × 85% เต็มกะ ต้องได้ %Eff = 85% พอดี (นับนาทีพักแบบเดียวกับเป้าหมาย)
for (const [from, to, label] of [['08:00', '17:00', 'กะเช้า'], ['08:00', '20:00', 'กะเช้า OT']]) {
  const w = { startMs: at(from), endMs: at(to) };
  const planned = ctx.simulateForecastCore({
    startMs: w.startMs, endMs: w.endMs, isBreakMinute: ctx.isTargetBreakMinute,
    jobs: [{ key: 'J1', model: 'A', qty: 1e9 }], rateFor: () => (caps.A * 0.85) / 60,
    changeoverMin: 0, prevModel: null, live: null, startupMin: 0, endLossMin: 0
  }).total;
  const target = ctx.forecastShiftTargetCore(w, {}, 'A', capFor, h => ctx.getDowntimeMultiplier(h));
  assert.ok(Math.abs(planned / target - 0.85) < 1e-9, `${label}: แผน ${planned} / เป้า ${target}`);
}
