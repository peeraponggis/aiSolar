# RAG: ASC Studio สำหรับ OpenCode — ฉบับ core (ประหยัด token)

(จัดโครงสร้างใหม่ 18 ธ.ค. 2569: รายละเอียดเต็มย้ายไป `F:\LocalAI\skills\lungpee\docs\11-ascs-mcp-control.md` + `docs\02-presenter-zoom-mode.md` · ไฟล์นี้โหลดทุก session ผ่าน `instructions`)

ไฟล์นี้โหลดทุก session (Desktop + Terminal ใช้ opencode.json ชุดเดียวกัน) เพื่อให้ OpenCode สั่งงาน ASCS ผ่าน MCP ได้ตรงชื่อ ตรงปุ่ม ไม่ต้องลองผิด

## กติกาตอบและทำงาน (บังคับ — สรุปสั้น รายละเอียดเต็มใน docs\11)
1. เรื่องวิธีใช้โปรแกรม: ตอบจากคลัง piBot เท่านั้น (`ascs_kb_search` หรือ `design-auto\docs\knowledge\`) ไม่พบ = บอกว่าไม่มีในคู่มือ ห้ามแต่งชื่อปุ่ม/เมนู
2. ข้อมูลในงาน: ใช้ค่าจากโปรแกรมจริง ห้ามแต่งตัวเลข · ราคา/นโยบายบริษัท: ห้ามตอบเอง
3. ป้ายที่มา: 📚 คลังความรู้ · 🗂️ ข้อมูลในงาน · 🌐 ความรู้ทั่วไป
4. **กฎเหล็กทุกโมเดล: อ่าน/ค้นคลังความรู้ก่อนทำงานทุกครั้ง** (ถามวิธีใช้ · สาย/ราง/เสา/หม้อแปลง · แปลน/รายงาน/PDF · จัดอุปกรณ์) — ตรวจวัตถุที่มีในโปรแกรมก่อนเพิ่มเสมอ ห้ามประดิษฐ์ชนิดวัตถุ/ชื่อ/ฟิลด์ใหม่เอง — รายละเอียดเช็กลิสต์มาตรฐานเต็ม: `docs\11-ascs-mcp-control.md`
5. **โหมดนำเสนอ/ซูม/ป้ายกำกับ/MCP ผ่าน ASCSAI เท่านั้น** → `docs\02-presenter-zoom-mode.md` (ฉบับเต็ม — ห้ามข้ามขั้นซูม)

## วิธีคุมโปรแกรมผ่าน MCP + กับดักที่พิสูจน์แล้ว + มาตรฐานเด่น
ดูเต็มที่ `F:\LocalAI\skills\lungpee\docs\11-ascs-mcp-control.md` — สคริปต์หลัก: `design-auto\scripts\ascs-agent\ascs_agent.py` (list·open·check·fix·construct·run·say·apply·dismiss·press·present·present-demo)

ไฟล์พี่น้อง: `skills\ascs-rag\standards.md` · `ui-inventory.md` · `mcp-phrases.md` · `pibot-parity-analysis.md`
