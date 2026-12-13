const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const html = fs.readFileSync('barcode.html', 'utf8');
const start = html.indexOf('        function buildPowerPointInsights(');
const end = html.indexOf('        // Places a chart spec on a slide', start);
assert.ok(start >= 0 && end > start, 'PowerPoint insight helpers exist');
const context = { POWERPOINT_EEF_COLOR: '#f97316' };
vm.createContext(context);
vm.runInContext(html.slice(start, end), context);

const input = {
    english: true, effTarget: 85, eff: 82, totalActual: 1000,
    lines: [
        { line: '1', qty: 600, activeHours: 6, modelCount: 2, target: 600, eff: 95 },
        { line: '2', qty: 300, activeHours: 5, modelCount: 1, target: 400, eff: 70 },
        { line: '3', qty: 100, activeHours: 2, modelCount: 1, target: 0, eff: null }
    ],
    models: Array.from({ length: 9 }, (_, i) => ({ model: `M${i}`, qty: 100 + i * 10, hours: 2 })),
    hours: { labels: ['08:00', '09:00', '10:00', '11:00'], actual: [100, 40, 0, 0], target: [100, 100, 100, 100], completed: [true, true, false, true] },
    downtime: { totalLostMin: 100, byCategory: [
        { categoryText: 'Machine', lostMin: 20, count: 2 },
        { categoryText: 'Material', lostMin: 70, count: 1 },
        { categoryText: 'Other', lostMin: 10, count: 4 },
        { categoryText: 'Zero', lostMin: 0, count: 1 }
    ] }
};
const r = context.buildPowerPointInsights(input);
assert.equal(r.bestLine.line, '1');
assert.equal(r.worstLine.line, '2', 'lines without Eff are not ranked');
assert.deepEqual(Array.from(r.linesBelow, l => l.line), ['2']);
assert.equal(r.lines[0].share, 60);
assert.equal(r.lines[0].speed, 100);
assert.equal(r.models[0].model, 'M8', 'models sorted by output');
assert.equal(r.modelSlices.length, 8, 'top 7 plus an Others slice');
assert.match(r.modelSlices[7].label, /Others \(2 models\)/);
assert.equal(r.worstHour.label, '09:00', 'running or idle hours are not called the weakest');
assert.equal(Math.round(r.worstHour.eff), 40);
assert.deepEqual(Array.from(r.pareto, g => g.label), ['Material', 'Machine', 'Other'], 'sorted by minutes, zero dropped');
assert.equal(r.pareto[1].cumulative, 90);
assert.equal(r.downtimeEvents, 8);
assert.equal(r.pareto[0].timedCount, 1, 'older summaries without timedCount fall back to all events');
const timed = context.buildPowerPointInsights({ ...input, downtime: { totalLostMin: 30, byCategory: [{ categoryText: 'Repair', lostMin: 30, count: 4, timedCount: 3 }] } });
assert.equal(timed.pareto[0].timedCount, 3, 'events that lost time, for min/event');
assert.equal(r.workDays, 0, 'no working days given');
assert.equal(r.pareto[0].minPerDay, null, 'no per-day figure without working days');
assert.doesNotMatch(r.takeaways.pareto, /per working day/);
const withDays = context.buildPowerPointInsights({ ...input, workDays: 4 });
assert.equal(withDays.workDays, 4);
assert.equal(withDays.downtimePerDay, 25, '100 min over 4 working days');
assert.equal(withDays.eventsPerDay, 2);
assert.equal(withDays.pareto[0].minPerDay, 17.5, 'Material 70 min / 4 days');
assert.equal(withDays.pareto[2].eventsPerDay, 1, 'Other: 4 events / 4 days');
assert.match(withDays.takeaways.pareto, /25 min per working day/);
assert.ok(r.followUps.some(f => f.includes('Line 2')));
assert.ok(r.followUps.some(f => f.includes('Material')) && r.followUps.some(f => f.includes('Machine')), 'vital few up to 80%');
assert.ok(!r.followUps.some(f => f.includes('"Other"')), 'causes past 80% are not follow-ups');
assert.match(r.takeaways.lines, /Line 1 leads at 95%.*Line 2 is lowest at 70%, a 25 pt gap/);
assert.equal(r.summary[0].tone, 'bad');

const tied = context.buildPowerPointInsights({ english: true, eff: 90, lines: [{ line: '1', qty: 5, eff: 90 }, { line: '2', qty: 5, eff: 90.4 }] });
assert.equal(tied.bestLine, null, 'tied lines are not called best and lowest');

