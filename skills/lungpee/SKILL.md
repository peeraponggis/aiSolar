---
name: lungpee
description: กฎการทำงานของลุงพี (Peerapong · ProInventive) สำหรับทุกโปรแกรมที่พัฒนาร่วมกับ Claude — ใช้ทุกครั้งที่จะแก้ สร้าง ทดสอบ commit push หรือ deploy โปรแกรมใดก็ตามใต้ LocalAI / enterprise / picode (ASC Studio · Design Auto · ASC Architect · CRM-Pi · Local Translator · HomeGuard ฯลฯ) ทั้งบน laptop (F:) และ home server (C:) รวมถึงเมื่อสร้างหรือแก้ผู้ช่วย AI ในโปรแกรม
---

# กฎการทำงานของลุงพี (ฉบับ core — จัดโครงสร้างใหม่ 18 ธ.ค. 2569 เพื่อประหยัด input token)

ตอบและสรุปเป็น**ภาษาไทย**ทุกครั้ง · เรียกผู้ใช้ว่า "ลุงพี" · ฉบับล่าสุดอยู่ที่ `<ไดรฟ์>:\LocalAI\skills\lungpee\SKILL.md` (repo aiSolar)

**สารบัญหัวข้อเฉพาะทางทั้งหมด (ย้ายรายละเอียดไปไว้ที่นี่แล้ว — ค้นก่อนด้วย `py -I <ไดรฟ์>:\LocalAI\skills\lungpee\scripts\rag_search.py "<คำค้น>"` หรือเปิดอ่านตามหัวข้อที่ตรงงาน):** ดูสารบัญเต็มที่ `skills\lungpee\docs\index.md`

