# Change Log — ascs-control

## [1.0.1] - 2026-12-12 — โดย ลุงพี

- เปลี่ยนชื่อหน้าต่างผู้ช่วยคุมจาก "ASC Studio (ผู้ช่วยคุมได้)" เป็น **ASCSAI** — ชื่อไอคอนบน Desktop และข้อความในเซิร์ฟเวอร์/README ให้ตรงกัน (เปลี่ยนเฉพาะข้อความที่ผู้ใช้เห็น ไม่เปลี่ยนพฤติกรรมหรือเครื่องมือ)

## [1.0.0] - 2026-12-10 — โดย ลุงพี

- MCP server ให้ผู้ช่วย AI ใน Antigravity IDE (และ IDE อื่นที่รองรับ MCP) สั่งงาน ASC Studio ได้แบบ @bridge ใน VS Code
- เครื่องมือ 7 ตัว: `ascs_help` · `ascs_kb_search` (ค้นคลังความรู้ก่อนตอบ ไม่เดา) · `ascs_command` (สั่ง piBot ทุกเมนู/กรอกค่า ไม่ใช้โควตา AI) · `ascs_card` (ทำเลย/ไม่ใช้) · `ascs_press` (กดปุ่มในหน้าต่างที่เปิดรอ) · `ascs_projects` · `ascs_job` (เปิดงาน → ตรวจ → เติม → แบบก่อสร้าง)
- ใช้ `ascs_agent.py` ตัวเดียวกับ @bridge (หน้าต่าง "ASC Studio (ผู้ช่วยคุมได้)" · Edge พอร์ต 9339) และตัวค้นคลังของ @bridge
- ใช้กับ OpenCode ได้ (โมเดลฟรีผ่าน Lungpee AI Gateway) · ตัวเปิด `tools\opencode\OpenCode-ASCS.bat` + ไอคอน "OpenCode ASC Studio"
- `install-antigravity.ps1` เพิ่มลง `%USERPROFILE%\.gemini\config\mcp_config.json` (สำรองไฟล์เดิมก่อน · รันซ้ำได้)
