// ทดสอบป้ายบอกว่า Order ใช้ Box / Cover ของใคร (Job Monitor: index.html)
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const html = fs.readFileSync(__dirname + '/../index.html', 'utf8');
function extract(name) {
  const start = html.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `missing ${name}`);
  const end = html.indexOf('\n        }\n', start);
  const oneLine = html.slice(start, html.indexOf('\n', start));
  return /\}\s*$/.test(oneLine) ? oneLine : html.slice(start, end + 10);
}
const ctx = { boxSourceData: null, boxVariantsByModel: {} };
vm.createContext(ctx);
vm.runInContext(html.match(/const JR_ONLY_MODEL = .*;/)[0], ctx);
vm.runInContext(['escapeDateCodeHtml', 'modelKeyOf', 'getBoxSource', 'readBoxMark', 'boxInfoOf', 'computeBoxVariants', 'modelWithBoxSuffix', 'jobModelLabel', 'boxSourceHtml', 'matchesBoxFilter'].map(extract).join('\n'), ctx);

const source = {
  parts: {
    C1: { kind: 'box', source: 'cust', name: 'Box "600"' }, C2: { kind: 'cover', source: 'cust', name: 'COVER' },
    J1: { kind: 'box', source: 'jr', name: 'PRE ASSY BOX' }, J2: { kind: 'cover', source: 'jr', name: 'COVER' }
  },
  orders: {
    'MO-1': { parts: ['C1', 'C2'] }, 'MO-2': { parts: ['J1', 'J2'] },
    'MO-3': { parts: ['J1', 'C2'] }, 'MO-4': { parts: ['J1', 'C1'] }
  }
};
const pick = i => i && [i.box, i.cover];
assert.deepEqual(pick(ctx.getBoxSource(source, ' mo-1 ')), ['cust', 'cust']);
assert.deepEqual(pick(ctx.getBoxSource(source, 'M0-2')), ['jr', 'jr'], 'พิมพ์เลขศูนย์แทน O');
assert.deepEqual(pick(ctx.getBoxSource(source, 'MO-3')), ['jr', 'cust']);
assert.deepEqual(pick(ctx.getBoxSource(source, 'MO-4')), ['mix', '']);
assert.equal(ctx.getBoxSource(source, 'MO-9'), null);
assert.equal(ctx.getBoxSource(null, 'MO-1'), null);
assert.deepEqual(pick(ctx.getBoxSource(source, 'MO-3', 'qwkde3100EZ12')), ['jr', 'jr'], 'ตระกูล QWKDE เป็นของ JR ทั้งหมด');
assert.deepEqual(pick(ctx.getBoxSource(source, 'MO-3', 'QO3-100EZ12G/SN')), ['jr', 'cust']);

const jobs = [
  { jobNo: 'MO-1', model: 'SDVS' }, { jobNo: 'MO-2', model: 'sdvs ' },
  { jobNo: 'MO-3', model: 'R9' }, { jobNo: 'MO-9', model: 'SDVS' }, { jobNo: 'MO-8', model: 'X' }
];
ctx.boxSourceData = source;
ctx.boxVariantsByModel = ctx.computeBoxVariants(source, jobs);
const [cust, jr, single, unknown, none] = jobs.map(j => ctx.boxSourceHtml(j));
assert.match(cust, /ของลูกค้า/); assert.match(cust, /ตรวจสอบก่อนผลิต/); assert.match(cust, /&quot;600&quot;/);
assert.match(jr, /JR ทำเอง/); assert.match(jr, /ตรวจสอบก่อนผลิต/);
assert.doesNotMatch(single, /ตรวจสอบก่อนผลิต/, 'รุ่นที่มีแบบเดียวไม่ต้องเตือน');
assert.match(unknown, /ยังไม่พบข้อมูลของ Order นี้/);
assert.equal(none, '');
assert.doesNotMatch(ctx.boxSourceHtml({ ...jobs[0], isClosed: true }), /ตรวจสอบก่อนผลิต/, 'จ๊อบที่ปิดแล้วไม่ต้องเตือน');
assert.deepEqual([
  { jobNo: 'MO-1', model: 'S9HCL16' }, { jobNo: 'MO-2', model: 'S9HCL16' }, { jobNo: 'MO-1', model: 'QO3-250EZ42G/SN-S' },
  { jobNo: 'MO-2', model: 'SDVS3100EZ18G/S' }, { jobNo: 'MO-4', model: 'X' }, { jobNo: 'MO-9', model: 'X' }, { jobNo: 'MO-1', model: 'QWKDE3100EZ12' }
].map(j => ctx.jobModelLabel(j)), ['S9HCL16-S', 'S9HCL16-S-J', 'QO3-250EZ42G/SN-S', 'SDVS3100EZ18G/S-S-J', 'X', 'X', 'QWKDE3100EZ12-S-J']);
// ค่าที่คนแก้ในแท็บ Plan ชนะค่าอัตโนมัติ (รวมกติกา QWKDE)
assert.deepEqual(['JR', ' jr ', 'ลูกค้า', 'ของลูกค้า', '', undefined, 'x'].map(ctx.readBoxMark), ['jr', 'jr', 'cust', 'cust', '', '', '']);
const fixed = o => { const i = ctx.boxInfoOf(source, o); return [i.box, i.cover, !!i.fixed]; };
assert.deepEqual(fixed({ jobNo: 'MO-1', model: 'S9' }), ['cust', 'cust', false]);
assert.deepEqual(fixed({ jobNo: 'MO-1', model: 'S9', boxFix: 'jr' }), ['jr', 'cust', true]);
assert.deepEqual(fixed({ jobNo: 'MO-2', model: 'QWKDE1', coverFix: 'cust' }), ['jr', 'cust', true]);
assert.deepEqual(fixed({ jobNo: 'MO-9', model: 'S9', boxFix: 'cust' }), ['cust', '', true], 'ไม่มีข้อมูล Part ก็แก้ได้');
assert.equal(ctx.jobModelLabel({ jobNo: 'MO-1', model: 'S9', boxFix: 'jr' }), 'S9-S-J');
assert.match(ctx.boxSourceHtml({ jobNo: 'MO-1', model: 'Z', boxFix: 'jr' }), /แก้เอง/);
const pass = f => ['jr', 'cust', 'mix', ''].filter(b => ctx.matchesBoxFilter(b, f));
assert.deepEqual([pass('all').length, pass('jr'), pass('cust'), pass('none')], [4, ['jr', 'mix'], ['cust', 'mix'], ['']]);
console.log('box-source tests passed');