const quiet = context.buildPowerPointInsights({ english: false, eff: 90, totalActual: 50,
    lines: [{ line: '-', qty: 50, activeHours: 1, eff: 60 }], models: [{ model: 'A', qty: 50, hours: 1 }] });
assert.equal(quiet.showLines, false, 'single unspecified line skips the line slide');
assert.equal(quiet.linesBelow.length, 0, 'unspecified line is not reported as a line below target');
assert.equal(quiet.pareto.length, 0);
assert.equal(quiet.followUps.length, 1, 'nothing to chase gives a single keep-it-up item');
assert.ok(quiet.summary.some(s => s.tone === 'good' && s.text.includes('Downtime')));

const trend = { labels: ['a', 'b', 'c'], actual: [10, 30, 5], target: [20, 20, 0], eef: [50, null, 100] };
assert.equal(context.powerPointTrendTakeaway(trend, 'output', true, 85), 'Total 45 pcs · peak b (30) · 1/2 periods met target');
assert.equal(context.powerPointTrendTakeaway(trend, 'eef', true, 85), 'Average 75% · 1/2 periods at or above 85% · lowest a (50%)');
assert.equal(context.powerPointTrendTakeaway(trend, 'combined', true, 85), 'Total 45 pcs · peak b (30) · 1/2 periods met target · average %EEF 75%');
assert.equal(context.powerPointTrendTakeaway({ ...trend, eef: [null, null, null] }, 'combined', true, 85), 'Total 45 pcs · peak b (30) · 1/2 periods met target');
assert.equal(context.powerPointTrendTakeaway(trend, 'combined', true, 85, { showTarget: false }), 'Total 45 pcs · peak b (30) · average %EEF 75%', 'no target line, no met-target count');
const grouped = context.buildPowerPointInsights({ english: true, eff: 90,
    models: [{ model: 'A1', qty: 10, hours: 1 }, { model: 'A2', qty: 30, hours: 1 }],
    groups: Array.from({ length: 9 }, (_, i) => ({ group: `G${i}`, qty: (i + 1) * 10, hours: 2 })).concat([{ group: 'Empty', qty: 0, hours: 0 }]) });
assert.equal(grouped.mix.kind, 'group');
assert.equal(grouped.mix.items.length, 9, 'groups with no output are dropped');
assert.equal(grouped.mix.listed[0].label, 'G8');
assert.equal(grouped.mix.listed.length, 7);
assert.equal(grouped.mix.others.label, 'Others (2 groups)');
assert.equal(grouped.mix.others.qty, 30);
assert.equal(grouped.mix.listed[0].speed, 45);
assert.match(grouped.takeaways.models, /^The top 3 groups make up 53% of output$/);
assert.equal(r.mix.kind, 'model', 'no Group sheet falls back to models');
assert.equal(r.mix.listed[0].label, 'M8');
assert.match(r.takeaways.models, /top 3 models/);
const shades = context.powerPointBarShades([0, 50, 100, null]);
assert.equal(shades[2], '#312e81', 'highest bar is darkest');
assert.equal(shades[0], '#c7d2fe', 'zero is lightest');
assert.equal(shades[3], '#c7d2fe', 'missing value counts as zero');
assert.equal(context.powerPointBarShades([0, 0])[0], '#c7d2fe', 'all-zero does not divide by zero');
const spec = context.powerPointTrendChartSpec({ labels: ['a', 'b'], actual: [10, 20], target: [15, 15], eef: [50, null] }, 'combined', true, { showTarget: false });
assert.deepEqual(Array.from(spec.types, t => t.type), ['bar', 'line'], 'bars + %EEF, no target line');
assert.deepEqual(Array.from(spec.types[0].options.chartColors), ['7C80C0', '312E81'], 'one colour per bar, tallest darkest');
assert.equal(spec.types[1].data[0].values[1], null, 'missing %EEF stays a gap');
assert.equal(spec.types[1].options.secondaryValAxis, true);
assert.equal(spec.options.valAxes[1].valAxisMaxVal, 120);
const plain = context.powerPointTrendChartSpec({ labels: ['a'], actual: [5], target: [8], eef: [null] }, 'output', false);
assert.deepEqual(Array.from(plain.types, t => t.type), ['bar', 'line'], 'hourly keeps its target line');
assert.equal(plain.types[0].data[0].name, 'ยอดจริง (PCS)');
assert.equal(plain.options.valAxes, undefined, 'single axis without %EEF');
// Empty points (a period with no %EEF) make PowerPoint ask to repair the deck: they are dropped.
const chartXml = '<c:numCache><c:ptCount val="3"/><c:pt idx="0"><c:v>50</c:v></c:pt><c:pt idx="1"><c:v></c:v></c:pt><c:pt idx="2"><c:v>70</c:v></c:pt></c:numCache>';
assert.equal(context.stripEmptyPowerPointChartPoints(chartXml),
    '<c:numCache><c:ptCount val="3"/><c:pt idx="0"><c:v>50</c:v></c:pt><c:pt idx="2"><c:v>70</c:v></c:pt></c:numCache>');
