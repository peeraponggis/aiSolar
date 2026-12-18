# รายงานการใช้งานโมเดล — tokens/เวลา/เงินประมาณการ (ลุงพีสั่ง 18 ธ.ค. 2569)

**ทุกครั้งที่สรุปงาน (ทำเองหรือแตกทีม) ต้องมีตารางนี้แนบท้าย** — ดึงค่าจริงจาก `opencode.db` (read-only) ห้ามแต่งตัวเลข

## วิธีเก็บข้อมูลระหว่างทาง
1. Orchestrator จำ `$env:OPENCODE_SESSION_ID` ของตัวเองไว้ตั้งแต่ต้นงาน
2. ทุกครั้งที่เรียก subagent เก็บ `sessionID` (`ses_...`) ที่ tool คืนกลับมา ไว้คู่กับชื่องาน T-xxx
3. จับเวลาเริ่ม/จบของแต่ละ agent แบบ wall-clock เอง (field `time_busy`/`time_idle` ใน DB เป็น timestamp ไม่ใช่ duration)

## วิธีดึงค่าจริง
```
py -I F:\LocalAI\skills\lungpee\scripts\agent-usage-report.py <sessionID1> <sessionID2> ...
```
(home ใช้ `C:\LocalAI\...` แทน `F:\LocalAI\...` — สคริปต์ auto-detect ตำแหน่ง `opencode.db`/`model-pricing-reference.json` เอง) **ห้ามใช้ `python` ตรง ๆ** (ที่ home ไม่อยู่ใน PATH) ใช้ `py` launcher เสมอทั้งสองเครื่อง
คืนค่า JSON ต่อ session: `agent`, `model_matched`, `tokens_input/output/reasoning`, `cost_real_usd` (จาก DB จริง), `est_cost_usd`/`est_cost_thb` (ประมาณการ), `confidence`

ตารางราคาอ้างอิง (ประมาณการเท่านั้น): `F:\LocalAI\skills\lungpee\model-pricing-reference.json` — ต้องปรับปรุงเมื่อราคาเก่าเกิน 2-3 เดือนหรือมีโมเดลใหม่ที่ไม่อยู่ในตาราง (websearch หาราคาตลาด + แก้ไฟล์ + commit)

## รูปแบบตารางในสรุปงาน (บังคับ)
```
🤖 สรุปการทำงานของโมเดล
| Agent/Model          | State   | เวลาใช้ | Tokens In | Tokens Out | Reasoning | Cost จริง (USD) | มูลค่าประมาณการ (บาท) 🌐 |
|-----------------------|---------|---------|-----------|------------|-----------|-----------------|---------------------------|
| lungpee-fast (Nemotron 3.5 Lightning) | เสร็จ | 2 นาที | 12,000 | 3,400 | 0 | 0.00 | 2.10 |
| Orchestrator (Claude Sonnet) | ทำงานเอง | 8 นาที | 79,840 | 54,341 | 44,683 | 0.00 | N/A (subscription) |
รวมมูลค่าประมาณการทั้งงาน: ~X.XX บาท (🌐 ประมาณการเทียบเคียง ไม่ใช่ยอดที่ต้องจ่ายจริง)
```
**ป้าย 🌐 บังคับทุกครั้ง** ที่แสดงมูลค่าประมาณการ — ถ้า `confidence` เป็น "ต่ำ" ให้ระบุในหมายเหตุด้วย · โมเดลเสียเงินจริง (Claude subscription, Muse Ember paid) ให้ใช้ `cost_real_usd` จาก DB ถ้ามี ไม่งั้นระบุ N/A
