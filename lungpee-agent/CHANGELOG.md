# Changelog -- Lungpee Agent
# by Lungpee Peerapong - ProInventive

## [1.6.2] -- 2569-12-11
### OpenCode lungpee agent
- เพิ่มเอเจนต์ OpenCode ชื่อ `lungpee` (primary · ไฟล์ `.opencode/agent/lungpee.md` ในโปรเจกต์ + global `tools\opencode\home\config\opencode\agent\lungpee.md`) — กฎลุงพีฉบับสรุป + บริบทผู้ช่วยเสียง ทำขั้น "ลงมือทำจริง" หลังผู้ใช้กดอนุมัติแผน · โดย ลุงพี
- `oc_runner.py`: ขั้น `execute_plan()` ใช้เอเจนต์ `lungpee` (ถอยไปเอเจนต์หลักอัตโนมัติถ้าเครื่องนั้นยังไม่มีไฟล์ agent) · ขั้น `propose_plan()` ยังใช้ `lungpee-plan` อ่านอย่างเดียวตามเดิม · โดย ลุงพี

## [1.6.0] -- 2569-10-30
### IP Protection + Version Tracking
- Added copyright headers
- Added PDPA consent modal
- Started VERSION.json tracking
