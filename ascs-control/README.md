# ascs-control — สั่ง ASC Studio จาก Antigravity IDE (แบบ @bridge ใน VS Code)

MCP server ไม่มี dependency (Node 18+) ให้ผู้ช่วย AI ใน **Antigravity IDE** เรียกเครื่องมือสั่งงาน ASC Studio:

| เครื่องมือ | ทำอะไร |
|---|---|
| `ascs_kb_search` | ค้นคลังความรู้ ASC Studio ก่อนตอบเรื่องวิธีใช้ (ไม่เดา · ป้าย 📚 / 🌐) |
| `ascs_command` | พิมพ์คำสั่งลง piBot ในหน้าต่าง "ASC Studio (ผู้ช่วยคุมได้)" — ทุกเมนู/กรอกค่า ไม่ใช้โควตา AI |
| `ascs_card` | การ์ดข้อเสนอ: apply (ทำเลย) / dismiss (ไม่ใช้) — เฉพาะเมื่อผู้ใช้สั่ง |
| `ascs_press` | กดปุ่มในหน้าต่างที่เปิดรอ เช่น ตกลง |
| `ascs_projects` · `ascs_job` | รายการงาน · เปิดงาน → ตรวจ → เติมตามมาตรฐาน → แบบก่อสร้าง |
| `ascs_help` | คู่มือย่อ |

## ขั้นตอนเปิดใช้ (ครั้งแรก)
1. คลิกขวา `install-antigravity.ps1` → Run with PowerShell (หรือ `powershell -ExecutionPolicy Bypass -File F:\LocalAI\ascs-control\install-antigravity.ps1`)
2. ใน Antigravity IDE: แผง Agent → `…` → **MCP Servers** → Refresh (หรือปิดเปิด Antigravity ใหม่) → เห็น `ascs` 7 tools
3. ดับเบิลคลิกไอคอน **ASC Studio (ผู้ช่วยคุมได้)** บน Desktop (ไม่เปิด = ผู้ช่วยเปิดให้เอง)

## ใช้งาน
พิมพ์ในแชท Agent ของ Antigravity เช่น
- "ใน ASC Studio ส่งออกทั้งหมด" · "ใส่ ระยะร่น = 2 ในข้อมูลโครงการ ใน ASCS"
- "ทำเลย" / "ไม่ใช้" · "กด ตกลง"
- "เปิดงาน บ้านพีรดา ตรวจแล้วแก้ใน ASCS" · "ASC Studio ส่งออก PDF ยังไง"

ข้อควรรู้: โมเดลที่คิดว่าจะเรียกเครื่องมือไหนคือโมเดลของ Antigravity (ใช้โควตาของ Antigravity) — ตัวงานในโปรแกรมทำโดย piBot ไม่ใช้ AI ·
ระหว่างผู้ช่วยทำงานอย่ากดในหน้าต่าง ASC Studio · การเปลี่ยนข้อมูลผ่านการ์ด + ↶ ย้อน ตามโหมดใน ⚙️ ของ piBot

ต้องมี: `LocalAI\aiSolar\design-auto` (ascs_agent.py + คลังความรู้) และ `LocalAI\copilot-agent-bridge\out\kb.js` (ตัวค้นคลัง)
ทดสอบ: `node --test test/server.test.mjs`

## ใช้กับ OpenCode (โมเดลฟรีผ่าน Lungpee AI Gateway · ไม่ติดโควตาบัญชี)
- ดับเบิลคลิกไอคอน **OpenCode ASC Studio** บน Desktop (`F:\LocalAI\tools\opencode\OpenCode-ASCS.bat` → เปิดในโฟลเดอร์ `tools\opencode\ascs-work`)
  - ห้ามเปิด OpenCode ที่ `F:\LocalAI` ทั้งก้อนเพื่องานนี้ — ระบบ snapshot ของ OpenCode ค้างตอนเริ่ม
- ต้องเปิด **Lungpee AI Gateway** (พอร์ต 11435) ไว้ — ใส่คีย์ OpenRouter ให้เอง
- ตั้งค่าใน `tools\opencode\home\config\opencode\opencode.json` (นอก git):
  - โมเดลเริ่มต้น `gw-openrouter/meta/muse-ember-1.1:free` (ทดสอบ 10 ธ.ค. 2569: ตรวจแบบ 12 วินาที · สรุป BOM 22 วินาที) · สำรอง Nemotron 3.5 Lightning / Ultra · Gemma 4 · Ollama ในเครื่อง
  - Gemini ผ่าน Gateway เอาออก: เรียกเครื่องมือแล้วรอบถัดไปขึ้น `thought_signature` 400 (ช่องทาง OpenAI-compatible ของ Gemini)
  - `mcp.ascs-control` → `node F:/LocalAI/ascs-control/src/index.mjs` · กติกาตอบ `ascs-rules.md`
- พิมพ์ในหน้าต่าง OpenCode เช่น "ใน ASC Studio ตรวจแบบ" · "ใน ASC Studio สรุป BOM" · เปลี่ยนโมเดลด้วย `/models`