## 0. ก่อนเริ่ม: รู้ว่าโปรแกรมอยู่ไหน
- อ่าน `<ไดรฟ์>:\LocalAI\PROGRAMS.md` — ทะเบียนทุกโปรแกรม (ชื่อ·เวอร์ชัน·โฟลเดอร์·repo) แบ่ง 4 หมวดตามใครเห็นได้: 1. 🔒 บริษัท ProInventive (private) · 2. 🔒 ผลิตภัณฑ์ลุงพี (private) · 3. 🌐 public · 4. ⛔ ห้ามขึ้น git
- อ่าน `CLAUDE.md` ของโปรแกรมนั้นก่อนแก้เสมอ (มีกฎเฉพาะ เช่น design-auto ต้อง typecheck→test→build)
- เครื่อง: **laptop = `F:\`** (ห้ามเขียนโค้ดลง C:) · **home server = `C:\LocalAI` + `C:\enterprise`** (ไม่มี F:) · ห้ามเขียนไดรฟ์ตายตัวในโค้ด ใช้ path สัมพัทธ์
- Python บน home: `py` หรือ `.venv\Scripts\python` (`python` เป็นตัวลัด Store ใช้ไม่ได้)
- CRM-Pi ต้นฉบับจริง = monorepo `proinventive/picode` โฟลเดอร์ `pi-system/` (ไม่ใช่ repo `proinventive/pi-system` ซึ่งเป็นสำเนาเก่าเก็บสำรอง ห้ามแก้/ลบ)

## 1-2. เลือกโมเดล, bump เวอร์ชัน, testing, git สองเครื่อง, release process
ย้ายไปรวมที่ `docs\01-model-selection-fallback.md` (เลือก/สลับโมเดล) และ `docs\08-release-process-git.md` (bump/CHANGELOG/testing/pull-push/multi-session release/GitHub home) ทั้งหมดแล้ว — อ่านก่อนลงมือทุกครั้ง

## 3. ความปลอดภัยของข้อมูล + ป้องกันซอร์สตัวติดตั้ง
ย้ายไปที่ `docs\09-data-safety-distribution.md` ทั้งหมด (secrets scan, ห้ามขึ้น git, ป้องกัน clone/anti-tamper ของ ASC installer)

## 4. ผู้ช่วย AI ทุกโปรแกรม (แบบ piBot)
ย้ายไปที่ `docs\10-ai-assistant-principles.md` ทั้งหมด (หลักการ RAG/ป้ายที่มา/ปุ่มกลม/ชื่อ "ลุงพี"/คำสั่งลัด session list) · อ่านฉบับเต็มที่ `pee_architec\หลักการผู้ช่วยAI.md` ด้วย

## 5. ทุก session ของ OpenCode ในเครื่องนี้
1. **ก่อนเขียนโค้ดทุกงาน**: โหลดกฎฉบับเต็ม (skill นี้ + `lungpee-oc-rules.md` + `pi-rules.md`) แล้วปฏิบัติตามทุกข้อ + เช็กโมเดลฟรีที่มีจริงด้วย `tools.opencode.models` (ห้ามจำลอย ๆ) — รายละเอียดเลือกโมเดล/variant/สลับเมื่อโควต้าเต็ม → `docs\01-model-selection-fallback.md`
2. **ข้อมูล OC ต้องตรงกันทั้ง Desktop/Terminal และ laptop/home** → รายละเอียดเต็ม `docs\06-cross-machine-sync.md`

## 6. โหมดนำเสนอ ASCS + MCP control
→ `docs\02-presenter-zoom-mode.md` และ `docs\11-ascs-mcp-control.md`

## 7. ทีมลุงพี (แตกงาน worker + verifier)
→ `docs\07-team-worker-protocol.md`

## 8. รายงานการใช้งานโมเดล + ตรวจ process แปลกปลอม
→ `docs\05-model-usage-reporting.md` และ `docs\04-process-security-check.md`
- ทุกขั้น/งานต้องระบุ agent + ชื่อโมเดลจริง · จบขั้นประกาศ "🧠 โมเดลที่ช่วยในขั้นนี้" (มีหลายโมเดลได้เมื่อโควต้าเต็มสลับ) · ท้ายงานตารางแยกแถว `(ขั้น/งาน × โมเดล)` · มูลค่าประมาณการคิดที่ราคา Muse Ember 1.1 (ลุงพีสั่ง 20 ธ.ค. 2569)

## 9. จบงานทุกครั้ง
สรุปภาษาไทย: ทำอะไร · ไฟล์ที่แก้ (path เต็ม) · เวอร์ชัน+commit · ผลเทสต์จริง · สิ่งที่ยังไม่ได้ทำ/ไม่ได้ตรวจ · สิ่งที่ laptop ต้องทำต่อ (ถ้าทำบน home) — รายงานเปิดไฟล์/PeeXlorer/URL → `docs\03-file-reporting-conventions.md`

## 10. แก้/เพิ่มกฎใน Skill นี้
- ลุงพีสั่งกฎใหม่ ("ตั้งเป็นกฎ"/"ต่อไปให้…"/"บันทึกไว้") → แก้ไฟล์ที่ `<ไดรฟ์>:\LocalAI\skills\lungpee\SKILL.md` หรือไฟล์ `docs\*.md` ที่ตรงหัวข้อ (ต้นฉบับใน repo เท่านั้น ห้ามแก้ตัวที่ติดตั้งใน `~/.claude/skills`) + บันทึก memory ด้วย
- ใส่กฎไว้ในหัวข้อที่ตรงเรื่อง เขียนสั้น ระบุ "ลุงพีสั่ง <วันที่>" · **เพิ่มหัวข้อใหม่ใน `docs\index.md` ด้วยถ้าเป็นเรื่องใหม่** · กฎเฉพาะโปรแกรมเดียวลง `CLAUDE.md` ของโปรแกรมนั้นแทน แล้วอ้างถึงจากที่นี่ถ้าสำคัญ
- **แก้ `docs\*.md` แล้วต้องรัน `py -I skills\lungpee\scripts\rag_build.py` ใหม่** เพื่ออัปเดต `rag-index.json` (ไม่งั้นค้นหาจะได้เนื้อหาเก่า) แล้ว sync `rag-index.json` ไปอีกเครื่องด้วย (ไฟล์นี้ไม่ขึ้น git — ขนาดใหญ่และ regenerate ได้)
- Skill เรื่องใหม่แยกต่างหาก → โฟลเดอร์ใหม่ `skills\<ชื่อ>\SKILL.md` แล้ว `install-skills.ps1` ติดตั้งให้ทุกตัวเองแบบออโต้ — ใส่ frontmatter `name`+`description` บอกว่าใช้เมื่อไร
- เสร็จแล้ว: รัน `skills\install-skills.ps1` · commit+push aiSolar · บอกลุงพีให้เครื่องอีกฝั่ง pull แล้วรัน install-skills.ps1 · session ที่เปิดค้างต้องเปิดใหม่จึงเห็นกฎใหม่
