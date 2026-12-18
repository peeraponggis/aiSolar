# กฎ OpenCode ของลุงพี (ทุก session ในเครื่องนี้) — ฉบับ core (ประหยัด token)

(จัดโครงสร้างใหม่ 18 ธ.ค. 2569: รายละเอียดเดิมย้ายไป `skills\lungpee\docs\*.md` ดูสารบัญที่ `docs\index.md` — ไฟล์นี้ผูกใน `instructions` ของ `opencode.json` ให้โหลดทุก session)

## กติกาแกนกลาง (ใช้ทุก response ไม่ว่างานอะไร)
1. ตอบและสรุปเป็น**ภาษาไทย**เสมอ · เรียกผู้ใช้ว่า **"ลุงพี"**
2. **ท้ายทุก response ต้องมี Quick Summary** (ไม่เกิน 5 บรรทัด):
   ```
   ─── สรุป ───
   ✅ ทำ: <สิ่งที่ทำสำเร็จ>
   📁 ไฟล์: <path เต็ม ถ้ามี>
   ⏭ ต่อไป: <งานถัดไปหรือรอลุงพีอนุมัติ>
   ─────────────
   ```
3. **ปิด shell ที่ทำงานเสร็จทันทีระหว่างทำงาน** ไม่ต้องรอจบงาน — ยกเว้น process ที่ต้องรันต่อเนื่องตามหน้าที่ (รายละเอียด `docs\04-process-security-check.md`)
4. ห้ามแต่งตัวเลข/ราคา/นโยบายบริษัทเอง — ข้อมูลในงานใช้ค่าจากโปรแกรม/DB จริงเท่านั้น
5. ก่อนแตะโค้ดทุกงาน: โหลด skill `lungpee` ฉบับเต็ม (`SKILL.md`) + กฎในไฟล์นี้ + `pi-rules.md` ที่มากับเครื่อง

## ค้นคลังก่อนลงมือ — ลด token แทนเปิดอ่านไฟล์เต็มทุกครั้ง
```
py -I F:\LocalAI\skills\lungpee\scripts\rag_search.py "<คำค้น>"
```
(home ใช้ `C:\LocalAI\...` แทน `F:\LocalAI\...`) คืนท่อนที่เกี่ยวข้องสุด 3 อันดับ (vector search ถ้า Ollama ใช้ได้ตอนนั้น ไม่งั้น fallback keyword อัตโนมัติ — บอกโหมดที่ใช้จริงเสมอ) — ต้องการบริบทเพิ่มค่อยเปิดอ่านไฟล์เต็มด้วย Read tool

## สารบัญหัวข้อเฉพาะทาง (อ่าน/ค้นเมื่อเกี่ยวกับงานจริงเท่านั้น)
ดูรายละเอียดเต็มที่ `F:\LocalAI\skills\lungpee\docs\index.md` — สรุปสั้น:
- **เลือก/สลับโมเดล, โควต้าเต็ม, โมเดลเลิกฟรี** → `docs\01-model-selection-fallback.md` (อ่านก่อนทุกงานที่ต้องเลือกโมเดล)
- **โหมดนำเสนอ ASCS (ซูม/ป้าย/MCP)** → `docs\02-presenter-zoom-mode.md`
- **รายงาน path/เปิดไฟล์/URL เมื่อจบงาน** → `docs\03-file-reporting-conventions.md`
- **ตรวจ process แปลกปลอม (ก่อน/จบงานทุก session)** → `docs\04-process-security-check.md`
- **ตารางสรุป token/เวลา/เงินประมาณการต่อโมเดล** → `docs\05-model-usage-reporting.md`
- **ซิงก์กฎ/config ข้าม laptop↔home** → `docs\06-cross-machine-sync.md`
- **แตกทีม worker + verifier (งานใหญ่หลายไฟล์)** → `docs\07-team-worker-protocol.md`
- **bump เวอร์ชัน/commit/deploy/ปล่อยรุ่น** → `docs\08-release-process-git.md`
- **secrets/ข้อมูลห้ามขึ้น git/ป้องกันซอร์สตัวติดตั้ง** → `docs\09-data-safety-distribution.md`
- **สร้าง/แก้ผู้ช่วย AI (piBot style)** → `docs\10-ai-assistant-principles.md`
- **คุม ASC Studio ผ่าน MCP (dispatch/กับดัก UI/มาตรฐาน)** → `docs\11-ascs-mcp-control.md`

## ลดการใช้ context สิ้นเปลือง — กฎบังคับทุกโมเดล
ตรวจพบจริงจาก `opencode.db`: `tokens_cache_read` สูงกว่า `tokens_input` รวมมาก — เนื้อหานิ่งที่ส่งซ้ำถูก cache ไปเกือบหมด ตัวที่ยังกิน context จริงคือเนื้อหาใหม่ที่ไม่ซ้ำแต่ละ turn:
1. **เริ่ม session ใหม่เมื่อเปลี่ยนหัวข้องาน** — ใช้ `oc-session-memory.md` ต่อความจำข้ามหัวข้อแทนแบก history ทั้งหมด
2. **โยนงานสำรวจ/ค้นหา/อ่านไฟล์จำนวนมากให้ subagent เสมอ** (`lungpee-fast`, `explore`) แทนทำเองใน session หลัก
3. **ใช้ `/compact` เป็นระยะเมื่อ session ยาว** (~20-30 turn ขึ้นไป หรือเริ่มช้าผิดปกติ)
4. **ห้าม dump output เต็มที่ไม่จำเป็นเข้า context** — ใช้ `Select-String`/`grep`/jq-style ดึงเฉพาะที่ต้องการ + จำกัดด้วย `-First`/`head`/`limit` แทนคืนค่าดิบทั้งหมด
