/**
 * เพิ่ม Job ลงแท็บ Plan จากหน้า "ดึงแผนจาก On-Hand" ของ Job Monitor (index.html)
 * อยู่ในโปรเจกต์ Apps Script ชื่อ "KPI" (ผูกกับชีต) เดียวกับ "ลงยอดผ่านแอป.js"
 *
 * ต้องมีบรรทัดนี้เป็นบรรทัดแรกใน doPost(e):
 *   if (isPlanOrdersRequest_(e)) return addPlanOrders_(e);
 *
 * แท็บ Plan มีสูตรวางรอไว้ทุกแถว จึงเขียนเฉพาะ A (ประทับเวลา), D (Job order), G (Order model), H (Plan จำนวน)
 * และคอลัมน์ Box / Cover ท้ายตารางเมื่อคนแก้ค่าอัตโนมัติ (ช่องว่าง = ใช้ค่าจากรหัส Part)
 * ลงแถวว่างถัดจาก Job สุดท้าย ห้ามใช้ appendRow เพราะจะไปต่อท้ายแถวที่มีแต่สูตร
 */
var PLAN_IMPORT_SHEET_NAME = 'Plan';
var PLAN_IMPORT_JOB = '__PLAN_IMPORT__';
var PLAN_IMPORT_MAX = 100;
var PLAN_BOX_LABEL = { jr: 'JR', cust: 'ลูกค้า' };

// คำขอใช้ action close_job กับเลข Job ที่ไม่มีจริง เพื่อให้สคริปต์เวอร์ชันเก่าที่ยังไม่มีไฟล์นี้
// ตอบว่า "ไม่พบ Job" เฉย ๆ แทนที่จะบันทึกเป็นแถวเสียในแท็บยอดผลิต
function isPlanOrdersRequest_(e) {
  try {
    var data = JSON.parse(e.postData.contents);
    return data.jobNo === PLAN_IMPORT_JOB && Array.isArray(data.planOrders);
  } catch (err) {
    return false;
  }
}