assert.equal(context.stripEmptyWorksheetCells('<row r="3"><c r="A3" t="s"><v>4</v></c><c r="B3"><v>2</v></c><c r="C3"><v></v></c></row>'),
    '<row r="3"><c r="A3" t="s"><v>4</v></c><c r="B3"><v>2</v></c></row>');
assert.equal(context.setPowerPointThaiFont('<a:majorFont><a:latin typeface="Sarabun"/><a:ea typeface=""/><a:cs typeface=""/><a:font script="Thai" typeface="Angsana New"/></a:majorFont>'),
    '<a:majorFont><a:latin typeface="Sarabun"/><a:ea typeface=""/><a:cs typeface="Leelawadee UI"/><a:font script="Thai" typeface="Leelawadee UI"/></a:majorFont>', 'Thai text gets a font Windows has');
assert.equal(context.stripEmptyPowerPointChartPoints('<a:ln w="1.5" cap="flat"/><a:ln w="19050" cap="flat"/>'),
    '<a:ln w="19050" cap="flat"/><a:ln w="19050" cap="flat"/>', 'fractional line widths become whole EMU');
const combo = context.powerPointTrendChartSpec({ labels: ['a', 'b'], actual: [5, 9], target: [8, 8], eef: [60, 90] }, 'combined', true, { showTarget: false });
assert.equal(combo.options.lineDataSymbolLineSize, 1.5, 'marker outline set on the chart, where pptxgenjs converts it');
assert.ok(combo.types.every(t => t.options.lineDataSymbolLineSize === undefined), 'no series-level marker outline width');
assert.equal(context.renumberPowerPointShapeIds('<p:cNvPr id="1" name="a"/><p:cNvPr id="25" name="b"/><p:cNvPr id="7" name="c"/><p:cNvPr id="25" name="d"/>'),
    '<p:cNvPr id="1" name="a"/><p:cNvPr id="2" name="b"/><p:cNvPr id="3" name="c"/><p:cNvPr id="4" name="d"/>', 'shape ids on a slide are unique');
