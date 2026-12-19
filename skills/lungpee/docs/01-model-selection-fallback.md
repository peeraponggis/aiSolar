# เลือกโมเดล + ลำดับสำรองเมื่อโควต้าเต็ม (ฉบับรวม — แทนที่เนื้อหาเดิมใน lungpee-oc-rules.md 2 หัวข้อ + SKILL.md ข้อ 11-13)

## ก่อนเขียนโค้ดทุกงาน
1. เช็กโมเดลฟรีที่มีในเครื่องตอนนั้นด้วย `tools.opencode.models` เสมอ — ห้ามจำชื่อลอย ๆ จากความจำ (รายการเปลี่ยนได้)
2. เลือกตามขนาดงาน:
   - งานเล็ก/ค้นหา/ตรวจไฟล์ → ตัวเร็ว: `gw-openrouter/nvidia/nemotron-3.5-lightning:free`, `opencode/nemotron-3.5-lightning-free`, `opencode/deepseek-v4.1-flash-free`
   - งานโค้ดทั่วไปถึงซับซ้อนปานกลาง (ค่าเริ่มต้น) → `opencode/deepseek-v4.1-flash-free`
   - งานวิเคราะห์ลึก/ตัดสินใจยาก ยอมช้า → `gw-openrouter/nvidia/nemotron-3-ultra-550b-a55b:free`
   - งานเอกสาร/หลายภาษา → `gw-openrouter/google/gemma-4-31b-it:free`
   - ใช้เฉพาะโมเดลฟรี (ราคา 0 หรือลงท้าย `:free`) ห้ามใช้โมเดลเสียเงินเองโดยไม่ได้รับอนุมัติ **ยกเว้นลำดับสำรองที่อนุมัติถาวรแล้วด้านล่าง**
3. **เลือก variant ด้วยทุกครั้ง** (`#minimal/#low/#medium/#high/#max` หรือ `thinking/none` ตามที่โมเดลนั้นมีจริง — เช็กด้วย `tools.opencode.models` ห้ามเดา): งานเล็ก → ต่ำสุดที่มี · โค้ดทั่วไป → ค่าเริ่มต้นหรือ variant กลางที่มีจริง · วิเคราะห์ลึก/โค้ดยาก/วางแผนหลายขั้น/ตรรกะ Blender → `high` (`max` เฉพาะจำเป็นมาก) · เอกสารคุณภาพสูง → `thinking` (Gemma) — variant สูงกินเวลา+โควตามากกว่า ห้ามใช้ `max` พร่ำเพรื่อในงานวนรอบ MCP
4. โมเดลหลักของ session **เปลี่ยนตัวเองกลางทางไม่ได้**: เหมาะแล้ว → บอกตั้งแต่ข้อความแรกว่าใช้โมเดล/variant อะไร เพราะอะไร · ไม่เหมาะ → บอกเหตุผลแล้วให้ลุงพีสลับ `/model`/เปิด session ใหม่/ส่งงานให้ subagent ที่ตั้ง model นั้น — ห้ามฝืนเงียบ ๆ
5. บันทึกความจำลง `oc-session-memory.md` ของเครื่องนั้นทุกครั้งที่เปลี่ยน/แนะนำเปลี่ยนโมเดล หรือจบงานที่ตั้งมาตรฐาน — ห้ามใส่ชื่อลูกค้า/ราคา/key

## agent สำรองที่ตั้งไว้แล้วใน opencode.json (เช็กชื่อจริงก่อนใช้เสมอ)
`lungpee-fast` (เร็ว) · `lungpee-standard` (ค่าเริ่มต้น = ฟรี DeepSeek V4.1 Flash) · `lungpee-deep` (ลึก) · `lungpee-docs` (เอกสาร)
**ห้ามชี้ agent หลักไปโมเดลเสียเงิน** — ชั้น 2/3 ใช้ได้เฉพาะผ่าน `lungpee-swap-7/8/9` เท่านั้น (แก้ 19 ธ.ค. 2569: `lungpee-standard` เดิมชี้ Muse Ember ชั้น 3)

## โควต้าเต็ม/ใช้ไม่ได้กลางงาน — สลับอัตโนมัติให้งานต่อเนื่อง ห้ามหยุดรอคำสั่ง

### ชั้น 1 — ฟรีทุกเจ้า (ลองให้ครบก่อนเสมอ)
ลำดับประสิทธิภาพงานโค้ด+MCP: DeepSeek V4.1 Flash → Hy4 Flash → MiMo V2.6 Flash → GPT-OSS 20B → Nemotron Lightning → SubQ Savant 1.4 (beta) · งานลึก → Nemotron Ultra · งานเอกสาร → Gemma
(Tidepool Alpha = "Model is unavailable" · Flint 1.1 ติดเพดานบริบท — ยังไม่ใช้ทั้งคู่)

agent สำรอง: `lungpee-swap-10`(DeepSeek V4.1 Flash)→`lungpee-swap-4`(Hy4)→`lungpee-swap-5`(MiMo)→`lungpee-swap-1`(GPT-OSS)→`lungpee-swap-2`(Lightning requesty-free)→`lungpee-swap-6`(SubQ Savant)→`lungpee-swap-3`(Lightning NVIDIA)

