# สารบัญคลังความรู้ OC ของลุงพี

ไฟล์นี้คือ**ดัชนี**ของหัวข้อเฉพาะทางทั้งหมด (ย้ายออกจากไฟล์ core ที่โหลดทุก session เพื่อประหยัด input token — อ่าน/ค้นเฉพาะไฟล์ที่เกี่ยวกับงานจริงเท่านั้น ไม่ต้องเปิดอ่านทุกไฟล์ทุกครั้ง)

**วิธีใช้:** ก่อนเปิดอ่านไฟล์เต็ม ให้ลองค้นด้วย RAG search ก่อน (เร็วกว่า กินบริบทน้อยกว่า):
```
py -I F:\LocalAI\skills\lungpee\scripts\rag_search.py "<คำค้นภาษาไทยหรืออังกฤษ>"
```
(home ใช้ `C:\LocalAI\...` แทน `F:\LocalAI\...` — สคริปต์ auto-detect เอง) ได้ผลลัพธ์เป็นท่อนที่ตรงที่สุด 3 อันดับพร้อมชื่อไฟล์ต้นทาง — ถ้าต้องการบริบทเพิ่มค่อยเปิดอ่านไฟล์เต็มด้วย Read tool

| # | ไฟล์ | เมื่อไรต้องอ่าน/ค้น |
|---|------|---------------------|
| 01 | `01-model-selection-fallback.md` | ทุกครั้งที่เริ่มงาน/ต้องเลือกโมเดล, โควต้าเต็ม/429/เครดิตหมด, โมเดลเลิกฟรี, จะสลับ provider |
| 02 | `02-presenter-zoom-mode.md` | งาน ASCS โหมดนำเสนอ/คลิกวัตถุในแบบ/ซูม/แคปภาพ/ป้ายกำกับ |
| 03 | `03-file-reporting-conventions.md` | จบงานที่แตะไฟล์ ต้องรายงาน path/เปิดโฟลเดอร์/เปิด URL |
| 04 | `04-process-security-check.md` | ก่อนเริ่ม/จบงานทุก session ต้องตรวจ process แปลกปลอม |
| 05 | `05-model-usage-reporting.md` | สรุปงานที่ใช้โมเดล/agent ต้องมีตาราง token/เวลา/เงินประมาณการ |
| 06 | `06-cross-machine-sync.md` | แก้/เพิ่มกฎใด ๆ, ต้องซิงก์ laptop↔home, ปัญหาเรื่อง Desktop/Terminal ไม่ตรงกัน |
| 07 | `07-team-worker-protocol.md` | งานใหญ่/หลายไฟล์/หลายขั้นตอนที่ต้องแตกทีม worker + verifier |
| 08 | `08-release-process-git.md` | แก้โปรแกรมแล้วจะ bump เวอร์ชัน/commit/deploy/ปล่อยรุ่น · งานแก้โค้ด ASC: ชี้ต้นตอด้วยหลักฐานก่อนแตะโค้ด + roundtrip ไฟล์จริงก่อนปล่อย |
| 09 | `09-data-safety-distribution.md` | ก่อน push repo public, ทำตัวติดตั้งแจกคนอื่น, ข้อมูลห้ามขึ้น git |
| 10 | `10-ai-assistant-principles.md` | สร้าง/แก้ผู้ช่วย AI (piBot style) ในโปรแกรมใดก็ตาม |
| 11 | `11-ascs-mcp-control.md` | คุม ASC Studio ผ่าน MCP (ascs-agent) — dispatch actions, กับดัก UI, มาตรฐานเด่น |
| 12 | `12-asc-orchestrator-flow.md` | งาน ASCS / ASCA / ASC enterprise / Pi-System — Orchestrator ต้องเป็นโมเดลเสียเงิน + แจกงานตามโมเดล + ตรวจ 3 ชั้น (Orchestrator ≥2 → deep 2 → Orchestrator 1) |
| 13 | `13-home-remote-launch.md` | ติดต่อ/เปิดโปรแกรมบนเครื่อง home ผ่าน SSH — ใช้ชุดคำสั่งสำเร็จในไฟล์นี้ก่อนเสมอ (ssh home, schtasks /IT เปิดหน้าต่างบนจอ, OC Terminal/CADCraft/Notepad, ส่งไฟล์+ตรวจ MD5) ติดปัญหาค่อยค้น RAG |

**กฎที่ยังอยู่ใน core (ไม่ย้าย เพราะใช้ทุก response ไม่ว่างานอะไร):** ตอบภาษาไทย/เรียกลุงพี · Quick Summary ท้าย response · ปิด shell ที่เสร็จงานทันที · ห้ามแต่งตัวเลข/ราคา