// Average manpower per period: days without manpower are skipped, output per man-hour only counts staffed lines.
const mpRows = [
    { date: '2026-10-01', totalPeople: 20, headcount: 16, qty: 1600, manHours: 160 },
    { date: '2026-10-01', totalPeople: 10, headcount: 8, qty: 800, manHours: 80 },
    { date: '2026-10-02', totalPeople: 24, headcount: 20, qty: 2000, manHours: 200 },
    { date: '2026-10-03', totalPeople: 0, headcount: 0, qty: 500, manHours: 0 },
    { date: '2026-11-05', totalPeople: 12, headcount: 10, qty: 600, manHours: 100 }
];
const mp = context.summarizePowerPointManpower(mpRows, ['Oct', 'Nov', 'Dec'], d => ({ '10': 'Oct', '11': 'Nov', '12': 'Dec' })[d.slice(5, 7)]);
assert.equal(mp.hasData, true);
assert.equal(mp.items[0].days, 2, 'a day with nobody entered is not counted');
assert.equal(mp.items[0].avgPeople, 27);
assert.equal(mp.items[0].avgAssemblers, 22);
assert.equal(mp.items[0].avgSupport, 5);
assert.equal(mp.items[0].perManHour, 10, 'unstaffed output left out of PCS/man-hour');
assert.equal(mp.items[1].avgPeople, 12);
assert.equal(mp.items[2].avgPeople, null, 'month without manpower');
assert.equal(mp.overall, (27 * 2 + 12) / 3);
assert.equal(context.summarizePowerPointManpower([], ['Oct'], () => 'Oct').hasData, false);
const mpSpec = context.powerPointManpowerChartSpec(mp.items, true);
assert.deepEqual(Array.from(mpSpec.types, t => t.type), ['bar', 'line']);
assert.deepEqual(Array.from(mpSpec.types[1].data[0].values), [10, 6, null]);
assert.equal(mpSpec.options.valAxes.length, 2);
assert.equal(mpSpec.options.catAxes.length, 2);
assert.ok(mpSpec.types.every(t => t.options.lineDataSymbolLineSize === undefined));
// Changeover trend: average minutes per line per period, first vs latest period with changeovers.
const coEvents = [
    { line: '2', prodDate: '2026-10-01', lostMin: 40, timed: true },
    { line: '2', prodDate: '2026-10-02', lostMin: 20, timed: true },
    { line: '2', prodDate: '2026-12-01', lostMin: 15, timed: true },
    { line: '10', prodDate: '2026-11-03', lostMin: 12, timed: true },
    { line: '2', prodDate: '2026-11-04', lostMin: 999, timed: false },
    { line: '1', prodDate: '2026-10-05', lostMin: 10, timed: true },
    { line: '1', prodDate: '2026-11-05', lostMin: 14, timed: true }
];
const co = context.summarizePowerPointChangeovers(coEvents, ['Oct', 'Nov', 'Dec'], d => ({ '10': 'Oct', '11': 'Nov', '12': 'Dec' })[d.slice(5, 7)], line => line === '2' ? 25 : 0);
assert.deepEqual(Array.from(co.lines, l => l.line), ['1', '2', '10'], 'lines sorted numerically');
const l2 = co.lines[1];
assert.deepEqual(Array.from(l2.items, i => i.avgMin), [30, null, 15], 'untimed changeovers are left out');
assert.equal(l2.count, 3);
assert.equal(l2.change, -50, 'Line 2 went from 30 to 15 min: 50% faster');
assert.equal(l2.standard, 25);
assert.equal(co.lines[0].change, 40, 'Line 1 slower');
assert.equal(co.lines[2].change, null, 'one period only: no trend');
assert.equal(context.summarizePowerPointChangeovers([], ['Oct'], () => 'Oct').hasData, false);
// Average downtime per event: minutes ÷ events that lost time, top causes kept, the rest grouped as Others.
const monthOf = d => ({ '10': 'Oct', '11': 'Nov', '12': 'Dec' })[d.slice(5, 7)];
const dtRec = (date, cause, min) => ({ prodDate: date, lostMin: min, incident: { categoryText: cause } });
const dtRecords = [
    dtRec('2026-10-01', 'Changeover', 60), dtRec('2026-10-01', 'Changeover', 20), dtRec('2026-10-02', 'Material', 40),
    dtRec('2026-10-02', 'Repair', 10), dtRec('2026-10-03', 'Quality', 5), dtRec('2026-10-03', 'Operator', 15),
    dtRec('2026-11-01', 'Changeover', 30), dtRec('2026-11-01', 'Material', 0)
];
const workDates = ['2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04', '2026-11-01', '2026-11-02'];
const dt = context.summarizePowerPointDowntimeTrend(dtRecords, workDates, ['Oct', 'Nov', 'Dec'], monthOf);
assert.equal(dt.hasData, true);
assert.deepEqual(Array.from(dt.causes), ['Changeover', 'Material', 'Operator'], 'top 3 causes by minutes');
assert.equal(dt.hasOthers, true);
const oct = dt.items[0];
assert.equal(oct.events, 6);
assert.equal(oct.avgMin, 25, '150 min over 6 events');
assert.equal(oct.byCause[0], 40, 'Changeover 80 min over 2 events');
assert.equal(oct.othersAvg, 7.5, 'Repair + Quality = 15 min over 2 events');
assert.equal(oct.minPerDay, 37.5, '150 min over 4 working days');
assert.equal(dt.items[1].events, 1, 'an event that lost no time is not counted');
assert.equal(dt.items[1].avgMin, 30);
assert.equal(dt.items[2].avgMin, null, 'no events: no figure');
assert.equal(dt.change, 20, '25 → 30 min per event: worse');
assert.equal(Math.round(dt.average * 100) / 100, 25.71, '180 min over 7 events');
const dtSpec = context.powerPointDowntimeTrendChartSpec(dt, dt.items, true);
assert.equal(dtSpec.types[0].data.length, 4, 'three causes plus Others');
assert.equal(dtSpec.types[0].options.barGrouping, 'clustered');
assert.equal(dtSpec.types[1].data[0].values[2], null, 'empty period left as a gap');
assert.equal(context.summarizePowerPointDowntimeTrend([], workDates, ['Oct'], monthOf).hasData, false);
const twoCauses = context.summarizePowerPointDowntimeTrend(dtRecords.slice(0, 3), workDates, ['Oct'], monthOf);
assert.equal(twoCauses.hasOthers, false);
assert.equal(twoCauses.change, null, 'one period only: no trend');
const vital = context.summarizePowerPointDowntimeTrend(dtRecords, workDates, ['Oct', 'Nov', 'Dec'], monthOf, { causes: ['Changeover', 'Material', 'Missing'] });
assert.deepEqual(Array.from(vital.causes), ['Changeover', 'Material'], 'only the given causes that have data');
assert.equal(vital.hasOthers, false, 'no Others bar when causes are given');
assert.equal(vital.items[0].avgMin, 25, 'the all-causes average still counts every cause');
assert.equal(context.powerPointDowntimeTrendChartSpec(vital, vital.items, true).types[0].data.length, 2);
// Downtime drivers: frequency (events/day) vs duration (min/event), next to the model mix.
const drvScans = [
    { prodDate: '2026-10-01', line: '1', model: 'A' }, { prodDate: '2026-10-01', line: '1', model: 'B' },
    { prodDate: '2026-10-02', line: '1', model: 'A' },
    { prodDate: '2026-11-01', line: '1', model: 'A' }, { prodDate: '2026-11-01', line: '1', model: 'B' }, { prodDate: '2026-11-01', line: '1', model: 'C' },
    { prodDate: '2026-11-02', line: '1', model: 'C' }, { prodDate: '2026-11-02', line: '2', model: 'D' }
];
const drvRecords = [
    dtRec('2026-10-01', 'Changeover', 30), dtRec('2026-10-02', 'Changeover', 30),
    dtRec('2026-11-01', 'Changeover', 30), dtRec('2026-11-01', 'Changeover', 30), dtRec('2026-11-02', 'Changeover', 30), dtRec('2026-11-02', 'Changeover', 30),
    dtRec('2026-10-01', 'Material', 10), dtRec('2026-11-01', 'Material', 40), dtRec('2026-11-02', 'Material', 0),
    dtRec('2026-10-01', 'Repair', 99)
];
const drv = context.summarizePowerPointDowntimeDrivers(drvRecords, drvScans, ['Oct', 'Nov', 'Dec'], monthOf, ['Changeover', 'Material']);
assert.equal(drv.hasData, true);
const drvOct = drv.items[0], drvNov = drv.items[1];
assert.equal(drvOct.days, 2);
assert.equal(drvOct.models, 2);
assert.equal(drvOct.modelsPerLineDay, 1.5, 'line 1 made 2 models on Oct 1 and 1 on Oct 2');
assert.equal(drvNov.models, 4);
assert.equal(Math.round(drvNov.modelsPerLineDay * 100) / 100, 1.67, '3, 1 and 1 models over three line-days');
assert.equal(drvOct.causes[0].eventsPerDay, 1);
assert.equal(drvNov.causes[0].eventsPerDay, 2);
assert.equal(drvNov.causes[0].minPerEvent, 30);
assert.equal(drvNov.causes[1].events, 1, 'an event that lost no time is not counted');
assert.equal(drvNov.causes[1].minPerEvent, 40);
assert.equal(drv.items[2].causes[0].eventsPerDay, null, 'no working days: no figure');
const coCmp = drv.comparisons[0];
assert.equal(coCmp.minPerDayChange, 100);
assert.equal(coCmp.eventsPerDayChange, 100);
assert.equal(coCmp.minPerEventChange, 0);
assert.equal(coCmp.driver, 'frequency', 'changeovers rose because they happen more often');
const matCmp = drv.comparisons[1];
assert.equal(matCmp.minPerEventChange, 300);
assert.equal(matCmp.driver, 'duration', 'material shortage rose because each event took longer');
assert.equal(drv.models.modelsChange, 100);
assert.equal(context.summarizePowerPointDowntimeDrivers([], drvScans, ['Oct'], monthOf, ['Changeover']).hasData, false);
assert.equal(context.summarizePowerPointDowntimeDrivers(drvRecords, drvScans, ['Oct'], monthOf, ['Changeover']).comparisons[0].first, null, 'one period: no comparison');
console.log('PowerPoint insights: rankings, Pareto, follow-ups and takeaways passed');
