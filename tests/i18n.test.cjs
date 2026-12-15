// ตรวจพจนานุกรม i18n-dict.js: รูปแบบถูกต้อง และมีคำแปลครบทุกข้อความไทยในหน้าเว็บ
const assert = require('node:assert/strict');
const fs = require('fs');
const vm = require('vm');
const root = __dirname + '/..';
const ctx = { window: {} };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(root + '/i18n-dict.js', 'utf8'), ctx);
const dict = ctx.window.I18N_DICT;
const norm = s => s.replace(/\s+/g, ' ').trim();
const keys = new Set();
for (const [th, v] of Object.entries(dict)) {
  assert.ok(Array.isArray(v) && v.length === 2, `"${th}" ต้องมี [English, 中文]`);
  assert.equal(typeof v[0], 'string'); assert.equal(typeof v[1], 'string');
  // ชื่อคอลัมน์ในชีตที่เป็นภาษาไทย (เช่น "กะ") คงไว้ในคำแปลได้
  const allowThai = th.includes('(Shift / กะ)');
  const thai = /[\u0E01-\u0E5B]/;
  assert.ok(allowThai || (!thai.test(v[0]) && !thai.test(v[1])), `"${th}" คำแปลยังมีอักษรไทย`);
  keys.add(norm(th));
}
// ข้อความที่ตั้งใจไม่แปล (regex / โค้ด)
const ignore = new Set(['ก-๙', 'น', 'คุณภาพ/.test(text)']);
const missing = [];
for (const f of ['index.html', 'barcode.html', 'dashboard.html', 'crew.html']) {
  let s = fs.readFileSync(root + '/' + f, 'utf8');
  s = s.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '').replace(/([;,{}\)])\s*\/\/[^\n]*/g, '$1')
    .replace(/console\.(log|warn|error)\([^\n]*/g, '');
  for (const m of s.matchAll(/[ก-๙][ก-๙0-9A-Za-z \.\-/%()]*[ก-๙)]|[ก-๙]/g)) {
    let r = m[0].trim();
    if ((r.match(/\)/g) || []).length > (r.match(/\(/g) || []).length) r = r.replace(/\)+$/, '').trim();
    if (!r || ignore.has(r) || keys.has(norm(r))) continue;
    missing.push(`${f}: ${r}`);
  }
}
assert.deepEqual([...new Set(missing)], [], 'ข้อความไทยที่ยังไม่มีคำแปลใน i18n-dict.js');
console.log(`i18n tests passed (${keys.size} phrases)`);
