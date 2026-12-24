# Project Map (Focused-Reading Guide)

This file is a lightweight index to help agents read the **right files first**.
Update this file whenever a new major folder or service is added.

## How to use
- Start here before opening code files.
- Route the task to the most relevant folder(s).
- If ownership is unclear, ask one clarifying question before widening scope.

## Areas
- `docs/`: operational docs and agent guidance.
- `tests/maintenance-incidents.test.cjs`: Node-based tests for read-only maintenance incident integration.
- `tests/downtime-ai.test.cjs`: ทดสอบงาน AI สรุป Downtime ฝั่ง Apps Script (`summarizeIncidentDowntimes`) รันด้วย `node tests/downtime-ai.test.cjs`
- `tests/incident-downtime.test.cjs`: ทดสอบการคิดเวลาที่หายไปตามสาเหตุที่แจ้ง (`computeIncidentDowntimeCore` ใน `barcode.html`) รันด้วย `node tests/incident-downtime.test.cjs`
- `docs/apps-script-map.md`: **อ่านก่อนแตะโค้ดฝั่ง Google Apps Script ทุกครั้ง**
  ระบบนี้มี Apps Script 2 โปรเจกต์แยกกันโดยตั้งใจ (ลงยอด และ บันทึกเหตุการณ์)
  ไฟล์นั้นบอกว่าโปรเจกต์ไหนอยู่ที่ไหน URL อะไร เขียนแท็บอะไร และห้ามทำอะไร
- `scr/`: ซอร์สของโปรเจกต์ Apps Script ฝั่งลงยอด (ชื่อโปรเจกต์ `KPI`)
- `gas_sync_incidents.js`: ซอร์สของโปรเจกต์ Apps Script ฝั่งบันทึกเหตุการณ์ (แยกอิสระ)
- `gas_cleanup_incidents.js`: เครื่องมือล้างแถวเสียในชีต มี dry run ให้ตรวจก่อนลบเสมอ
- `barcode.html`, `index.html`: หน้าจอผู้ใช้ทั้งหมด (แต่ละไฟล์รวม HTML/CSS/JS ไว้ในตัว)
- `crew.html`: หน้าเปรียบเทียบกะ (ทีม) A / B แยกจาก `barcode.html` ให้เปิดเร็ว ฟังก์ชันที่คัดลอกจาก `barcode.html` ต้องตรงกัน (`tests/crew-compare.test.cjs` ตรวจ)
- `dashboard.html`: หน้า Efficiency (OEE) เดิม เลิกใช้แล้ว เปิดแล้วจะส่งต่อไป `barcode.html` ทันที
- ป้าย Box / Cover (JR ทำเอง / ของลูกค้า) บนการ์ดใน `index.html`: อ่าน `box-source.json` จาก branch `seed-deltas` ของ repo OnHand-Inventory-Planner (สร้างโดย `scripts/build_box_source.mjs` ที่นั่น) จับคู่ด้วยเลข MO และต่อท้ายชื่อรุ่นที่แสดง `-S-J` (JR) / `-S` (ลูกค้า) เฉพาะบนหน้าจอ ชื่อในชีต Plan ไม่มีท้าย คอลัมน์ `Box` / `Cover` ในแท็บ Plan (`JR` หรือ `ลูกค้า`) คือค่าที่คนแก้และชนะค่าอัตโนมัติ ช่องว่าง = อัตโนมัติ ทดสอบด้วย `node tests/box-source.test.cjs`
- หน้าต่าง "ดึงแผนจาก On-Hand" ใน `index.html`: อ่าน `plan-orders.json` จาก branch `seed-deltas` (สร้างโดย `scripts/build_plan_orders.mjs` ใน repo OnHand-Inventory-Planner) แปลงสเปกเป็นชื่อรุ่นตามแท็บ Cap แล้วลงแท็บ Plan ผ่าน `scr/เพิ่มงานจาก OnHand.js` ชื่อรุ่นที่แปลงเองไม่ได้เพิ่มใน `PLAN_MODEL_ALIAS` ทดสอบด้วย `node tests/plan-import.test.cjs`
- `config.json`: ค่าตั้งต้นที่หน้าจอดึงไปใช้ รวมถึง URL ของ Web App ฝั่งบันทึกเหตุการณ์

## Task routing checklist
1. Identify feature/bug domain from user request.
2. Map request to a primary folder and likely entry file(s).
3. Read files that define behavior first (core logic, interface, tests).
4. Expand only when required to verify dependencies or side effects.
