// ชั่วคราว: ตรวจ / อัปเดตโปรเจกต์ Apps Script "KPI" ห้ามพิมพ์เนื้อโค้ดหรือ token ลง log (repo อาจเป็น public)
import fs from 'node:fs';
const MODE = process.env.MODE;
const SCRIPT = '1Ws5rk2AbuY9N1F3JXgD3LzMY2yawrSISHm1Pk8231C8dprn6rqKujRuF';
const DEPLOY = 'AKfycbyrPeUTHuQu3urqlhbcZnpuNH0b6unvO2nTpVD7vKrGoVSGFMwDYWGnYszZ8dahks7YSg';
const HOOK = '  if (isPlanOrdersRequest_(e)) return addPlanOrders_(e); // อยู่ในไฟล์ "เพิ่มงานจาก OnHand"\n';
const NEW = 'เพิ่มงานจาก OnHand';
const rc = JSON.parse(process.env.CLASPRC_JSON), t = rc.tokens?.default || {};
const body = new URLSearchParams({ grant_type: 'refresh_token', refresh_token: t.refresh_token || rc.token?.refresh_token,
  client_id: t.client_id || rc.oauth2ClientSettings?.clientId, client_secret: t.client_secret || rc.oauth2ClientSettings?.clientSecret });
const tok = await (await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body })).json();
if (!tok.access_token) throw new Error('token: ' + tok.error);
console.log('::add-mask::' + tok.access_token);
const api = async (method, path, data) => {
  const r = await fetch(`https://script.googleapis.com/v1/projects/${SCRIPT}${path}`, { method, headers: { authorization: 'Bearer ' + tok.access_token, 'content-type': 'application/json' }, body: data && JSON.stringify(data) });
  const j = await r.json();
  if (!r.ok) throw new Error(`${method} ${path.split('?')[0]} ${r.status} ${j.error?.status} ${j.error?.message}`);
  return j;
};
const slim = c => c.files.map(f => ({ name: f.name, type: f.type, source: f.source }));
const head = slim(await api('GET', '/content'));
const dep = await api('GET', '/deployments/' + DEPLOY), ver = dep.deploymentConfig.versionNumber;
console.log('live version', ver, '| description:', dep.deploymentConfig.description, '| updated', dep.updateTime);
const live = slim(await api('GET', '/content?versionNumber=' + ver));
const names = new Set([...head, ...live].map(f => f.name)); let drift = 0;
for (const n of names) {
  const a = head.find(f => f.name === n)?.source, b = live.find(f => f.name === n)?.source;
  const la = (a || '').split('\n'), lb = (b || '').split('\n');
  if (a !== b) drift++;
  console.log(`${n}: head ${a === undefined ? '-' : la.length} live ${b === undefined ? '-' : lb.length} lines ${a === b ? 'same' : `DIFF +${la.filter(x => !lb.includes(x)).length} -${lb.filter(x => !la.includes(x)).length}`} | fns ${[...(a || '').matchAll(/^function\s+([^\s(]+)/gm)].map(m => m[1]).join(',')}`);
}
const js = head.filter(f => f.type === 'SERVER_JS'), re = /function doPost\s*\(\s*e\s*\)\s*\{[^\n]*\n/g;
const hits = js.flatMap(f => (f.source.match(re) || []).map(() => f.name)), clash = js.filter(f => /PLAN_IMPORT_|isPlanOrdersRequest_|addPlanOrders_|planJobKey_/.test(f.source)).map(f => f.name);
console.log('doPost in', hits, '| all doPost', js.reduce((n, f) => n + (f.source.match(/function\s+doPost\b/g) || []).length, 0), '| already has import code', clash, '| drift', drift);
console.log('live doPost handles close_job:', live.some(f => /close_job/.test(f.source)), '| undo:', live.some(f => /'undo'/.test(f.source)));
if (MODE !== 'deploy') process.exit(0);

const old = head.find(f => f.name === NEW), hooked = js.find(f => f.name === hits[0])?.source.includes(HOOK);
if (drift || hits.length !== 1 || !old || !hooked) throw new Error('unsafe state, nothing changed');
const source = fs.readFileSync('scr/เพิ่มงานจาก OnHand.js', 'utf8');
if (source === old.source) throw new Error('nothing to change');
const files = head.map(f => (f === old ? { ...f, source } : f));
const setVersion = (versionNumber, description) => api('PUT', '/deployments/' + DEPLOY, { deploymentConfig: { scriptId: SCRIPT, versionNumber, manifestFileName: dep.deploymentConfig.manifestFileName || 'appsscript', description } });
await api('PUT', '/content', { files });
try {
  const v = (await api('POST', '/versions', { description: 'แก้ Box และ Cover ตอนลง Plan ได้' })).versionNumber;
  const put = await setVersion(v, 'แก้ Box และ Cover ตอนลง Plan ได้');
  console.log('deployed version', v, '| PUT answered', put.deploymentConfig?.versionNumber);
  let ok = false;
  for (let i = 0; i < 8 && !ok; i++) {
    await new Promise(r => setTimeout(r, 5000));
    const txt = await (await fetch(`https://script.google.com/macros/s/${DEPLOY}/exec`, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ action: 'close_job', jobNo: '__PLAN_IMPORT__', isClosed: 'false', planOrders: [] }) })).text();
    try { const j = JSON.parse(txt); ok = j.result === 'ready' && j.boxEdit === true; } catch {}
    console.log('probe', i, ok ? 'ready' : txt.slice(0, 120).replace(/\s+/g, ' '));
  }
  if (!ok) throw new Error('probe failed');
  const now = slim(await api('GET', '/content?versionNumber=' + v));
  let d2;
  for (let i = 0; i < 12; i++) {
    d2 = await api('GET', '/deployments/' + DEPLOY);
    console.log('live poll', i, d2.deploymentConfig.versionNumber, d2.updateTime);
    if (d2.deploymentConfig.versionNumber === v) break;
    await new Promise(r => setTimeout(r, 5000));
  }
  const same = now.length === files.length && now.every(f => files.find(x => x.name === f.name)?.source === f.source);
  console.log('live now', d2.deploymentConfig.versionNumber, 'content matches', same);
  if (!same || d2.deploymentConfig.versionNumber !== v) throw new Error('verify failed');
} catch (err) {
  console.log('rolling back to version', ver);
  await api('PUT', '/content', { files: head });
  await setVersion(ver, dep.deploymentConfig.description);
  throw err;
}
