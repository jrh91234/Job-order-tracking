const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const html = fs.readFileSync('barcode.html', 'utf8');
const start = html.indexOf('        function snapshotPowerPointTrends(');
const end = html.indexOf('        // %EEF is orange so it stands apart', start);
assert.ok(start >= 0 && end > start, 'PowerPoint trend helpers exist');
const context = { DAILY_TARGET_LABEL: 'เป้าหมาย (Target)', DAILY_EEF_LABEL: '%EEF' };
vm.createContext(context);
vm.runInContext(html.slice(start, end), context);

const labels = Array.from({ length: 26 }, (_, i) => `day ${i + 1}`);
const daily = { data: { labels, datasets: [
    { label: 'เป้าหมาย (Target)', data: labels.map(() => 100) },
    { label: '%EEF', data: labels.map((_, i) => i === 1 ? null : 90) },
    { type: 'bar', label: 'A', data: labels.map((_, i) => i) },
    { type: 'bar', label: 'B', data: labels.map(() => 5) }
] } };
const hourly = { hourLabels: ['08:00', '09:00'], actuals: [3, 0], targets: [5, 0] };
const snapshot = context.snapshotPowerPointTrends(hourly, daily);
assert.equal(snapshot.period.actual[3], 8, 'sum all model or group bars');
assert.equal(snapshot.period.target[3], 100);
assert.equal(snapshot.period.eef[1], null, 'missing efficiency must not become zero');
assert.equal(snapshot.hour.actual[1], 0, 'zero output remains zero');
assert.deepEqual(Array.from(context.splitPowerPointTrend(snapshot.period), c => c.labels.length), [12, 12, 2]);
daily.data.datasets[2].data[3] = 999;
hourly.actuals[0] = 999;
assert.equal(snapshot.period.actual[3], 8, 'refresh cannot alter the captured period');
assert.equal(snapshot.hour.actual[0], 3, 'refresh cannot alter the captured hour');
assert.equal(context.snapshotPowerPointTrends(null, null).period, null);
assert.equal(context.splitPowerPointTrend(null).length, 0);
// Output by hour fits a whole day (24 hours) on one slide instead of splitting it in two.
const fullDay = { labels: Array.from({ length: 24 }, (_, h) => `${h}:00`), actual: new Array(24).fill(1), target: new Array(24).fill(2) };
assert.deepEqual(Array.from(context.splitPowerPointTrend(fullDay, 24), c => c.labels.length), [24]);
// Average output by hour: each hour's total ÷ the days it produced, target alike.
const avgHour = context.averagePowerPointHourTrend({ labels: ['08:00', '12:00', '13:00'], actual: [300, 0, 50], target: [400, 0, 100], days: [3, 0, 2] });
assert.deepEqual(Array.from(avgHour.actual), [100, 0, 25]);
assert.deepEqual(Array.from(avgHour.target), [400 / 3, 0, 50]);
assert.equal(context.averagePowerPointHourTrend(null), null);
const snapDays = context.snapshotPowerPointTrends({ hourLabels: ['08:00'], actuals: [6], targets: [9], days: [2] }, null);
assert.deepEqual(Array.from(snapDays.hour.days), [2], 'snapshot keeps the days behind each hour');
console.log('PowerPoint trends: actual totals, missing values, pagination and stable snapshots passed');