**สลับผู้ให้บริการได้ด้วย**: ถ้าเจ้าที่ใช้อยู่เต็ม (opencode ฟรี/gw-openrouter/requesty-free/cf-workers-free/nvidia-free) ให้ย้ายไปเจ้าฟรีอื่นที่ยังมีโมเดลใกล้เคียงทันที ไม่ต้องรอรีเซ็ตรายวัน — ตรวจก่อนว่าเจ้านั้นมีคีย์ใช้ได้จริง ห้ามเดา
**เจอจริง 19 ธ.ค. 2569:** openrouter free คืน `Rate limit exceeded: free-models-per-day` = เจ้านี้เต็มรายวันไม่ใช่โมเดลเลิกฟรี → ย้ายไป requesty-free/cf-workers-free/nvidia-free/opencode ต่อทันที ห้ามไปใช้ slug เสียเงิน

### ชั้น 2 — ฟรีหมดทุกเจ้าจริง ๆ → Claude เสียเงิน (ลุงพีอนุมัติถาวร 18 ธ.ค. 2569 ไม่ต้องถามก่อน)
`claude-agent/sonnet` (Sonnet 5.5) ก่อน → ติดลิมิตด้วย → `claude-agent/opus` (Opus 5.5)
agent สำรอง: `lungpee-swap-7` (Sonnet) → `lungpee-swap-8` (Opus)

### ชั้น 3 — Claude ก็ติดลิมิตทุกตัวด้วย → last resort: Muse Ember 1.1 เสียเงิน
`openrouter-paid/meta/muse-ember-1.1` ผ่าน subagent `lungpee-swap-9` — คีย์แยก `OPENROUTER_API_KEY_PAID` บัญชี Pro Inventive Co., Ltd. (เครดิตจำกัด $10 ตอนตั้งกฎ 18 ธ.ค. 2569) **แจ้งลุงพีทันทีที่ขึ้นมาใช้ชั้นนี้**

### วนกลับ
ระหว่างใช้ชั้น 2-3 ให้ลองฟรี (ชั้น 1) ซ้ำเป็นระยะ (ทุกคำสั่งใหม่/ครบรอบรีเซ็ตที่ทราบ) กลับมาใช้ได้เมื่อไรให้ **สลับกลับทันที** ไม่ต้องรอเสียเงินหมดก่อน — วน ฟรี→Claude→Ember→กลับฟรี ตลอด session/งาน

ทุกครั้งที่สลับชั้น (ฟรี↔Claude↔Ember) ต้องบอกเหตุผล+โมเดลใหม่ในข้อความตอบทันที + บันทึกลง `oc-session-memory.md`

## โมเดลเลิกฟรี = ไม่ฟรีถาวร (ลุงพีสั่ง 17 ธ.ค. 2569)
เจอ "This model is unavailable for free"/"paid version is available" หรือโมเดลที่เคยฟรีกลายเป็นเสียเงิน (ไม่ใช่โควต้าเต็ม — รอ/สลับเจ้าไม่ช่วย) → หยุดใช้ทันที ห้ามใช้ slug เสียเงินที่แนะนำมาโดยไม่ได้รับอนุมัติ

**ดำเนินการอัตโนมัติได้เลย (ลุงพีอนุญาต 17 ธ.ค. 2569):** ย้ายไปโมเดลฟรีตัวถัดไปตามลำดับ → แก้ค่าเริ่มต้น/agent ใน `opencode.json` ที่ชี้โมเดลนั้น (ทำ `.bak` ก่อน เช็กชื่อด้วย `tools.opencode.models` แล้วตรวจ JSON หลังแก้) → ลบรายการโมเดลนั้นออกจาก provider ที่ลงไว้เอง → ค้นโมเดลฟรีที่มีศักยภาพจากแค็ตตาล็อก (input/output = 0 หรือ `:free`, active, ออกใหม่ล่าสุด, มี variant) → **ลองเรียกจริงด้วย `opencode-cli run -m <provider/model>` ก่อนเพิ่ม** (แค็ตตาล็อกอาจขึ้นว่าฟรีทั้งที่ใช้ไม่ได้) → เพิ่มเฉพาะตัวที่ตอบได้ → **แจ้งลุงพีภายหลัง** + บันทึกความจำ + commit/push กฎ · ยังห้ามใช้ตัวเสียเงินเอง (นอกเหนือลำดับสำรองชั้น 2-3 ด้านบน)

**กฎนี้ใช้กับ piBot ใน ASC Studio ด้วย** (`design-auto\src\ai\providers.ts`: `RETIRED_MODELS`, `TASK_DEFAULTS`, `FREE_CHAIN`, `isRateErr`) — โมเดลเลิกฟรีต้องแก้ค่าเริ่มต้นของ piBot พร้อมกัน แล้วปล่อยรุ่นตามขั้นตอนใน CLAUDE.md