function planImportOutput_(obj) {
  obj.planImport = true;
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// บาง Job พิมพ์เป็น M0- (เลขศูนย์) ให้ถือเป็นเลขเดียวกับ MO-
function planJobKey_(value) {
  return String(value || '').trim().toUpperCase().replace(/^M0-/, 'MO-');
}

// คอลัมน์ที่เก็บค่าที่คนแก้ หาจากหัวตาราง ถ้ายังไม่มีให้สร้างต่อท้าย
function planFixColumn_(sheet, title) {
  var last = sheet.getLastColumn();
  var headers = sheet.getRange(1, 1, 1, last).getValues()[0];
  for (var i = 0; i < headers.length; i++) {
    if (String(headers[i]).trim().toLowerCase() === title.toLowerCase()) return i + 1;
  }
  if (last + 1 > sheet.getMaxColumns()) sheet.insertColumnsAfter(sheet.getMaxColumns(), 1);
  sheet.getRange(1, last + 1, 1, 1).setValues([[title]]);
  return last + 1;
}

function addPlanOrders_(e) {
  var lock = LockService.getScriptLock();
  var hasLock = lock.tryLock(20000);
  try {
    if (!hasLock) return planImportOutput_({ result: 'busy', error: 'ระบบกำลังบันทึกรายการอื่นอยู่ กรุณาลองใหม่อีกครั้ง' });

    var orders = JSON.parse(e.postData.contents).planOrders;
    if (!orders.length) return planImportOutput_({ result: 'ready', boxEdit: true });
    if (orders.length > PLAN_IMPORT_MAX) return planImportOutput_({ result: 'invalid', error: 'เลือกได้ครั้งละไม่เกิน ' + PLAN_IMPORT_MAX + ' Order' });

    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(PLAN_IMPORT_SHEET_NAME);
    if (!sheet) return planImportOutput_({ result: 'invalid', error: 'ไม่พบชีต ' + PLAN_IMPORT_SHEET_NAME });

    // กันคอลัมน์ถูกย้าย: ถ้าหัวตารางไม่ตรงให้หยุด ดีกว่าเขียนลงผิดช่อง
    var head = sheet.getRange(1, 1, 1, 8).getValues()[0].map(function (h) { return String(h).toLowerCase().replace(/\s/g, ''); });
    if (head[3].indexOf('joborder') < 0 || head[6].indexOf('model') < 0 || head[7].indexOf('plan') < 0) {
      return planImportOutput_({ result: 'invalid', error: 'หัวตารางของชีต Plan เปลี่ยนไป (ต้องเป็น D = Job order, G = Order model, H = Plan จำนวน)' });
    }

    var rowsBelow = Math.max(sheet.getLastRow() - 1, 0);
    var block = rowsBelow ? sheet.getRange(2, 4, rowsBelow, 5).getValues() : [];
    var existing = {}, lastUsed = 1;
    block.forEach(function (r, i) {
      if (String(r[0]).trim()) existing[planJobKey_(r[0])] = true;
      // D, G หรือ H มีค่า = แถวนี้มีคนใช้อยู่ (C, E, I เป็นสูตร ไม่นับ)
      if (String(r[0]).trim() || String(r[3]).trim() || String(r[4]).trim()) lastUsed = i + 2;
    });

    var added = [], duplicates = [], invalid = [], rows = [];
    orders.forEach(function (o) {
      var job = planJobKey_(o && o.jobNo);
      var model = String((o && o.model) || '').trim();
      var qty = Number(o && o.qty);
      var ok = /^MO-\d{8}-\d+$/.test(job) && /^[A-Za-z0-9][A-Za-z0-9 ()\/._+\-]{1,59}$/.test(model) &&
        qty > 0 && qty <= 10000000 && Math.floor(qty) === qty;
      if (!ok) { invalid.push(job || '-'); return; }
      if (existing[job]) { duplicates.push(job); return; }
      existing[job] = true;
      rows.push([job, model, qty, PLAN_BOX_LABEL[o.box] || '', PLAN_BOX_LABEL[o.cover] || '']);
      added.push(job);
    });

    if (rows.length) {
      var first = lastUsed + 1, need = first + rows.length - 1;
      if (need > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), need - sheet.getMaxRows());
      // แถวที่ยังไม่มีสูตรรอไว้ ให้คัดลอกสูตรและรูปแบบจากแถว Job สุดท้าย
      if (lastUsed > 1) {
        var formulas = sheet.getRange(first, 3, rows.length, 1).getFormulas();
        rows.forEach(function (_, i) {
          if (formulas[i][0]) return;
          [3, 5, 9, 11, 12, 13].forEach(function (c) {
            var source = sheet.getRange(lastUsed, c);
            if (source.getFormula()) source.copyTo(sheet.getRange(first + i, c));
          });
        });
      }
      [['Box', 3], ['Cover', 4]].forEach(function (c) {
        if (!rows.some(function (r) { return r[c[1]]; })) return;
        sheet.getRange(first, planFixColumn_(sheet, c[0]), rows.length, 1).setValues(rows.map(function (r) { return [r[c[1]]]; }));
      });
      // เขียนรุ่นกับจำนวนก่อน แล้วค่อยเขียนเลข Job ถ้าสะดุดกลางทางจะไม่มี Job ที่ไม่มีรุ่น
      if (head[0].indexOf('ประทับเวลา') >= 0 || head[0].indexOf('timestamp') >= 0) {
        var now = new Date();
        sheet.getRange(first, 1, rows.length, 1).setValues(rows.map(function () { return [now]; }));
      }
      sheet.getRange(first, 7, rows.length, 2).setValues(rows.map(function (r) { return [r[1], r[2]]; }));
      sheet.getRange(first, 4, rows.length, 1).setValues(rows.map(function (r) { return [r[0]]; }));
      SpreadsheetApp.flush();
    }
    return planImportOutput_({ result: 'success', added: added, duplicates: duplicates, invalid: invalid });
  } catch (err) {
    return planImportOutput_({ result: 'failed', error: String(err) });
  } finally {
    if (hasLock) lock.releaseLock();
  }
}
