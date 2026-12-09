# Change Log

All notable changes to the "copilot-agent-bridge" extension will be documented in this file.

Check [Keep a Changelog](http://keepachangelog.com/) for recommendations on how to structure this file.

## [Unreleased]

## [0.0.17] - 2026-12-10 — โดย ลุงพี

- ถามเรื่อง ASC Studio ที่ไม่มีในคลังความรู้ → บอกก่อนว่า "ไม่มีในคลัง" แล้ว AI ตอบต่อจากความรู้ทั่วไป ป้าย 🌐 "ไม่ได้มาจากคู่มือ" (ห้ามยืนยันชื่อปุ่ม/เมนูราวกับแน่ใจ) · คำถามเก็บที่ `kb-gaps.jsonl` เปิดด้วยคำสั่ง "Agent Bridge: เปิดรายการคำถามที่ไม่พบในคลังความรู้ ASC Studio"
- ใช้เป็นแชท AI / แชทโค้ดทั่วไปนอก ASC Studio: อ่านไฟล์ที่แนบ `#file` · ข้อความที่เลือก · ไฟล์ที่เปิดอยู่ (เมื่อถามเรื่องโค้ด)
- เครื่องมือใหม่ให้โมเดล: หาไฟล์ · ค้นข้อความ · อ่านไฟล์ (นอก workspace ถามก่อน) · แก้/สร้างไฟล์ (ถามก่อนทุกครั้ง · ย้อนได้ Ctrl+Z · ไม่แตะไฟล์รหัสลับ)
- เรียกเครื่องมือได้ 10 รอบต่อคำถาม (เดิม 6) · แก้คำอธิบายตั้งค่า ascsAgentScript ที่ตัวอักษรเพี้ยน

## [0.0.16] - 2026-12-09 — โดย ลุงพี

- @bridge ค้นคลังความรู้ของ ASC Studio (`design-auto\public\kb\kb.json` ไฟล์เดียวกับผู้ช่วยในโปรแกรม · ค้นแบบเดียวกัน) ก่อนตอบทุกครั้ง แล้วส่งท่อนที่ตรงให้โมเดลพร้อมกติกา "ตอบจากท่อนเท่านั้น ไม่มี = บอกว่าไม่มี ห้ามเดา"
- ถามเรื่องโปรแกรมแต่คลังไม่มี → ตอบว่า "ไม่มีในคลังความรู้" + หัวข้อใกล้เคียง ไม่ส่งให้โมเดลเดา
- ป้ายที่มาใต้คำตอบ: 📚 เฉพาะท่อนที่คำตอบอ้าง [n] จริง · 🌐 ความรู้ทั่วไปเมื่อไม่ได้อ้างคลัง (โมเดลบอกเองไม่ได้)
- โมเดลใช้ไม่ได้ทุกตัว แต่คลังมีคำตอบ → แสดงคำตอบจากคลังโดยตรง
- คำถาม "…ยังไง / ตรงไหน / คืออะไร" ไม่สั่งงาน ASC Studio แล้ว (ไปค้นคลังแทน)
- ตั้งค่า `copilotAgentBridge.kbPath` ได้ · คลัง build ใหม่ (`npm run kb:build`) แล้วโหลดใหม่เอง
- เทสต์ 33 ผ่าน

## [0.0.15] - 2026-12-09 — โดย ลุงพี

- คำสั่ง ASC Studio ไม่ต้องมีคำว่า "งาน" แล้ว: `ตรวจสายไฟ` · `ตรวจอุปกรณ์` · `แก้สาย DC ตามมาตรฐาน` ทำกับงานที่เปิดอยู่ (เดิมหลุดไปให้โมเดลฟรีตอบว่า "ตรวจไม่ได้")
- ถาม "ทำอะไรได้บ้าง" ตอบจากรายการความสามารถจริงของ @bridge ไม่ให้โมเดลเดา (เดิมโมเดลตอบผิดว่าเปิดโปรแกรมไม่ได้)
- เทสต์ 25 ผ่าน

## [0.0.14] - 2026-12-08 — โดย ลุงพี

- **`@bridge` สั่งงาน ASC Studio ได้เอง** — พิมพ์ภาษาไทย เช่น "เปิดงาน บ้าน… ตรวจอุปกรณ์ แก้ข้อมูลตามมาตรฐาน แสดงแบบก่อสร้าง" แล้ว `@bridge` รัน `design-auto\scriptsscs-agentscs_agent.py` (Playwright คุมหน้าต่าง ASC Studio) โดยไม่ใช้โมเดล: เปิดงาน → ตรวจแบบ → เติมค่าที่โปรแกรมมีมาตรฐาน (ตรวจซ้ำทุกขั้น แย่ลง = ย้อนคืน) → บันทึกเป็นโฟลเดอร์ใหม่ → เปิดหน้าแบบก่อสร้าง
- สรุปผลในแชท: ผลตรวจก่อน/หลัง · ขั้นที่แก้/ย้อนคืน · รายการที่ต้องตัดสินใจเอง · รายการที่โปรแกรมยังไม่มีช่องกรอก · ลิงก์ภาพหน้าจอ
- "เปิด ASC Studio" อย่างเดียวยังเปิดโปรแกรมจาก Desktop ตามเดิม · ตั้งค่าได้ `copilotAgentBridge.ascsAgentScript` / `copilotAgentBridge.ascsPython`
- เทสต์ใหม่ 6 ข้อ (รวม 23 ผ่าน)

## [0.0.13] - 2026-12-08 — โดย ลุงพี

- **`@bridge` เปิดโปรแกรมได้จริงทุกครั้ง ไม่ต้องพึ่งโมเดล** — ทดสอบจริงพบโมเดลฟรีปฏิเสธการเรียกเครื่องมือ ("ฉันเป็น AI เปิดโปรแกรมไม่ได้") แม้มีข้อความสั่งแล้ว จึงให้ `@bridge` จับคำสั่งแบบ "เปิด …" / "open …" เอง แล้วหา shortcut ที่ตรงที่สุดบน Desktop (Desktop · OneDrive\Desktop · Public) และ Start Menu แล้วเปิดเหมือนดับเบิลคลิก — ใช้ได้แม้ทุกโมเดลหมดเครดิต
- จับคู่ชื่อแบบยืดหยุ่น: ชื่อเต็ม · ไม่สนเว้นวรรค · ชื่อย่อ (เช่น "ascs" = ASC Studio) · ตัดคำลงท้าย "ที่ Desktop / ให้หน่อย / ครับ" · ให้ความสำคัญโปรแกรม (.lnk) มากกว่าลิงก์เว็บ (.url) · ไม่มั่นใจพอ (คะแนน < 70) = ส่งต่อให้โมเดลตามเดิม
- บันทึกผลทุกคำขอของ `@bridge` ลง `%APPDATA%\Code\User\globalStorage\local.copilot-agent-bridge\bridge-log.jsonl` เพื่อตรวจย้อนหลังได้
- ทดสอบจริงใน VS Code ด้วย `code chat "@bridge …"` 5 ประโยค ("เปิด ascs desktop" · "เปิด ASC Studio ที่ Desktop" · "open asc studio" · "ช่วยเปิดโปรแกรม ASC Studio หน่อย" · "เปิด asc studio บน desktop ให้หน่อย") — เปิดหน้าต่าง ASC Studio สำเร็จครบ 5/5
- เทสต์ 17 ตัวผ่านหมด (เพิ่ม 8 ตัวสำหรับการจับคำสั่ง/จับคู่ชื่อ shortcut)

## [0.0.12] - 2026-12-08 — โดย ลุงพี

- **แก้ `@bridge` ที่ยังบอกวิธีทำแทนที่จะลงมือทำจริง** — ทดสอบจริงพบว่าโมเดลฟรี (NVIDIA Nemotron 3 Nano Omni) ไม่ยอมเรียก `agent_bridge_run_command` เอง แม้จะส่งรายการเครื่องมือไปให้แล้ว สาเหตุคือ `justification` ที่ส่งให้ `sendRequest` เป็นแค่ข้อความสำหรับกล่องขออนุญาตที่ผู้ใช้เห็น **ไม่ได้ถูกส่งเข้าไปในบทสนทนาที่โมเดลเห็นเลย** และ chat message API ไม่มี role "system" ให้ใช้
- เพิ่มข้อความสั่งการจริงเป็นข้อความแรกใน conversation (role User) บอกโมเดลตรงๆ ว่าต้องเรียกเครื่องมือเพื่อลงมือทำ ไม่ใช่แค่บรรยายขั้นตอน — ใช้เฉพาะตอนมี `agentTools` เท่านั้น (ไม่กระทบการตอบคำถามทั่วไป)
- เทสต์ 9 ตัวผ่านหมด

## [0.0.11] - 2026-12-08 — โดย ลุงพี

- **`@bridge` ลงมือทำงานได้จริงแล้ว ไม่ใช่แค่บอกวิธีทำ** — เพิ่มเครื่องมือใหม่ `agent_bridge_run_command` ให้รันคำสั่ง shell บนเครื่องได้ (เช่น เปิดโปรแกรม รันสคริปต์) เหมือนโหมด agent ของ Copilot เอง ทุกครั้งที่จะรันคำสั่งจะมีกล่องยืนยันโชว์คำสั่งเต็มให้ดูก่อนเสมอ (ผ่าน UI ยืนยันของ VS Code เอง)
- เพิ่ม tool-calling loop ใน `@bridge` (`runModelWithTools`) — ส่งเครื่องมือทั้งหมดของ extension นี้ให้โมเดลเรียกได้ (`list_providers`, `list_models`, `delegate`, `run_command`), วนสูงสุด 6 รอบต่อโมเดล, แต่ละรอบมี timeout 30 วินาที
- `agent_bridge_delegate` (sub-agent) ยังคงเป็น text-only ตามเดิม ไม่ได้ให้สิทธิ์รันคำสั่ง — ความสามารถนี้มีแค่ใน `@bridge` ที่คุยกับผู้ใช้โดยตรงเท่านั้น
- เทสต์ 9 ตัวผ่านหมด (เพิ่มเช็กว่า `agent_bridge_run_command` ลงทะเบียนสำเร็จ)

## [0.0.10] - 2026-12-08 — โดย ลุงพี

- **แก้ไขรายการ `DEFAULT_FALLBACKS` ให้ตรงกับแคตตาล็อก native OpenRouter จริง** — ทดสอบจริงใน VS Code พบว่า `qwen/qwen3.8-27b:free`, `nvidia/nemotron-3-super-120b-a12b:free` และ `openrouter/free` ไม่มีอยู่จริงในแคตตาล็อก (ขึ้น "model unavailable" ทุกครั้ง) ทำให้ `@bridge` เสียเวลาไปกับตัวที่ใช้ไม่ได้จนชน time budget ก่อนจะถึงตัวที่ใช้ได้จริง
- เปลี่ยนลำดับให้โมเดลที่ยืนยันแล้วว่าใช้ได้จริงและตอบเร็ว (`nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free`) อยู่อันดับแรก ตามด้วย `google/gemma-4-26b-a4b-it:free`, `liquid/lfm-3-1.7b:free`, `google/gemma-4-31b-it:free` — ย้ายโมเดลใหญ่/ช้า (`nvidia/nemotron-3-ultra-550b-a55b:free`, มักตอบช้าจนหมดเวลา) ไปไว้ท้ายคิวก่อนจะลอง Gemini/Ollama
- ยืนยันด้วยการทดสอบจริงใน VS Code: ตั้งคีย์ OpenRouter ผ่าน "Manage Models" → "Update API Key" แล้ว `@bridge` สลับไปใช้โมเดลฟรีอัตโนมัติสำเร็จเมื่อโมเดลหลักหมดเครดิต
- ถอนส่วนขยายที่เลิกใช้แล้วออกจากเครื่อง: `ollama-copilot-bridge`, `free-ai-vscode`, `oai2lmapi` พร้อมล้าง setting ที่เกี่ยวข้องใน `settings.json`

## [0.0.9] - 2026-12-08 — โดย ลุงพี

- **เปลี่ยนโมเดลฟรี default fallback ไปใช้ BYOK ของ Copilot Chat เองโดยตรง** (vendor `openrouter` / `gemini`) แทน `free-ai-vscode` — Copilot Chat ที่มากับ VS Code มี provider "OpenRouter" และ "Google" (Gemini) ในตัวอยู่แล้ว ตั้งผ่านตัวเลือกโมเดลในแชท → "Manage Models…" → ใส่ API key ครั้งเดียว ไม่ต้องพึ่งส่วนขยายอื่นเลย
- สาเหตุที่เปลี่ยน: ทดสอบจริงพบว่า `free-ai-vscode` ไม่มีช่องกรอกคีย์สำหรับ custom provider ที่หาเจอในหน้า UI จริง (model ไม่พร้อมใช้งาน → "model unavailable" ทุกตัว) ส่วน `ollama-copilot-bridge` จำกัดช่อง "endpoint" ไว้สำหรับ Ollama ไม่รองรับคีย์เลย — BYOK ของ Copilot Chat เองไม่มีข้อจำกัดนี้
- เปลี่ยน default Gemini model เป็น `gemini-3.5-flash-lite` (ตัวเดิม `gemini-2.5-flash` ถูก Google ปลดระวางแล้ว)

## [0.0.8] - 2026-12-08 — โดย ลุงพี

- v0.0.7 แก้ "ค้างไม่มีกำหนด" ได้แค่บางส่วน: ยังมีกรณีลองโมเดลสำรองหลายตัวต่อกัน แต่ละตัวค้างจริงจน timeout (5-45 วิ) ทำให้รวมกันหลายนาที หน้าจอไม่มีอะไรขึ้นเลยระหว่างนั้น ดูเหมือนค้างอีก
- ใส่เพดานเวลารวมของ `@bridge` ไม่เกิน ~45 วินาที (ลดสิทธิ์โมเดลสำรองแต่ละตัวเหลือ lookup 5 วิ / ตอบ 20 วิ) เกินกว่านี้จะหยุดลองแล้วรายงานผลทันที
- จำกัดขั้น "ค้นหาทุกโมเดลที่ติดตั้ง" ไม่เกิน 6 รายการ (จากเดิมไม่จำกัด อาจมีเป็นสิบ)
- เพิ่มข้อความสถานะ "กำลังลอง vendor/model…" ระหว่างสลับโมเดล ให้เห็นว่ากำลังทำงานอยู่ ไม่ใช่ค้างเฉย ๆ

## [0.0.7] - 2026-12-08 — โดย ลุงพี

- **แก้บั๊กค้างที่ "Thinking" ไม่จบ:** `@bridge` (และ `agent_bridge_delegate` แบบ auto-fallback) เคยไล่ดึงรายชื่อโมเดลจาก**ทุก**ส่วนขยายผู้ให้บริการที่ติดตั้งไว้ก่อนจะลองโมเดลไหนเลย — ถ้ามีตัวใดตัวหนึ่งค้าง (เช่น รอ sign-in เงียบ ๆ หรือรอเครือข่ายไม่จบ) ทั้งระบบจะค้างตามไปด้วยไม่มีกำหนด
- ปรับให้ทำงานเป็นขั้น: ลองโมเดลหลักที่เลือกอยู่ก่อน → โมเดลฟรีเริ่มต้น (ไม่ต้องค้นหา เร็ว) → ค่อยไปค้นหาโมเดลอื่นที่ติดตั้งทั้งหมด (ขั้นที่แพงที่สุด) เฉพาะตอนสองขั้นแรกล้มเหลวจริง
- ใส่ timeout ทุกจุดที่เรียก provider ภายนอก (ค้นหาโมเดล 8 วินาที, รอคำตอบ 45 วินาที) และข้ามผู้ให้บริการที่ error/timeout แทนที่จะทำให้ทั้งระบบล้ม — หนึ่งส่วนขยายพังจะไม่ทำให้ตัวอื่นหยุดทำงานตามไปด้วย

## [0.0.6] - 2026-12-08 — โดย ลุงพี

- เพิ่ม chat participant ใหม่ **`@bridge`** — พิมพ์คุยในแชทตามปกติ แต่ลองโมเดลสำรองอัตโนมัติทั้งสาย (โมเดลที่เลือกในหน้าจอ → โมเดลฟรีเริ่มต้น → ทุกโมเดลที่ติดตั้งไว้) เมื่อโมเดลหลักหมดโควตา/ใช้งานไม่ได้ — ใช้ความสามารถ "ยังทำงานต่อได้แม้หมดเครดิต" กับบทสนทนาหลักได้โดยตรง ไม่ต้องผ่านเครื่องมือ `agent_bridge_delegate` เท่านั้น
- Refactor: ดึงลอจิก "ลองโมเดลเรียงลำดับจนกว่าจะสำเร็จ" ออกมาเป็นฟังก์ชันกลาง `tryCandidatesInOrder` ใช้ร่วมกันทั้ง `agent_bridge_delegate` และ `@bridge` (ลดโค้ดซ้ำ พฤติกรรมเดิมไม่เปลี่ยน — เทสต์ 9 ตัวเดิมผ่านหมด)

## [0.0.5] - 2026-12-08 — โดย ลุงพี

- แก้บั๊ก syntax error ที่ทำให้ไฟล์ `agentBridge.ts` คอมไพล์ไม่ผ่าน (ตัวอักษรเพี้ยนหน้า `export const DEFAULT_FALLBACKS`)
- เพิ่มโมเดลฟรีจาก OpenRouter ผ่านส่วนขยาย **AI Free VSCode for Copilot Chat** (`custom:openrouter/qwen/qwen3.8-27b:free`, `custom:openrouter/nvidia/nemotron-3-ultra-550b-a55b:free`, `custom:openrouter/nvidia/nemotron-3-super-120b-a12b:free`, `custom:openrouter/google/gemma-4-31b-it:free`, `custom:openrouter/openrouter/free`) เป็นค่า fallback เริ่มต้น ก่อนลงไปที่โมเดล Ollama ในเครื่อง — ทำให้ delegate ยังทำงานต่อได้แม้ Copilot จะหมดเครดิตรายเดือน
- ตั้งค่า VS Code `settings.json` ให้ส่วนขยาย **AI Free VSCode for Copilot Chat** (`appsganin.free-ai-vscode`) รู้จักผู้ให้บริการฟรี 3 ราย (OpenRouter 18 โมเดลฟรี, Google Gemini, Groq) ผ่าน `freeAI.custom.providers` — โมเดลเหล่านี้จะโผล่ในตัวเลือกโมเดลของ Copilot Chat โดยตรง (ต้องใส่ API key เองครั้งเดียวผ่านคำสั่ง "AI Free VSCode — Open Settings")

- Add provider discovery and model listing tools for installed VS Code provider extensions.
- Add user-confirmed parallel delegation to up to four selected provider models.

## [0.0.2] - 2026-12-08

- Add ordered fallback models for each delegated task.
- Automatically retry quota-exhausted, unavailable, or failed requests with discovered alternatives.
- Add per-agent `allowAutoFallback` control and fallback attempt reporting.

## [0.0.4] - 2026-12-08

- Add local Ollama `qwen2.5-coder:7b` as the default fallback.
- Automatically try every available installed provider/model after explicit and local fallbacks.
- Add deduplicated fallback candidate ordering and test coverage.