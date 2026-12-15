# OC Session Memory — ความจำต่อเนื่องของ OpenCode (รายเครื่อง ห้ามขึ้น git)

ไฟล์นี้เก็บเฉพาะเครื่องนี้เครื่องเดียว (laptop หรือ home) — เริ่ม session ใหม่ให้อ่านส่วนล่าสุดที่เกี่ยวกับงานเดียวกันก่อนแตะโค้ด
รูปแบบแต่ละบล็อก: วันที่/เวลา · งาน/โปรเจกต์ · สรุป prompt สั้น ๆ · โมเดล/agent ที่ใช้ + เหตุผล · มาตรฐาน/ข้อตกลงที่ต้องรักษา · ไฟล์ที่แก้ + ผลทดสอบ · งานค้าง/ขั้นต่อไป
ห้ามใส่ชื่อลูกค้า ราคา API key หรือข้อมูลลับในไฟล์นี้

---

## 2026-12-14 — ตั้งระบบเลือกโมเดลฟรีตาม prompt + ความจำ session (laptop + home)
- งาน: ตั้งให้ OC พิจารณาจาก prompt ของลุงพีแล้วเลือกโมเดลฟรีที่เหมาะกับขนาดงาน และบันทึกความจำไว้ใน session เพื่อรักษามาตรฐานการทำงานเมื่อเปลี่ยนโมเดล (ตั้งเหมือนกันทั้ง laptop และ home)
- โมเดล/agent ที่ใช้: session นี้ใช้ Muse Ember ฟรี (งานโค้ดทั่วไปถึงซับซ้อนปานกลาง) เป็นตัวตั้งระบบ
- มาตรฐานที่ต้องรักษา: กฎลุงพีฉบับเต็ม + CLAUDE.md ของแต่ละโปรแกรมมาก่อนเสมอ · ใช้เฉพาะโมเดลฟรี (ราคา 0 หรือลงท้าย :free) · โมเดลหลักเปลี่ยนตัวเองกลาง session ไม่ได้ ถ้าไม่เหมาะให้ส่ง subagent lungpee-fast / lungpee-standard / lungpee-deep / lungpee-docs หรือบอกเหตุผลให้สลับ /model ห้ามฝืนแบบเงียบ ๆ · เปลี่ยนโมเดลได้แต่ข้อตกลง/มาตรฐานที่คุยกับลุงพีห้ามเปลี่ยนเอง
- ไฟล์ที่แก้: skills\lungpee\lungpee-oc-rules.md (หัวข้อใหม่) · skills\lungpee\SKILL.md (ข้อ 4.12) · .gitignore (กันไฟล์นี้ขึ้น git) · opencode.json ทั้งสองเครื่อง (เพิ่ม agents 4 ตัว + provider ฟรีที่ยังขาดฝั่ง home)
- ผลทดสอบ: laptop — terminal `debug agents` เห็น lungpee-fast/standard/deep/docs ครบ และ `run --agent lungpee-fast` ตอบ OK ด้วย deepseek-v4.1-flash-free จริง · home — git pull ได้ commit ee51aaab, env ของ Requesty/Cloudflare ย้ายครบ (เช็กแบบไม่แสดงค่า), service รีสตาร์ทจาก session เดสก์ท็อป home แล้ว `auth list` เห็น Requesty/Cloudflare, `debug agents` เห็น lungpee-* ครบ, `models` เห็นกลุ่มฟรีครบ (หน้าต่างดำที่ home แสดง process ให้ลุงพีเห็นขณะตั้งค่า) · subagent lungpee-fast อ่านไฟล์นี้ได้ถูกต้อง
- ข้อต่างที่ตั้งใจ: home ไม่มี Lungpee Gateway (พอร์ต 11435) จึงไม่เพิ่ม provider gw-openrouter ฝั่ง home — agents ใช้โมเดล catalog ตัวเดียวกันทั้งสองเครื่องแทน · Copilot connect เฉพาะ laptop (home ไม่ได้ connect และโควตาเดือนนี้หมด รอรีเซ็ตต้นเดือน) · env ของแต่ละเครื่องตั้งแยกกัน ไม่ sync ตัว key ลง git
- งานค้าง/ขั้นต่อไป: เปิด session ใหม่แล้วสั่งงานจริงโดยไม่ระบุโมเดล เพื่อพิสูจน์ว่า OC เลือก agent/โมเดลและอ่าน/บันทึกไฟล์นี้เอง · รอลุงพียืนยันประเภท Claude license (สมาชิก Pro/Max หรือ API key) ก่อนตั้งค่า Claude ให้

## 2026-12-14 — ต่อ Claude Pro (สมาชิก) เข้า OpenCode บน laptop
- งาน: ลุงพีมี license Claude แบบสมาชิก Pro (ไม่ใช่ API key) → login Claude Code ด้วยบัญชี claude.ai แล้ว /connect → Claude Agent สำเร็จ
- ผล: /models เห็นกลุ่ม claude-agent/... (opus, sonnet, fable, haiku และรุ่นย่อย) — ใช้โควตาสมาชิก Pro ไม่ใช่โมเดลฟรี
- มาตรฐานที่ต้องรักษา: agent ฟรี 4 ตัว (lungpee-fast/standard/deep/docs) ยังชี้โมเดลฟรีเหมือนเดิม · ค่าเริ่มต้นไม่เปลี่ยนเป็น Claude · ใช้ claude-agent เมื่อลุงพีเลือกเองหรือสั่งชัดเท่านั้น
- เทคนิค: server หา claude.exe ไม่เจอ → สร้าง hardlink ไว้ที่ %APPDATA%\npm\claude.exe (อยู่ใน PATH ของ server) + เติม PATH ผู้ใช้ไปโฟลเดอร์ native-binary ของ extension · ถ้า extension Claude Code อัปเดตเวอร์ชัน ต้องสร้าง hardlink ใหม่ชี้ไฟล์เวอร์ชันใหม่
- งานค้าง: home ยังไม่ได้ต่อ Claude (ต้อง login claude auth login ที่เครื่อง home เอง แล้ว /connect → Claude Agent)

## 2026-12-14 — วัดและจัดอันดับโมเดลฟรีที่เพิ่งตั้ง + ตัดตัวที่เรียกไม่ได้ออกจาก config
- งาน: จัดลำดับความสามารถโมเดลฟรีที่เพิ่งตั้งพร้อมกราฟ (วัดจริง ไม่เดาคะแนน) โดยใช้ Muse Ember ฟรี (งานโค้ด+วิเคราะห์ระดับกลาง เหมาะกับงานนี้)
- วิธีวัด: รอบหลัก 100 (ไทยเป๊ะ/คณิต/JSON/โค้ดรันเทสต์จริง/ตรรกะ) เพดานแรก 700 token มี 4 เคสว่างเพราะ reasoning ครบเพดานจึงยิงซ้ำเพดานสูงขึ้น · รอบยาก 60 (โค้ด merge_intervals รันเทสต์/ลดราคา+VAT/ไทยหลายเงื่อนไข) · DeepSeek ฟรีวัดผ่าน OpenCode CLI · ใช้เฉพาะช่องราคา 0
- ผล: เต็ม 160 จำนวน 5 ตัว (GPT-OSS 20B, DeepSeek Flash*, Muse Ember, Nemotron Lightning, Nemotron Ultra) เรียงในกลุ่มด้วยเวลามัธยฐานรวม · กลุ่ม 154 คือ Gemma 31B/Gemma 26B/GLM (พลาด JSON ปนข้อความ) · ทุกตัวรอบยากเต็ม 60 = เพดานการวัด กลุ่มนำแยกด้วยความถูกต้องไม่ได้
- กราฟ/รายงาน: F:\LocalAI\notify\free-model-benchmark-2026-12-14\report.html (+ chart-capability.svg, chart-latency.svg, report.md, summary.json, results-*.json)
- แก้ config ตามที่เจอระหว่างวัด: ตัด Nemotron Super/Laguna/Leanstral (Requesty) และ Qwen3 (Cloudflare) ออกจากกลุ่ม requesty-free/cf-workers-free ทั้ง laptop และ home เพราะ Laguna/Leanstral 404 ไม่มีให้บริการ, Qwen3 410 deprecated 2026-11-20, Super ไม่ยืนยันราคา 0 (แค็ตตาล็อกไม่ใช่ 0 และชื่อใน config ไม่โผล่ใน /models) · สำรอง opencode.json.bak-benchfix-20261214 · ตรวจแล้ว models เหลือกลุ่มละ 3 ตัวใช้ได้จริงทั้งสองเครื่อง (home รีสตาร์ท service ผ่านหน้าต่างดำให้ลุงพีเห็นแล้ว)
- มาตรฐานที่ต้องรักษา: ไม่เปลี่ยนการผูก agent เดิมจากผลชุดนี้ (lungpee-deep=Ultra, lungpee-docs=Gemma 31B ฯลฯ) เพราะชุดทดสอบง่ายและเพดานเต็ม · GPT-OSS มัธยฐานเร็วสุดแต่มีหางยาว (ตรรกะรอบหลัก 34.93 วิ) ให้ดูเฉลี่ย/สูงสุดประกอบเสมอ

## 2026-12-14 — ล็อก /models ให้โชว์เฉพาะฟรี (Desktop + Terminal ทั้ง laptop/home) + ตั้งค่าเริ่มต้น Muse Ember 1.1 ฟรี
- งาน: จัดการให้ตัวเลือก /models แสดงเฉพาะโมเดลฟรีตามกฎลุงพี ทั้ง OC Desktop และ Terminal สองเครื่อง · ค่าเริ่มต้นเป็น Muse Ember 1.1
- กลไกที่ใช้ (ตามคู่มือ OpenCode V2): policies provider.use deny * แล้ว allow เฉพาะ [opencode, openrouter, requesty-free, cf-workers-free, gw-openrouter, claude-agent, ollama, lmstudio] (โพลิซีระดับ provider อยู่เหนือ project config แก้ย้อนไม่ได้) + ซ่อนทีละโมเดลเสียเงินในช่อง openrouter ด้วย disabled:true (ตรวจราคาจาก models.dev ต้นทางแค็ตตาล็อก: ทั้งหมด 368 ตัว ฟรี 14 เสียเงิน 351 ไม่ชัด 3 โดนปิดหมด) + ตั้ง model ค่าเริ่มต้น = opencode/muse-ember-1.1-free
- ข้อยกเว้นตามที่ลุงพีเลือกเอง: claude-agent (Claude Pro) โชว์ต่อ · ollama/lmstudio (local ไม่มีค่า API) โชว์ต่อ · home ไม่มี claude-agent/lmstudio/gw-openrouter อยู่แล้วจึงไม่โผล่
- Fallback ที่ลุงพีสั่ง: ถ้า Muse Ember 1.1 ไม่ฟรีหรือใช้ไม่ได้ ห้ามสลับตัวเริ่มต้นเอง ให้ถามลุงพีก่อนทุกครั้ง
- ผลทดสอบจริง: laptop terminal models เหลือ 58 รายการ (opencode 11 ฟรี, openrouter 12 ฟรี, requesty-free 3, cf-workers-free 3, gw-openrouter 4, claude-agent 13, ollama 10, lmstudio 2) และ run ไม่ระบุโมเดลได้ build · muse-ember-1.1-free ตอบ OK · home (หน้าต่างดำ OCFreeCheck) เหลือ 32 รายการ (opencode 11, openrouter 12 ฟรี, requesty-free 3, cf-workers-free 3, ollama 3) และ default test ตอบ OK ด้วย muse-ember-1.1-free · Desktop ใช้แค็ตตาล็อกชุดเดียวกับ terminal (shared service)
- ข้อจำกัดที่ต้องรู้: โมเดลเสียเงินตัวใหม่ที่เข้าช่อง openrouter หลังวันนี้จะโผล่จนกว่าจะรันสคริปต์ซ้ำที่ F:\LocalAI\notify\oc-free-only\ (gen_paid_all.py แล้ว apply_free_only3.py + apply_unknown3.py) · ช่อง opencode ปัจจุบันฟรี  ทั้ง 11 ตัวแบบ provider-level ถ้าวันหลังมีตัวเสียเงินในช่องนี้ต้องตรวจและซ่อนเพิ่ม
- ไฟล์สำรอง config: opencode.json.bak-freeonly-20261214 ทั้งสองเครื่อง

## 2026-12-14 — วิเคราะห์ AI Bridge Launcher (aipass-auto-router v1.7.0) เรื่องการใช้ free API key
- งาน: วิเคราะห์ละเอียดตามคำขอลุงพี (อ่านอย่างเดียว ไม่ได้แก้โปรแกรม) · ตัว .bat บน OneDrive Desktop เป็นแค่ทางลัด 9 บรรทัดเปิด launchers/launcher_app.py (Tkinter) ที่ F:\enterprise\aipass-auto-router
- โครงสร้าง: 4 engine ในช่อง "ส่งผ่าน" คือ aipass (CDP คุม Brave เข้า de.aipass.net/chat ไม่มี API key, routing 5 class x 3 โมเดล + cooldown 15 นาที), kku (OpenAI-compatible REST ผ่าน scripts/kku_bridge.py), local-image (FLUX ในเครื่อง + แปลพรอมต์ผ่าน KKU/Ollama), gemini-image (Google genai SDK เป็นภาพอย่างเดียว) · รายการปุ่มซ้ายรัน .bat แต่ละตัวในคอนโซลตัวเอง
- การจัดการ key: เก็บใน User Environment เท่านั้น (KKU_API_KEY/GEMINI_API_KEY มีอยู่จริงในเครื่องนี้) โปรแกรมไม่เก็บ key ในไฟล์และโชว์สถานะมี/ไม่มีบนแถบบาร์
- ข้อสรุปเรื่อง free key: (ก) ใช้ได้ทันทีไม่แก้โค้ดผ่านช่อง kku เพราะ base_url อ่านจาก KKU_API_BASE ได้ สลับไปชี้ Requesty EU/Cloudflare Workers AI/OpenRouter ได้ (แต่ชื่อยังเป็น kku และทับของจริง) (ข) วิธีที่ถูกคือเพิ่ม engine ฟรีใหม่ใน launcher ใช้ env เดิมที่มีอยู่แล้ว (REQUESTY_API_KEY ฯลฯ) — ต้อง bump VERSION+CHANGELOG ตาม CLAUDE.md ของโปรแกรมนี้และรอลุงพีอนุมัติก่อนแก้ (ค) ฝั่ง aipass ใส่ API key ไม่ได้เลย และ gemini-image ใช้ key ได้แต่โมเดลภาพ free tier โควตา 0 ตามที่โค้ดระบุเอง
- งานค้าง: รอลุงพีเลือกว่าจะให้เพิ่มช่องฟรีแบบ (ข) หรือไม่ (วิเคราะห์เท่านั้นรอบนี้)

## 2026-12-14 — ตั้งกฎข้อมูล OC ต้องตรงกัน (Desktop/Terminal + laptop/home)
- งาน: ลุงพีสั่งว่า OC Desktop และ Terminal ทั้ง laptop และ home ต้องมีข้อมูลเท่ากันเหมือนกันทุกประการ ทั้งกฎลุงพี คลังความรู้ และอื่น ๆ ไม่ว่าจะทำงานใน session เดิมหรือเพิ่ม session ใหม่
- การตรวจสอบก่อนตั้งกฎ: Desktop กับ Terminal ในเครื่องเดียวกันใช้ opencode.json + background service + ฐาน session ชุดเดียวกันอยู่แล้ว (ไม่มี cli.json ทั้งสองเครื่อง) · SKILL.md และ oc-session-memory.md hash ตรงกันทั้งสองเครื่อง · lungpee-oc-rules.md เนื้อหาตรงกัน ต่างเฉพาะ LF/CRLF · config ตรงกันเชิงโครงสร้าง (model/agents/policies/providers กลุ่มฟรี) ยกเว้น path เฉพาะเครื่องและ gw-openrouter มีเฉพาะ laptop · pi-system repo HEAD ตรงกันทั้งสองเครื่อง (de2b4df) = คลังความรู้ Pi ตรงกัน · session ข้ามเครื่องไม่ซิงก์โดยโครงสร้าง (laptop 12, home 0)
- ทางเลือกที่ลุงพีเลือก: session แยกตามเครื่อง แต่ต่อเนื่องผ่านไฟล์ความจำ (ไม่ก๊อป DB ข้ามเครื่อง)
- กฎที่บันทึก: เพิ่มหัวข้อใน lungpee-oc-rules.md และข้อ 13 ใน SKILL.md หัวข้อ 4 — ข้ามเครื่องต้องตรงกันเรื่องกฎ (repo + pull + install-skills), opencode.json เชิงนโยบาย, คลังความรู้ (pull repo โปรแกรมให้ตรง HEAD), และ oc-session-memory.md ต้องคัดลอกไปอีกเครื่องทันทีทุกครั้งที่ append (ห้ามปล่อยไม่ตรงค้างไว้)
- ไฟล์ที่แก้+ผล: skills/lungpee/lungpee-oc-rules.md + skills/lungpee/SKILL.md commit 48cdd43e push แล้ว (เฉพาะ 2 ไฟล์ ไม่แตะไฟล์ค้างงานอื่น) · laptop install-skills แล้ว · home pull ได้ 48cdd43e + install-skills + findstr เจอหัวข้อใหม่ (หน้าต่างดำ OCSyncRules) · บล็อกนี้คัดลอกไป home ในรอบเดียวกัน
- ข้อต่างที่ตั้งใจและต้องรู้: path ไดรฟ์/MCP เฉพาะเครื่อง · gw-openrouter เฉพาะ laptop · โมเดล local ตามที่เครื่องมี (laptop Ollama 10/LM Studio 2, home Ollama 3) · Claude login เฉพาะ laptop · session ไม่ข้ามเครื่องโดยตรง ใช้ไฟล์ความจำนี้ต่อเนื่องแทน

## 2026-12-14 — จัดอันดับโมเดลฟรีสำหรับงานโค้ด + MCP (ASCS/ASCA/PI/Blender/YT)
- งาน: ลุงพีถามว่าใช้โมเดลตัวไหนเรียงลำดับสำหรับปรับปรุง/แก้โค้ด/สั่งงานผ่าน MCP ให้มีประสิทธิภาพสูงสุดในโปรแกรมหลัก (วิเคราะห์+วัดเพิ่ม ไม่ได้แก้ config)
- วัดเพิ่มรอบนี้: tool-call พื้นฐาน 3 ข้อ x 7 โมเดล API (เลือกเครื่องมือถูก+argument ตรง+รู้จักไม่เรียกเครื่องมือ) ทุกตัว 60/60 ยกเว้น Ultra ติด 429 rate-limit 1 ครั้ง (ไม่ใช่ตอบผิด) · agentic ผ่าน terminal: DeepSeek และ Muse อ่านไฟล์จริงแล้วตอบบรรทัดแรกถูกต้องทั้งคู่ (DeepSeek 4.5 วิ ตรงฟอร์แมตเป๊ะ, Muse 3.7 วิ มีเกริ่นนำเล็กน้อย) · ผลเก็บที่ free-model-benchmark-2026-12-14/results-toolcall.json
- อันดับประสิทธิภาพรวม (รวมคะแนนรอบก่อน 160 + ความสม่ำเสมอเวลา + โควตา): 1 DeepSeek Flash (opencode) 2 Muse Ember 3 GPT-OSS (CF) 4 Nemotron Lightning (Requesty) 5 Nemotron Ultra (เจาะงานยาก ช้า/เสี่ยง 429) 6 Gemma 31B (เอกสาร/ไทย) 7 GLM Flash (CF สำรอง) 8 Gemma 26B (CF สำรอง)
- การผูก agent เดิมยังตรงอันดับนี้ (fast=DeepSeek, standard=Muse, deep=Ultra, docs=Gemma) ไม่ต้องสลับ · ช่อง opencode ยั่งยืนสุดสำหรับวนรอบ MCP ยาวเพราะไม่ชนโควตา Requesty 200/วันและ CF Neurons/วัน

## 2026-12-14 — เพิ่มกฎ: เลือก Variant ให้ด้วยทุกครั้งที่เลือกโมเดล
- งาน: ลุงพีสั่งเพิ่มในกฎ ตอนรับ Prompt เพื่อเลือกโมเดล ให้เลือก Variant ให้ด้วย
- ไฟล์ที่แก้: skills/lungpee/lungpee-oc-rules.md (ข้อ 6 ในหัวข้อพิจารณาจาก prompt) + skills/lungpee/SKILL.md (ข้อ 4.12) commit 5b74cc83 push แล้ว (เฉพาะ 2 ไฟล์)
- เนื้อหากฎ: งานเล็ก/ค้นหา -> variant ต่ำสุด · โค้ดทั่วไป -> ค่าเริ่มต้นหรือ medium · วิเคราะห์ลึก/โค้ดยาก/วางแผนหลายขั้น -> high (max เฉพาะจำเป็น) · ต้องบอกโมเดล+variant ตั้งแต่ข้อความแรกของงาน · เช็กชื่อ variant จริงจาก tools.opencode.models ห้ามเดา · root model ใน config เก็บ variant ไม่ได้ เลือกต่อ session/agent/run · variant สูงกินเวลา+โควตา ห้ามใช้ max พร่ำเพรื่อในวงรอบ MCP ยาว
- ผลทดสอบ: วัด variant จริงด้วย CLI (โจทย์หารเศษเฉลย 128 ทุกตัวถูก) Muse minimal 2.7 วิ vs max 3.7 วิ, DeepSeek low 9.3 วิ vs max 19.1 วิ · รายการ variant ที่มีจริง: Muse minimal-low-medium-high-xhigh-max, DeepSeek low-high-max, Ultra ต่างตามช่องทาง, GPT-OSS low-high, Gemma none/thinking
- ซิงก์: laptop install-skills แล้ว · home pull ได้ 5b74cc83 + install-skills ผ่านหน้าต่างดำ OCSyncRules · บล็อกนี้คัดลอกไป home ในรอบเดียวกัน
- งานค้างต่อ: ลุงพีสมัคร NVIDIA API (build.nvidia.com) — รอตั้ง NVIDIA_API_KEY ที่ laptop แล้วค่อยคัดโมเดลฟรีและเพิ่ม provider ทั้งสองเครื่อง (ห้ามส่ง key ผ่านแชท)

## 2026-12-15 — สร้าง/ปรับปรุง RAG ASCS ให้ OpenCode + piBot คลังเดียวกัน (0.268.1)
- งาน: ลุงพีสั่งสร้าง/ปรับปรุง RAG ของ OpenCode (Desktop+Terminal) และ piBot, คัดลอกคลัง piBot มาเน้นมาตรฐาน, ให้ทั้งคู่เรียนรู้โปรแกรมครบทุกเมนู/ปุ่ม/คีย์ลัด, สรุปประโยคสั่งงานผ่าน MCP ที่ไม่ตรงชื่อในโปรแกรมเก็บในคลังทั้งสองฝั่ง, วิเคราะห์ความเป็นไปได้ให้ piBot ออกแบบแทนผ่าน MCP
- โมเดล/agent: session ปัจจุบัน Muse Ember 1.1 ฟรี (งานโค้ดทั่วไป-ซับซ้อนปานกลาง) เหมาะกับงานคลัง+วิเคราะห์ ไม่สลับโมเดล
- ไฟล์ที่สร้าง (piBot): design-auto\docs\knowledge\30-ui-inventory.md (ผังหน้าจอครบจาก menu.ts/i18n/keydown จริง) · 31-mcp-work-phrases.md (ประโยคจริงแปลงเป็นชื่อในโปรแกรม + กับดัก presenter) · 32-standards.md (เกณฑ์ตรวจ วสท./การไฟฟ้า/ใบอนุญาต/แบต/optimizer) → kb:build ได้ 465 ท่อน (+21, เวกเตอร์ bge-m3 ฝังใหม่ครบ) · bump patch 0.268.1
- ไฟล์ที่สร้าง (OpenCode): F:\LocalAI\skills\ascs-rag\ (ascs-rag.md ดัชนี+กติกา+กับดักพิสูจน์แล้ว, standards.md, ui-inventory.md, mcp-phrases.md คัดลอกจาก piBot, pibot-parity-analysis.md) + เพิ่ม instructions ใน opencode.json (สำรอง .bak-rag-20261215)
- ผลทดสอบ: kb-check ผ่าน 33 ไฟล์ · typecheck ผ่าน · test 2520 ผ่าน (1 skipped file) · build ผ่าน · commit design-auto ae9b26f + push แล้ว (เฉพาะ 6 ไฟล์งานนี้ ไม่รวมไฟล์ dirty เดิม)
- บทวิเคราะห์สรุป: piBot ทำแทน MCP ได้มากเพราะอยู่ในหน้าเดียวกันเรียก dispatch ชุดเดียวกัน (menu.run/form.fill/object ops/standards.fix มีแล้ว) เหลือเติม 5 เฟส: ถ่ายภาพมุมมาตรฐาน, จัดระยะอุปกรณ์ตามมาตรฐาน, เลือกระนาบตามทิศ, วาด/วางด้วยพิกัด (ต้องยืนยันก่อน), วงจรแก้ผลตรวจแบบเสนอให้เลือก — ผลคือลดขั้นสลับจอเหลือหน้าโปรแกรมเดียว เหลือสลับเฉพาะเลือกไฟล์
- มาตรฐาน/ข้อตกลงที่ต้องรักษา: ตอบเรื่องโปรแกรมจากคลังก่อนเสมอ ห้ามแต่งชื่อปุ่ม/ตัวเลข · คลังสองฝั่งต้องตรงกัน (แก้ต้นฉบับ docs/knowledge แล้วคัดลอกไป skills/ascs-rag + kb:build ทุกครั้ง) · ห้ามใส่ชื่อลูกค้า/ราคา/พิกัดในคลัง (kb-check กันอยู่)
- งานค้าง: (ก) ปล่อยรุ่น 0.268.1 ขึ้นเว็บ/ตัวติดตั้งตามขั้นตอน 3.1 ของโปรแกรม (รอบนี้ commit+push เฉพาะ design-auto ยังไม่ deploy) (ข) ซิงก์ ascs-rag + memory ไป home (C:\LocalAI\skills\ascs-rag + instructions ฝั่ง home) (ค) เฟสเพิ่มความสามารถ piBot ตามแผนใน pibot-parity-analysis.md รอลุงพีเลือกเฟสแรก

## 2026-12-15 — ลงมือ 5 เฟสให้ piBot ออกแบบเอง (0.268.2–0.268.6) + กฎ path เต็ม
- งาน: ลุงพีอนุญาตเริ่ม 5 เฟส (เลือกโมเดลตามกฎ: เฟส 0–3,5 และลงมือเฟส 4 ใช้ Ember ฟรี session นี้ · สำรวจโค้ดเฟส 1–4 ใช้ subagent explore ช่วยแผนที่โค้ด) + ตั้งกฎสรุปงานต้องพิมพ์ path เต็มและเปิดตำแหน่งไฟล์ด้วย PeeXlorer ทุกครั้ง
- เฟส 1 ถ่ายภาพมุมมาตรฐาน: เพิ่ม view.shot (top/iso/equipment/current, appx) + view.toggle ระบุสถานะ (labels/xray/roof/mount) ปิดป้าย/หลังคาทึบชั่วคราวแล้วคืนค่าสวิตช์เดิม · commit 6fff9f8 (0.268.2)
- เฟส 2 จัดระยะอุปกรณ์: โมเดล src/model/equipSpacing.ts (ขยับตามแนวผนัง ช่องว่างตู้ตั้งพื้น 0.40 ม. แขวน 0.25 ม.) + equipment.spacing เดินสายใหม่ตรวจซ้ำ · commit 0db0c12 (0.268.3)
- เฟส 3 วางเฉพาะทิศ: planeIdsByAzimuth ใน place.ts + azimuths ใน panels.place + intent แปลงทิศเป็น azimuth · commit c0fb613 (0.268.4)
- เฟส 4 พิกัดจากประโยค: parseRingCoords + กันรูปไขว้/พิกัดภูมิศาสตร์ → building.footprint.set (ลงทะเบียน actions แล้ว) + equipment.add at · commit 7be9cbe (0.268.5)
- เฟส 5 เสนอทางแก้: standardsFix เพิ่มขั้น routeCable (แก้ขนาดสายรายวงจรเกินพิกัด วนตรวจย้อนเอง) + standards.propose อ่านอย่างเดียว แสดงข้อไม่ผ่านพร้อมทางแก้ของโปรแกรม · commit 240085d (0.268.6)
- คลัง: เพิ่มหัวข้อสั่ง piBot 5 เฟสใน docs/knowledge/31 → kb:build 466 ท่อน (0.268.6+2886dce3) commit 56e41e1 · สำเนาฝั่ง OpenCode อัปเดต commit f5241b03 · กฎ path เต็มใน lungpee-oc-rules.md ข้อ 6 + SKILL.md ข้อ 10 commit f27ba503
- ผลทดสอบทุกเฟส: typecheck ผ่าน · test ทั้งชุดผ่านทุกเฟส (จบเฟส 5: 2530 passed, 6 skipped) · build ผ่านทุกเฟส · เทสต์ใหม่ router/equipSpacing/planeAzimuth/piBotJobs
- มาตรฐานที่ต้องรักษา: piBot แก้ข้อมูลผ่านการ์ด+ย้อนเสมอ (โหมดถามก่อนเป็นค่าเริ่มต้น) · ไม่เดาค่าที่ไม่มีที่มาจากโปรแกรม/ดาต้าชีท · สวิตช์มุมมองต้องระบุสถานะห้ามสลับมั่ว (ระวังกับดัก "เปิดป้าย" มี "ปิดป้าย" เป็นอักษรย่อย) · สรุปงานถึงไฟล์ต้องพิมพ์ path เต็มและเปิด PeeXlorer ทุกครั้ง
- งานค้าง: (ก) deploy 0.268.6 ขึ้นเว็บ asc + ตัวติดตั้ง + OCBridge + RAR + PROGRAMS.md ตามข้อ 3.1 (ยังไม่ทำรอบนี้) (ข) ซิงก์ home ให้ครบ: ไฟล์ ascs-rag 5 ไฟล์ไปถึง C:\LocalAI\skills\ascs-rag แล้ว (ตรวจ dir เห็นครบ) เหลือลงทะเบียน instructions ใน opencode.json ฝั่ง home + คัดลอกไฟล์อัปเดต (mcp-phrases, parity, กฎ lungpee) + memory ก้อนนี้ (ค) ทดลองสั่ง piBot 5 เฟสกับงานจริงในโปรแกรมเปิดอยู่เพื่อยืนยัน UX การ์ด (เทสต์หน่วยผ่านแล้ว ยังไม่ได้ลองกดจริงในหน้าจอ)

## 2026-12-15 — กฎนำเสนอซูม/ขยายหน้าจอ/ปิดป้าย + จัดสายโรงงาน (0.268.7) + skill เดินสาย
- กฎที่ลุงพีสั่งและบันทึกแล้ว: โหมดนำเสนอต้อง focus ซูมเข้าจุดทำงานทุกขั้น · ก่อนคลิกปุ่มเล็กให้ขยายหน้าจอโปรแกรม+หน้าต่าง Windows แล้วคืนค่าเดิมเมื่อจบขั้น/งาน · ปิดป้ายกำกับเมื่อจบงานและก่อนแคปภาพทุกครั้ง (ไฟล์ F:\LocalAI\skills\lungpee\lungpee-oc-rules.md หัวข้อโหมดนำเสนอ + SKILL.md + ascs-rag.md + คลัง piBot 31) commit skills 7b93868b/74842279, design-auto 3ecb4d4/8cf4c92
- โปรแกรม 0.268.7: รางเคเบิล tray แสดงรางใน 3D + เข้า BOM พร้อมจุดรองรับทุก 1.5 ม. รวมจุดหักเลี้ยว (D06/D07) + ส่ง usableAreaMm2 (หน้ากว้างราง×100) ให้เครื่องตรวจบรรจุราง (engine commit b2ed9d7 ใน solar-project-complete, งานเดิมใน intake.ts ที่ค้างอยู่กู้คืนครบ 2 บรรทัดเท่าเดิม) · test 2530 ผ่าน
- งานโรงงาน: จัดสาย DC เป็นท่อ 32 มม. CV (OD 8.5 ค่าตั้งต้นตารางโปรแกรม รอยืนยัน datasheet จริง) · สายกราวด์หลัก 50 ตร.มม. ท่อ 32 · AC อาคาร 1 ใช้รางร่วม 300 มม. 4 วงจร สาย CV · AC โรงรถรางร่วม 300 มม. 2 วงจร · สัญญาณ CT ท่อแยก · OCD-B เป็น MCCB+GF และเปิด EXL ตามมาตรฐานในโปรแกรม (ทั้ง CV และ mccbGf มีในโปรแกรมอยู่แล้ว ไม่ได้แต่งใหม่) · ผลตรวจ FAIL 1 (หม้อแปลงนอกเขต รอลุงพีย้ายเอง) WARN 9 (รูปหลังคา 4 + ข้อมูลตู้ SMDB 3 + หม้อแปลงสูง/ระยะร่นเขต 2)
- skill ใหม่: F:\LocalAI\skills\ascs-cable-routing\SKILL.md (ขั้นตอนจัดสาย/ราง/ท่อ/กราวด์ + กับดักพิสูจน์แล้ว)
- งานค้าง: deploy 0.268.7 ขึ้นเว็บ/ตัวติดตั้งตามข้อ 3.1 · ทดลอง piBot 5 เฟสกับงานจริง · ข้อเตือนที่เหลือรอข้อมูลหน้างาน (กระแสลัดวงจร/ความร้อนตู้/รูปหลังคาจริง/ระยะร่นเขต)

## 2026-12-15 — กฎนำเสนอขยายหน้าจอ + จุดต่อสายตามบริบท (0.269.0) + มาตรฐานจากไฟล์อ้างอิงของลุงพี
- กฎใหม่ที่ลุงพีสั่งและบันทึกครบทุกชุด: โหมดนำเสนอต้อง focus ซูมเข้าจุดทำงานทุกขั้น · ก่อนคลิกปุ่มเล็กให้ขยายหน้าจอโปรแกรมและหน้าต่าง Windows แล้วคืนค่าเดิมเมื่อจบขั้น/งาน · ปิดป้ายกำกับเมื่อจบงานและก่อนแคปภาพทุกครั้ง (lungpee-oc-rules.md หัวข้อโหมดนำเสนอ + SKILL.md + ascs-rag.md + คลัง piBot 31)
- มาตรฐานจากไฟล์ที่ลุงพีให้ (โฟลเดอร์ pee_architec_sample เสา หม้อแปลง ลูกถ้วย แรดเดอร์): บันทึกเป็นคลัง docs/knowledge/34-pole-transformer-ladder-std.md (22/33kV แพลตฟอร์ม กฟภ.2728 · ระยะหม้อแปลง กฟน. กรณี 1-3 (0.9ม./6ม./แผงกั้น/0.65ม.) · NEC/AS2067 · แคตตาลอกราง LS0/LE0/LT0/LC0 รัศมีโค้ง R300 ขั้นบันได 300มม.) + สำเนา ascs-rag + skill ascs-cable-routing เพิ่มหัวข้อมาตรฐาน · kb 474 ท่อน commit e4a684d
- โปรแกรม 0.269.0 (commit 5b45f2c + แก้เทสต์ fb04baf): จุดต่อสาย route.accessory (spool นั่งลูกถ้วยแร็คเสา+snap z ลูกถ้วยใกล้สุด · gooseneck สร้างอุปกรณ์ใหม่ชนิด gooseneck ภาพโค้งคอห่าน+แผ่นหลังเข้า BOM D08 · ladder/tray เปลี่ยน containment) · ลากจุดสายใกล้เสา/ผนัง/โครงสร้างแล้ว piBot ถามผ่านการ์ด note พร้อมปุ่มตามบริบท (maybePromptAccessory ใน app.ts) · สายพาดเสาแสดงผลนั่งบนลูกถ้วยแร็คจริง (dpts snap ใน ModelLayer)
- งานโรงงาน: เดิน SMDB→MDB เกาะเสาทุกต้น (ลงเสาต้นแรกตามแนวเสา) · สายเมนหม้อแปลงลงข้างหม้อแปลงไม่ลอยขึ้นกลางอากาศ · สัญญาณ CT ขึ้นเสาตามแนวเสา · ใส่หัวงูเห่าที่จุดสายออกจากผนังอาคาร 1 + จับสาย 2 เส้นเข้าลูกถ้วยแร็คเสาต้นแรก · ผลตรวจ FAIL1 (หม้อแปลงนอกเขต รอลุงพีย้าย) WARN10 (รูปหลังคา4+ข้อมูลตู้3+แรงดันตกตามตาราง INV2 3.06% (สูตรผ่าน 1.94%)+หม้อแปลงสูง/ระยะร่น2)
- กับดักที่เจอ: สาย AC ใช้ acCableSqmm ของอินเวอร์เตอร์นำก่อนขนาดในเส้นทางเสมอ · เทสต์ i18n ลาวหลุดเพราะอักขระไทยปนในคำแปลลาวที่พิมพ์เอง (ี/้/ย/ร/ง ต้องเป็น ີ/້/ຍ/ຣ/ງ ของลาว) · หน้าต่างที่เปิดอยู่เป็นโค้ดเก่าต้องรีโหลดด้วย ?open=ไฟล์ส่งออก+&v= ป้องกันแคช ไม่งั้นคำสั่งใหม่ไม่รู้จัก
- งานค้าง: deploy 0.269.0 ขึ้นเว็บ/ตัวติดตั้ง · ทดลองลากสายจริงให้เห็นการ์ดถามจุดต่อบนหน้าจอ (โค้ด+เทสต์ผ่านแล้ว ยังไม่ได้ลองลากจริงกับผู้ใช้)

## 2026-12-15 — เพิ่ม NVIDIA NIM (nvidia-free) เข้า OC ทั้งสองเครื่อง เสร็จสมบูรณ์
- งาน: ลุงพีสมัคร NVIDIA API (build.nvidia.com) ตั้ง NVIDIA_API_KEY เองที่ laptop แล้วสั่งเช็กตัวฟรีและเอาเข้า OC Desktop+Terminal ทั้ง laptop/home
- ผลทดสอบ API ตรง: GET /models ได้ 33 ตัว · chat ใช้ได้จริง 11 ตัว (Ultra, Lightning, GLM-5.3 Flash, Mistral Large 4, MiniMax M3.1 Flash, Laguna XS 2.1, Nemotron Nano Omni Reasoning, Nemotron Super VL, Step-5 Preview, Inkling 2 Mini/Small) · ใช้ไม่ได้: Gemma 3 (404 ไม่มีฟังก์ชันในบัญชี), Kimi K3.1 Pro (503 overloaded), Bolt (400 degraded) · ตัดตัว embed/detector/safety ทิ้ง
- ไฟล์ที่แก้: opencode.json ทั้งสองเครื่อง เพิ่ม provider nvidia-free (baseURL integrate.api.nvidia.com/v1, apiKey {env:NVIDIA_API_KEY}, 11 โมเดลป้าย :free) + policies allow nvidia-free · สำรอง .bak-nvidia-20261214
- env: laptop ตั้งโดยลุงพีเอง · home ถ่ายไฟล์ชั่วคราวเครื่องต่อเครื่องแล้วลบไฟล์ทิ้ง · ทั้งสองเครื่องต้อง restart service ด้วย env ใหม่ (laptop: service set env + restart · home: หน้าต่างดำ OCNvidiaFix ทำแบบเดียวกัน) ไม่งั้นได้ 401
- ผลทดสอบ OC: laptop run nvidia-free/laguna ตอบ OK · home run nvidia-free/laguna ตอบ OK (หน้าต่างดำปิดแล้ว Status Ready) · /models เห็น nvidia-free 11 ตัวทั้งสองเครื่อง
- โมเดลช้าระวัง: GLM-5.3 Flash / Step-5 / Inkling Small เคยตอบช้า 39-47 วิ ในรอบทดสอบครั้งเดียว ให้ดูเวลาจริงตอนใช้
- งานวิจัยรอบต่อมา (ยังไม่ทำ): Groq (ฟรีถาวร ไม่มีบัตร), Gemini free tier (มี key อยู่แล้วแต่ข้อมูลอาจถูกใช้ปรับปรุงผลิตภัณฑ์), SambaNova (20 ครั้ง/วัน) — รายละเอียดในแชท 14-15 ธ.ค.

## 2026-12-15 — แก้ภาษาไทยในหน้าต่างดำ home (สี่เหลี่ยม) ให้อ่านได้
- อาการ: หน้าต่างดำที่ home แสดงไทยเป็นสี่เหลี่ยม/เพี้ยน ไล่เจอ 3 สาเหตุซ้อนกัน: (1) codepage ต้องเป็น 65001 + OutputEncoding UTF-8 (2) ฟอนต์ Console ไม่มีอักษรไทย ต้องตั้ง Tahoma — SetCurrentConsoleFontEx ต้องส่งโครงสร้างแบบ Unicode ให้ cbSize=84 (แบบ ANSI จะได้ 52 แล้ว Windows ปฏิเสธ error 87) และตั้งค่าเริ่มต้นถาวรที่ HKCU\Console\%Startup = Tahoma (3) ไฟล์ .ps1 ที่มีไทยต้องเป็น UTF-8 แบบมี BOM ไม่งั้น PowerShell 5.1 อ่านไทยในสคริปต์เพี้ยนตั้งแต่ต้นทาง
- ผล: ลุงพียืนยันทางภาพหน้าจอว่าอ่านไทยได้แล้ว (ระยะห่างตัวอักษรกว้างเพราะ Tahoma เป็นฟอนต์สัดส่วน แต่เนื้อหาถูกต้อง) · สคริปต์หน้าต่างดำทุกตัวที่ home อัปเดตแล้ว (oc-sync-rules, oc-nvidia-fix, oc-nvidia-home, oc-check-free) มี chcp 65001 + ฟอนต์ Tahoma + BOM
- กฎที่บันทึก: เพิ่มเงื่อนไขฟอนต์ Tahoma และ BOM ใน lungpee-oc-rules.md ข้อ 6 (ปิดหน้าต่างดำ) + SKILL.md ข้อ 4.10 commit 06645b9d push แล้ว · home pull ได้ถึง commit นี้ + install-skills · หน้าต่างทดสอบ OCThaiTest2 ปิดแล้ว Status Ready

## 2026-12-15 — PeeXlorer v1.4.2–1.5.2 (ถังรีไซเคิล, ปุ่มบน/เมนู, เต็มจอ, ป้ายดำข้อผิดพลาด)
- งาน/โปรเจกต์: โปรแกรมจัดการไฟล์ส่วนตัว PeeXlorer (ไฟล์เดี่ยว + เซิร์ฟเวอร์ท้องถิ่น Node 127.0.0.1:18765, ไม่เผยแพร่) ที่ F:\LocalAI\aiSolar\
- สรุป prompt: ลุงพีสั่งแก้ต่อเนื่องหลายรอบ — ถังรีไซเคิลแบบ Explorer, คลิก.tree/บาน active, รูปย่อภาพ/คลิป, เมนูคลิกขวา Win11, โฟลเดอร์หลักต้นไม้, บันทึกกฎเปิดที่อยู่ไฟล์ด้วย PeeXlorer (แทน explorer.exe), หน้าต่างเดียว+ปิดเซิร์ฟเวอร์ตาม, เปิดเต็มจอ, ตรวจปุ่มบน+เมนูให้ทำงานจริง, ช่องที่อยู่ช่องเดียวยาว, Details pane ค่าเริ่มต้น, ป้ายดำข้อผิดพลาด
- โมเดล/agent: session ปัจจุบัน Muse Ember 1.1 Free (เหมาะงานโค้ดทั่วไปค่าเริ่มต้นตามกฎข้อ 11) ไม่ได้เปลี่ยนโมเดล
- มาตรฐาน/ข้อตกลงที่ต้องรักษา: (1) เปิดที่อยู่ไฟล์ด้วย PeeXlorer เสมอผ่าน open-with-peexlorer.ps1 ห้าม explorer.exe /select เว้นแต่ PeeXlorer เปิดไม่สำเร็จและต้องบอกเหตุผล (บันทึกใน SKILL.md §4 ข้อ 10 + lungpee-oc-rules.md แล้ว install-skills) (2) คลิกแถบสีหัวบาน = บานนั้น active ทันที (3) ค่าเริ่มต้นทุกหน้าต่าง: มุมมอง Details, ไม่มี Details pane (เมนู Details pane ยังอยู่ เลือกเปิดได้) (4) เปิดโปรแกรมต้องเต็มจอหน้าต่างเดียว ปิดหน้าต่างสุดท้ายแล้วเซิร์ฟเวอร์ปิดตามอัตโนมัติ ห้ามค้างหน้าต่างดำ (5) ข้อผิดพลาดต้องเห็นบนป้ายดำค้างจอพร้อมปุ่มลองใหม่/คัดลอก/บันทึก (6) ช่องที่อยู่ช่องเดียวยาว คลิกเลือกทั้งเส้น คัดลอก/วางได้
- ไฟล์ที่แก้: F:\LocalAI\aiSolar\PeeXlorer.html, PeeXlorer-server.js, PeeXlorer-sw.js, PeeXlorer-launch.ps1, PeeXlorer.bat, open-with-peexlorer.ps1, make_PeeXlorer_shortcut.ps1, PeeXlorer_VERSION.json, CHANGELOG.md, icon-192/512.png, PeeXlorer.ico, PeeXlorer.webmanifest; ทะเบียน F:\LocalAI\PROGRAMS.md; กฎ F:\LocalAI\skills\lungpee\SKILL.md + lungpee-oc-rules.md (รัน install-skills.ps1 แล้ว)
- ผลทดสอบ: API ถังรีไซเคิลครบวงจร (ลบลงถัง→เห็นชื่อเดิม→Restore→ลบถาวร→ล้างถังจำลอง), รูปย่อภาพ/วิดีโอ JPEG, ค้นหาไฟล์รวมโฟลเดอร์ย่อย, ZIP/RAR/Pin Start, วงจรหน้าต่างเดียว+ปิดเซิร์ฟเวอร์ตาม, เปิดเต็มจอ (--start-maximized), ภาพหน้าจอจริงยืนยันป้ายดำข้อผิดพลาด/ช่องที่อยู่ช่องเดียว/ค่าเริ่มต้นไม่มี Details pane
- เวอร์ชัน/commit: ล่าสุด PeeXlorer 1.5.2 commit e6a3c49 (aisolar2) + 7702f91c (aiSolar/PROGRAMS.md) push แล้ว
- งานค้าง/ขั้นต่อไป: ไม่มีค้างในรอบนี้ · ไฟล์ความจำนี้ต้องคัดลอกไป home (C:\LocalAI\notify\) ในรอบที่เข้าถึง home ได้ — รอบนี้ยังไม่ได้คัดลอกข้ามเครื่อง

## 2026-12-15 (ต่อ) — PeeXlorer 1.5.3 แก้เซิร์ฟเวอร์ปิดตัวเองพลาด
- อาการที่ลุงพีแจ้ง: ข้อความ "อ่านโฟลเดอร์ย่อยไม่ได้: ติดต่อเซิร์ฟเวอร์ท้องถิ่นไม่ได้" — ตรวจพบเซิร์ฟเวอร์และหน้าต่างโปรแกรมไม่อยู่แล้ว สาเหตุหลัก: heartbeat ของหน้าต่างเบื้องหลังถูกเบราว์เซอร์หน่วงเกิน 30 วิ เซิร์ฟเวอร์ลบ session หมดและปิดตัวเอง (auto-exit เดิมรอแค่ 10–30 วิ)
- แก้: session expiry 120 วิ + นับ lastActivity จากทุก API request (ปิดทันทีเฉพาะเมื่อปิดหน้าต่างจริงผ่าน bye) · หน้าโปรแกรม beat ทันทีเมื่อกลับมาเห็นหน้าต่าง (visibilitychange) · หลังสตาร์ทเซิร์ฟเวอร์รอ 4 วิให้หน้าต่างเดิม reconnect ก่อนค่อยเปิดหน้าต่างใหม่ · ป้ายดำของโฟลเดอร์ย่อยมีปุ่มลองใหม่โหลดซ้ำ
- ทดสอบ: เปิดผ่าน Desktop shortcut 1 หน้าต่าง/1 เซิร์ฟเวอร์, รอ idle 35 วิเซิร์ฟเวอร์ยังอยู่ clients=1, ตัวช่วยเปิดไฟล์ใช้หน้าต่างเดิม clients คงที่ 1
- เวอร์ชัน: PeeXlorer 1.5.3 commit 34cba48 (aisolar2) + 84d4fee6 (aiSolar/PROGRAMS) push แล้ว · ไฟล์หลัก F:\LocalAI\aiSolar\PeeXlorer.html, F:\LocalAI\aiSolar\PeeXlorer-server.js, F:\LocalAI\aiSolar\PeeXlorer-launch.ps1

## 2026-12-15 — Groq: env ตั้งแล้ว แต่ใช้ใน OC ไม่ได้เพราะเพดาน TPM 8,000
- งาน: ลุงพีสมัคร Groq (console.groq.com) และตั้ง GROQ_API_KEY แล้ว (len 56) สั่งเอาเข้า OC
- ผลทดสอบตรง: GET /models ใช้ได้ (ต้องแนบ User-Agent แบบเบราว์เซอร์ ไม่งั้น Cloudflare ตอบ 403 error 1010) · chat ใช้ได้จริงและเร็วมาก 0.2-0.4 วิ: gpt-oss-120b, gpt-oss-20b, qwen3.8-27b, allam-2-7b · Orpheus (TTS) ต้องกดยอมรับเงื่อนไขก่อน
- ข้อจำกัดชี้ขาด: ลองผ่าน OC ทั้ง agent หลักและ lungpee-fast แล้วโดน TPM ทันที — โควตาฟรีคือ 8,000 tokens/นาที แต่บริบทขั้นต่ำที่ OC ส่งคือ ~14,000 tokens (system prompt + instructions + โครงสร้างเครื่องมือ MCP) จึงใช้เป็นโมเดลใน OC ไม่ได้ทุกกรณี · เพิ่ม provider groq-free แล้วถอนออกทันที (คืน config จาก .bak-groq-20261214) /models จึงไม่มี groq-free
- env GROQ_API_KEY ยังอยู่บน laptop (home ไม่ได้ตั้ง) ไว้ใช้ช่องทางอื่นที่ส่งบริบทเล็ก (เช่น bridge แบบสคริปต์) · ถ้าอัปเกรด Dev Tier (เสียเงิน) TPM จะสูงขึ้นจึงค่อยพิจารณาใหม่

## 2026-12-15 — เปิด OpenSSH Server ที่ laptop ให้ Home เปิด tunnel เห็น session ของ laptop (OC-LaptopTunnel ติดแล้ว)
- งาน: ทำขั้นเตรียมฝั่ง laptop ตามคู่มือ `C:\LocalAI\tools\opencode\README-OC-LAPTOP-TUNNEL.md` บน home แล้วแจ้ง home ต่อทันที (ลุงพีสั่ง "แจ้งโฮมด้วย")
- โมเดล/agent: Muse Ember 1.1 ฟรี variant ค่าเริ่มต้น (งานตั้งค่าระบบทั่วไป) · หมายเหตุ: เทสต์ `opencode run` โมเดลเริ่มต้นที่ home รอบก่อนถูกยกเลิกเพราะเซิร์ฟเวอร์รีสตาร์ท — ครอบคลุมแล้วโดยบล็อก free-only (home default test ตอบ OK ด้วย muse-ember-1.1-free)
- ผลติดตั้ง laptop: DISM Add-WindowsCapability ล้มเหลว (source files could not be found หลังดาวน์โหลด 267MB ที่ 07:45) จึงใช้ OpenSSH แบบพกพา Win32-OpenSSH 10.0.0.0p2 (zip SHA256 23F50F34...43ABA5) ติดตั้งที่ `C:\Program Files\OpenSSH-Win64` — sshd Running/Automatic · ไฟร์วอลล์ "OpenSSH Server (Tailscale)" อนุญาตเฉพาะเครือข่าย 100.64.0.0/10 · กุญแจสาธารณะจาก home อยู่ใน `C:\ProgramData\ssh\administrators_authorized_keys` (บัญชี Lenovo เป็นแอดมิน) · สคริปต์ติดตั้ง `F:\LocalAI\tools\setup-laptop-oc-ssh.ps1` + log คู่กัน
- กุญแจ: สร้างที่ home `C:\Users\goodb\.ssh\id_ed25519_laptop` (ลายนิ้วมือ SHA256:YuKj…OEg8) · สำเนาสาธารณะฝั่ง laptop `F:\LocalAI\tools\home-laptop.pub`
- ไฟล์ที่แก้ฝั่ง home: `C:\LocalAI\tools\opencode\connect-laptop-oc.ps1` (ผู้ใช้เป็น `lenovo` ไม่ใช่ peerapong เพราะ laptop ไม่มีบัญชี peerapong + ระบุ `-i` กุญแจตัวนี้/`IdentitiesOnly`/`StrictHostKeyChecking=accept-new`; สำรอง .bak-20261215-073430, .bak-20261215-075054) · `C:\LocalAI\tools\opencode\README-OC-LAPTOP-TUNNEL.md` (สำรอง .bak-20261215-073646)
- ผลทดสอบจริง: เปิด tunnel ผ่านเซสชัน SSH แล้วตายตามเซสชัน (ข้อค้นพบ: ต้องเปิดผ่านงานตั้งเวลาเท่านั้น) → รันงาน `OC-LaptopTunnel` ที่ home ได้ log "OK: tunnel up" 07:55:38 (ssh pid 8828) · เซสชัน SSH ใหม่ยังเชื่อมพอร์ต 28895 ได้ · HTTP ที่ home `http://127.0.0.1:28895/` ตอบ 200 (หน้า OpenCode ของ laptop) · งานกลับสถานะ Ready · บล็อกนี้คัดลอกไป home ในรอบเดียวกัน + ไฟล์แจ้ง `C:\LocalAI\notify\oc-laptop-ssh-ready.md`
- งานค้าง/ขั้นต่อไปที่เครื่อง home: เชื่อมแอป OpenCode ฝั่ง home ไปเซิร์ฟเวอร์ `http://127.0.0.1:28895` (ครั้งแรกใช้ลิงก์จับคู่จาก `opencode pair` ที่ laptop ตามคู่มือ) รายการ session ของ laptop จะโผล่โดย session ฝั่ง home ไม่หาย

## 2026-12-15 08:01 — ปิดงาน: ยืนยัน tunnel OC-LaptopTunnel ยังขึ้นอยู่
- ลุงพีสั่ง "ปิดงาน" → รันงาน `OC-LaptopTunnel` ที่ home ซ้ำ ได้ log 08:01:23 "Local port 28895 already in use - assuming tunnel is up. Nothing to do." (ไฟล์ `C:\LocalAI\notify\oc-laptop-tunnel.log`) · พอร์ต 28895 เปิดอยู่ · งาน `OC-LaptopTunnel` และ `OpenCode Update Weekly` สถานะ Ready ทั้งคู่ ไม่มีหน้าต่างดำค้างบน home · บล็อกนี้คัดลอกไป home ในรอบเดียวกัน
- โมเดลรอบปิดงาน: Muse Ember 1.1 ฟรี variant ค่าเริ่มต้น (คงเดิม ไม่เปลี่ยน)

## 2026-12-15 — แก้สลับ ไทย/อังกฤษ ใน RDP ไป Home ไม่ได้ (ส่งปุ่มลัดเข้า remote)
- อาการ: ลุงพีอยู่ที่หน้าจอ Home ผ่าน Remote Desktop แล้วสลับ ไทย-อังกฤษ จากแป้นพิมพ์ laptop ไม่ได้ (ภาพหน้าจอ: แถบภาษาของ Home มี ไทย Kedmanee + ENG ครบ เลือกได้ถ้าคลิก)
- สาเหตุ: ฝั่ง laptop ไม่มีไฟล์ `Default.rdp` จึงใช้ค่าเริ่มต้นของ mstsc คือปุ่มลัด Windows/Alt+Shift ทำงานที่เครื่องนี้ (โหมด "In full screen only") และหน้าต่าง RDP เป็นแบบมีขอบหน้าต่าง ปุ่มสลับภาษาจึงไม่ถูกส่งเข้า Home · ฝั่ง Home ปกติ (WinUserLanguageList มี th 041E:0000041E และ en-US 0409:00000409)
- วิธีแก้: สร้าง `C:\Users\Lenovo\Documents\Default.rdp` ใส่ `keyboardhook:i:2` (On the remote computer) + `full address:s:100.118.18.110` ปิดหน้าต่าง RDP เก่า (session บน Home ยังอยู่ แค่ตัดการเชื่อมต่อ) แล้วเปิดใหม่ด้วยไฟล์นี้ — รอผลทดสอบ Alt+Shift จากลุงพีในหน้าต่างที่เปิดใหม่
- โมเดล/agent: Muse Ember 1.1 ฟรี variant ค่าเริ่มต้น (งานแก้ค่าตั้งค่าระบบ)
- งานค้าง: ถ้า Alt+Shift ยังสลับไม่ได้ ให้ตั้งปุ่มลัดภาษาแบบเดิมที่ Home (แผง Input language hotkeys เป็น Left Alt+Shift) ในรอบถัดไป ห้ามเดาค่า registry Toggle โดยไม่ยืนยันพฤติกรรม

---
## 2026-12-15 08:20 · RustDesk บน home server + Tailscale บนแท็บเล็ต
- **งาน:** เพิ่มปลายทาง home ใน RustDesk บนแท็บเล็ต Huawei MatePad SE (ที่ต่อ laptop อยู่)
- **โมเดล/agent:** session ปัจจุบัน (Claude Sonnet) — ต่อเนื่องจากงานก่อนหน้า (HomeGuard autoclean) · เลือกใช้ session เดิมเพราะงานตีความขั้นตอนหลายแตกและต้องควบคุม adb + ssh home + ติดตั้งโปรแกรม
- **มาตรฐานที่รักษา:** ทดสอบจริงก่อนปิดงาน · ปิดหน้าต่าง/scheduled task บน home หลังเสร็จ · ไม่บันทึกรหัสผ่านลงไฟล์
- **ไฟล์ที่แก้/สร้าง (บน laptop):** C:\Users\Lenovo\AppData\Local\Temp\opencode\home-rd-*.ps1 (สคริปต์ช่วยติดตั้ง/ตรวจสอบบน home · scratchpad ไม่ขึ้น git)
- **สิ่งที่ตั้งบน home server ผ่าน SSH:**
  - ติดตั้ง RustDesk 1.5.5 (C:\Program Files\RustDesk\rustdesk.exe) · service RustDesk Running + auto start
  - เปิด direct IP access (option direct-server=Y, port 21118) + firewall allow 21118 TCP/UDP
  - RustDesk ID ของ home = **295868411** · รหัสผ่านถาวร ลุงพีตั้งเองที่หน้าจอ home (ผมไม่รู้ ไม่บันทึก)
- **สิ่งที่ตั้งบนแท็บเล็ต:** Tailscale (com.tailscale.ipn) เปิด connected ด้วย giskku@gmail.com — เห็น home 100.118.18.110 ออนไลน์
- **วิธีต่อที่ใช้งานจริง:** แท็บเล็ตใส่ IP 100.118.18.110 (Tailscale) ในช่อง ID → ใส่รหัสผ่าน → เข้า home ได้สำเร็จ · ไม่ใช้ ID 295868411 เพราะเซิร์ฟเวอร์สาธารณะ RustDesk ใหม่บังคับล็อกอิน (ID 242528016 ของ laptop ได้รับยกเว้นเพราะเป็น ID เก่า)
- **เหตุที่ไม่ใช้ LAN IP:** แท็บเล็ตอยู่ WiFi "TAWAN TRUE NEW" (192.168.1.42) ไม่ใช่ WiFi เดียวกับ home (AP แยก client) — Tailscale ข้ามได้
- **ผลทดสอบ:** หน้าจอแท็บเล็ตขึ้น "เชื่อมต่อสำเร็จ กำลังรับข้อมูลภาพ..." (ยืนยันด้วย screencap)
- **เก็บกวาดแล้ว:** ลบ scheduled task RustDeskGuiShot / RustDeskShot / RustDeskGui ที่สร้างช่วงทดสอบ
- **งานค้าง/ขั้นต่อไป:** ถ้าอยากให้รายการนี้ขึ้นเป็น "home" แทน IP ในแท็บเล็ต ให้กดดาว ⭐ ที่รายการใน RustDesk แล้วตั้ง alias หรือเพิ่มใน Address Book

## 2026-12-15 — เพิ่มกฎโควต้าเต็มให้สลับโมเดลฟรีอัตโนมัติ
- งาน: ลุงพีสั่งเพิ่มกฎ ต่อเนื่องจากคำถามว่าเดิมมีกฎนี้อยู่หรือไม่ (ตรวจแล้ว: เดิมไม่มี มีแค่กฎเลือกโมเดลตอนเริ่มงาน + ตกบันทึกว่า Ember ไม่ฟรีถาวรให้ถามก่อนในไฟล์นี้)
- กฎใหม่: lungpee-oc-rules.md ข้อ 7 (หัวข้อพิจารณาจาก prompt) + SKILL.md ข้อ 4.12 — ถ้าโควต้าเต็ม/429/TPM/เครดิตหมด/โมเดลใช้ไม่ได้กลางงาน ห้ามหยุดรอคำสั่ง ให้สลับไปโมเดลฟรีตัวถัดไปตามลำดับ (โค้ด+MCP: DeepSeek -> Muse -> GPT-OSS -> Lightning, ลึก -> Ultra, เอกสาร -> Gemma) แจ้งเหตุผล+โมเดลใหม่ทันทีและบันทึกสาเหตุ · ยกเว้นไม่มีฟรีเหลือหรือต้องใช้ตัวเสียเงิน/Claude Pro ให้ถามก่อน · ไม่เปลี่ยนค่าเริ่มต้นใน config
- ไฟล์ที่แก้: F:\LocalAI\skills\lungpee\lungpee-oc-rules.md, F:\LocalAI\skills\lungpee\SKILL.md commit 94919466 push แล้ว (เฉพาะ 2 ไฟล์) · laptop install-skills แล้ว
- ซิงก์ home: รอบแรกติด untracked skills/ascs-rag ซ้ำกับ repo (hash ตรงกันทั้งสองไฟล์) จึงย้ายไปสำรองที่ C:\LocalAI\notify\backup-ascs-rag-duplicate-20261215 แล้ว pull ผ่านหน้าต่างดำ OCFixPull สำเร็จ HEAD 94919466 + install-skills · หน้าต่างปิดแล้ว Status Ready
- ข้อเท็จจริงเชิงเทคนิค: ตัว OpenCode เองไม่สลับโมเดลกลาง session อัตโนมัติเมื่อเจอ error โควต้า (ยืนยันจากเคส Groq) กฎนี้จึงให้ OC ระดับผู้ช่วยเป็นคนสลับผ่าน subagent/เปลี่ยนโมเดลและทำงานต่อทันที

## 2026-12-15 11:50 · แก้เหตุ "ผู้ให้บริการหลุดบ่อย" — ย้ายโมเดลหลักออกจาก opencode Zen ฟรี
- **งาน/โปรเจกต์:** ตรวจว่า provider ใน OpenCode หลุดกลางบทสนทนาบ่อย — วัดจริงด้วยการยิง HTTP ตรงไปที่ API ของแต่ละช่อง (ไม่ใช่เดา)
- **ผลวัด (15 ธ.ค. 2569 ~11:29 น. เวลาเครื่อง home):** `opencode` Zen ฟรี = 429 Too Many Requests ทุกโมเดล (มี `Retry-After` 3979–4303 วินาที ≈ 66–72 นาที) · `cf-workers-free` = 429 (โควตา Neurons/วันหมด) · `nvidia-free` = 200 · `requesty-free` = 200 · OpenRouter = บัญชีไม่มีเครดิตและ model id `:free` ที่ agents อ้างอิงเดิมไม่ถูกต้อง
- **ต้นเหตุ:** `model`, `small_model` และ agents 3 ใน 4 ตัวถูกปักไว้ที่ provider `opencode` ตัวเดียว (โควตาฟรีร่วมกัน) → พอโควตาหมด ทั้ง session และ subagent ล้มพร้อมกัน หน้าจอเห็นเป็น "หลุด"
- **สิ่งที่แก้:** `C:\Users\goodb\.config\opencode\opencode.json` (สำรองเดิมไว้ `C:\Users\goodb\.config\opencode\opencode.json.bak-20261215-114611`) — model → `nvidia-free/nvidia/nemotron-3.5-lightning-30b-a3b:free` · small_model → `requesty-free/nvidia/nemotron-3.5-lightning-30b-a3b:free` · lungpee-fast → requesty lightning · lungpee-standard → nvidia mistral-large-4-1t-a52b · lungpee-deep → nvidia nemotron-3-ultra-550b · lungpee-docs → requesty gemma-4-31b-it
- **ผลทดสอบจริง:** `opencode run "พิมพ์ OK"` ตอบ OK ด้วยโมเดลใหม่ (build · nvidia/nemotron-3.5-lightning-30b-a3b:free) · JSON คอนฟิก parse ผ่าน · โมเดลทั้ง 5 id มีจริงใน `tools.opencode.models` สถานะ active
- **มาตรฐาน/ข้อตกลงที่ต้องรักษา:** ใช้โมเดลฟรีเท่านั้น · ทุกครั้งที่โควตาหมดกลางงานให้สลับตัวถัดไปเองแล้วบอกเหตุผล (กฎข้อ 7) · ห้ามใส่ key/เครดิตลงไฟล์นี้
- **งานค้าง/ขั้นต่อไป:** เมื่อโควตา Zen คืน (~66–72 นาที) จะย้าย `model` กลับเป็น `opencode/muse-ember-1.1-free` ตามค่าเริ่มต้นเดิมหรือไม่ — รอคำสั่งลุงพี · ควรตรวจ Retry-After ของ Zen ซ้ำก่อนใช้


---
## 2026-12-15 12:35 · Lungpee Remote บนแท็บเล็ต: เปิด OpenCode ทั้ง laptop/home
- **งาน:** ทำแอปแท็บเล็ตใหม่แทน Lungpee Duo เดิม (ใช้ไม่ได้เพราะเปิดแยกจอแล้วจบ + ชี้เครื่องเดียว) ให้กดเลือกเครื่องได้: OpenCode-LAPTOP / OpenCode-HOME / RustDesk / Tailscale
- **โมเดล/agent:** session ปัจจุบัน Muse Ember 1.1 Free (ค่าเริ่มต้น) — งานโค้ด/build แอปทั่วไป · หมายเหตุระหว่างงาน: โมเดล Cloudflare บน laptop ติดโควตา neurons รายวัน (ผู้ใช้แจ้ง AiError) ไม่เกี่ยวกับงานนี้
- **มาตรฐานที่รักษา:** ทดสอบเส้นทางหลักจริงบนแท็บเล็ตทั้งสองปุ่มก่อนปิดงาน · ห้ามพิมพ์รหัสผ่าน server ออกแชท/ไฟล์ความจำ/git (ไฟล์สั่งสตาร์ท serve มีรหัส เก็บไว้เฉพาะในเครื่อง ไม่ขึ้น git)
- **วิธีที่ได้ผล:** proxy เล็ก (oc-proxy/proxy.js พอร์ต 3088) ผูก IP Tailscale ของเครื่อง ส่งต่อไป standalone opencode serve ของเครื่องนั้น (laptop 4098 / home 4096) และ proxy เติม Basic-auth ให้ upstream เอง แท็บเล็ตไม่ติดหน้าล็อกอิน · ใช้ IP Tailscale ตรงเพราะ MagicDNS (*.ts.net) ไม่ resolve ใน Chrome ของแท็บเล็ต · พอร์ต 28894 ของ Desktop บังคับ Basic auth (401 Secure Area) จึงไม่ใช้เป็นปลายทาง
- **ไฟล์ที่แก้:** F:\LocalAI\aiSolar\tablet-launcher\src\com\lungpee\duo\MainActivity.java · AndroidManifest.xml · VERSION.json 1.0.0 · CHANGELOG.md · oc-proxy/proxy.js (commit 3af83d3 push แล้ว)
- **ตั้งบนเครื่อง:** laptop tasks OCProxy3088 + OCServe4098 (AtLogOn) · home tasks OCProxy3088 + OCServe4096 (AtStartup/SYSTEM, HOME=โปรไฟล์ผู้ใช้ OC) · ไฟล์จริง laptop F:\LocalAI\tools\oc-proxy\ · home C:\LocalAI\oc-proxy\
- **ผลทดสอบจริง:** กดปุ่ม HOME และ LAPTOP บนแท็บเล็ตแล้ว OpenCode โหลดเห็นเซสชันจริงทั้งสองเครื่อง ไม่เด้งหน้าล็อกอิน (มีภาพหน้าจอยืนยันในแชท)
- **งานค้าง:** ถ้าแท็บเล็ตยังติดหน้า Not secure ครั้งแรกของแต่ละที่อยู่ ให้กดไปที่เว็บไซต์ครั้งเดียว · RustDesk ในแอปเปิดตัวแอปเปล่า ผู้ใช้แตะรายการล่าสุด Laptop/Home ข้างในเอง

## 2026-12-15 — ข้อต่อรางถามผ่าน piBot (0.270.0) + เส้นม่วงถึงปลาย + แผนแก้เส้นเฉียงลง SMDB รออนุมัติ + ศึกษาแบบแปลน A3
- โปรแกรม 0.270.0 (commit 49ffb95): จุดหักของรางบันได/รางสายไฟ ลากแล้ว piBot ถามข้อต่อ (โค้งแนวนอน elbow-h · โค้งลง riser-out · โค้งขึ้น riser-in · ทิ้งดิ่ง drop · flat ไม่ใช้) ผ่าน route.accessory kind ใหม่ + point.fit วาดข้องอโค้งที่จุดหัก + fittingBomLines นับ BOM แยกแบบ · router กันคำว่าโค้งชน building.roof.set เมื่อมีคำว่าข้อต่อ/ราง · ทดลองสดใส่ riser-out ที่จุดหัวงูเห่ามุมอาคาร 1 สำเร็จแล้วรีโหลดลบทดลองออก (งานจริงยังเป็นฉบับส่งออก 13-18)
- เส้นสัญญาณสีม่วง (CT) ต่อถึงปลายทั้งสองข้างแล้ว: จากอินเวอร์เตอร์ 1 ชิดตัวตู้ ขึ้นเสาตามแนวเสา z 8.4 ลงปลายเสาต้นแรก เข้ากล่องพักสาย 1 ตรงตัว (ส่งออก 13-18) · เฟรมรางอ้างแนวดิ่งโลกแก้รางตะแคงใน 0.269.1 (ab2c7de)
- แผนแก้เส้นเฉียงลง SMDB รอลุงพีอนุมัติ (ยังไม่รื้อ): ข้อมูลจริง SMDB อยู่ (39.68,-19.07) ชิดผนังตะวันออกอาคาร 1 · เส้น SMDB→MDB (r-mxo84lt48) ขึ้นราง z3.2 ออกหัวงูเห่า (41.79,-14.88) พุ่งไป (29.59,-12.99) แล้วลอยเหนือหัวไปเสาต้นแรก (28.86,10.61) — เสนอ A: รางแนบผนังเหนือ SMDB มีข้อต่อ riser+ขายึดทุก 1.5 ม. ออกผนังเหนือที่หัวงูเห่า2 ขึ้นเสายึดผนังแล้วพาดสายเปลือยเหนือหัวไปลูกถ้วยเสาต้นแรก (ไม่มีรางลอย) · B: ฝังดิน HDPE · C: รางชิดผนังเหนือไปมุมตะวันตกแล้วขึ้นเสา
- งานศึกษาแบบแปลน A3 (agent แยก ไม่แก้โค้ด): รายงาน F:\LocalAI\aiSolar\design-auto\docs\report-plan-compare.md + ตัวอย่าง F:\LocalAI\pee_architec_sample\แบบอาคาร\ascs-plan-sample.html — ตัวอย่าง A3 เต็มใบ เส้นขอบอาคาร 0.25-0.30 มม. แผงน้ำเงินทึบ ป้ายสตริง 15.4pt มีโซ่ระยะรอบอาคาร · ASCS ในเล่ม A4 ย่อเหลือ 58.8% ขอบอาคาร 0.50 มม. แผงสีจาง 0.28 ป้าย ~6-7pt ไม่มีโซ่ระยะ — รอคำตัดสิน 7 ข้อจากลุงพีก่อนแก้รายละเอียดรายงาน (หน้าแปลนอย่างเดียว ไม่รวม Title Block และหน้าแบบขยายที่ดีอยู่แล้ว)
- กับดัก: คำว่า "โค้ง" ในประโยคข้อต่อรางชนกฎหลังคาโค้งใน localRouter — ต้องยกเว้นเมื่อมีคำว่าข้อต่อ/ราง
- งานค้าง: รอลุงพีเลือกแผนแก้เส้น SMDB (A/B/C) · คำตัดสินแบบแปลน 7 ข้อ · deploy 0.270.0 ขึ้นเว็บ/ตัวติดตั้งตามข้อ 3.1 เมื่อสั่ง

## 2026-12-15 (ต่อ) — แก้สายโรงงานครบตามแผน A + DC บนระนาบหลังคา + เส้นม่วงขึ้นเสากับเส้นฟ้า + แบบแปลนตามคำตัดสิน (0.271.0)
- ลุงพีเลือกแผน A แก้เส้น SMDB แล้วทำเสร็จ: สาย SMDB→MDB ขึ้นรางเหนือตู้ (riser) เลาะผนังตะวันออกออกหัวงูเห่ามุมอาคาร ไปตามผนังเหนือ ขึ้น riser ที่หัวงูเห่า 2 (29.62,-12.87,z6) พาดสายเปลือยเหนือหัวไปลูกถ้วยเสาต้นแรก ไม่มีรางลอย · ลบสายซ้ำ กล่องพักสาย→MDB (เส้นเฉียงดำ/ส้ม/น้ำเงินในภาพ) · สาย DC บันไดเซอร์วิสเลาะขอบใต้→ผนังตะวันออก
- สายสัญญาณสีม่วง (CT): ลุงพีสั่งนำขึ้นเสาไว้กับเส้นฟ้า — เปลี่ยนจากลงพื้นเสาต้นแรกเป็นคงเหนือหัว z8.4 ไปเสาต้นแรก พาดช่วงเหนือหัวไปหัวงูเห่า2 ลงรางผนังเหนือ/ตะวันออกเข้ากล่องพักสาย · ขึ้น-ลงเสาทั้งสองปลายเป็นแนวดิ่งเท่านั้น
- สาย DC สีส้ม INV2/3/4: เดิมวิ่งลอยใต้ชายคา z3.2 ยาว 26 ม. — แก้เป็นวิ่งบนระนาบหลังคาเพิงหมาแหงน (ขอบใต้ z3.5→ขอบเหนือ z6.06 จาก boundary3 จริง) ไปชายคาเหนืออินเวอร์เตอร์แต่ละตัว หักฉากลงแนวดิ่งชิดผนัง (fit riser-out/elbow-h) เข้าด้านบนอินเวอร์เตอร์ · งานโรงงานล่าสุดส่งออก 13-36 (462 แผง 334.95kWp · FAIL1 หม้อแปลงนอกเขตของลุงพี · WARN10 เดิม)
- โปรแกรม 0.271.0 (commit 132172b): หน้าแปลนตามคำตัดสิน — แผงน้ำเงินทึบ #1e4b9c+ขอบกลุ่มสีสตริง (pvPanelPrim) · ป้ายกลุ่มขั้นต่ำ ha≥3.0 (~11.5pt) · ขอบอาคารเลเยอร์ BLDG 0.30 มม. · กรอบนอก FRAME 0.65 / กรอบใน TITLE 0.25 · โซ่บอกระยะรอบอาคาร (เส้นระยะ+เส้นยื่น+ตัวเลข fmtC คอมม่า) ใน layoutSheet · ตารางล่างแปลนคงชื่อสตริง+จำนวนแผง · layoutSvg ผังสำรองคงไว้+เติมป้ายสตริงขั้นต่ำ+แผงน้ำเงิน · ชุดยื่น (utility) หน้าแปลนเป็น A3 เต็มใบจริง (sheetPageA3 + @page a3p ใน docFrame · engineeringPages opts.planA3 เฉพาะ reuse จากชุดยื่น) เล่มก่อสร้าง A3 อยู่แล้วทุกแผ่น · เล่มลูกค้า/วิศวกรรมยัง A4 หมุนตามเดิม · เทสต์ 2532 ผ่าน
- กับดัก: ป้ายกลุ่มขนาดขั้นต่ำ 10pt ใส่กล่องบนแผงแถวเตี้ย (~3.4 มม.) ไม่ได้แล้วจะไม่วางป้ายเลย (ดีกว่าเล็กเกิน) — ตารางสตริงล่างผังยังบอกชื่อ+จำนวนครบ
- งานค้าง: deploy 0.271.0 ขึ้นเว็บ/ตัวติดตั้งตามข้อ 3.1 เมื่อลุงพีสั่ง · ให้ลุงพีตรวจภาพหน้าแปลนจริงจากไฟล์ PDF ส่งออก 13-36 (เล่มก่อสร้าง/ชุดยื่น) ว่าถูกใจไหม

## 2026-12-15 (รอบสายโรงงานเข้มข้น) — กฎจากลุงพีรอบล่าสุด + แก้ครบในงานจริง
- กฎใหม่ที่ลุงพีสั่งและบันทึกใน KB33 + skill ascs-cable-routing แล้ว: (1) เทียบแบบตัวอย่างในโฟลเดอร์ pee_architec_sample ก่อนทำทุกครั้ง ห้ามรอสั่งทีละจุด (2) ราง/ท่อเดินข้างทางเดินหรือชิดผนังแล้วหักฉากเข้าตู้ (3) งานชิดผนังแสดงผนังทึบก่อนเสมอ ปิด xray ขณะทำ/ตรวจ (4) ท่อ/รางทุกเส้นมีสายครบและขนาดผ่านเกณฑ์บรรจุ ≤40% ทั้งวาดเองและออโต้ (5) ระบบกราวด์ทำตอนท้ายสุดหลังอุปกรณ์ได้ตำแหน่งสุดท้ายเสมอ (6) สายบนรางวาดเป็นสายไฟตามขนาดจริง ไม่ใช่ท่อหนาคงที่ (0.271.2) (7) ป้ายระยะใน 3D ลด 50% (0.271.3, scale 0.015)
- งานโรงงานแก้ครบ: ตู้กลุ่ม SMDB ย้ายชิดผนังด้านนอกอาคาร 1 (หลังตู้ห่างผนัง ~0.02 ม. ทุกใบ คำนวณจากแนวผนังตะวันออกจริง) ถอดโครงเหล็กตั้งพื้นชุดนั้นออก (คืนโครงชุดโรงจอดรถไว้) · ถอดหัวงูเห่าทั้ง 2 จุด (มีรางบันไดแทนแล้ว) · เพิ่มเสารับสาย 6 กลางช่วงระหว่างเสาหม้อแปลงกับเสารับสาย 1 สายเมน/สัญญาณพาดเหนือหัวผ่านเสาใหม่ (เลิกพาดรางยาว 37 ม. ที่ระดับ 2.4) · สายเมน+สัญญาณ+AC ขึ้นรางบันได (เมนหม้อแปลง 900 มม. ตามสูตร 12 เส้น 300 ตร.มม. · AC 300 · สัญญาณ 150) · DC สามเส้นเดินระนาบหลังคาข้างขอบตะวันออกแล้วหักฉากลงผนัง · ปลายสายกราวด์ตรวจท้ายสุดเกาะอุปกรณ์พอดี 0.00 ม. · ส่งออกล่าสุด 13-55 (FAIL1 หม้อแปลงนอกเขตของลุงพี / WARN10 เดิม)
- กับดักที่เจอ: จุดสายที่พิกัดเดียวกับเสา (autoPoles) ถูกโปรแกรมดึงขึ้นลูกถ้วยอัตโนมัติเมื่อ derive — จุดโคนเสาให้เยื้องข้างเสา 0.25 ม. + ถอดเสานั้นจาก autoPoles จึงคงแนวดิ่งไว้ได้ · การย้ายตู้ต้องเลื่อนจุดปลายสายที่อยู่ในระยะ 0.45 ม. จากศูนย์กลางเดิมตามตู้ไปด้วยในรอบเดียวกัน
- โมเดล: subagent lungpee-deep (Nemotron Ultra) ติดโควตารายวันระหว่างตรวจเทียบแบบ ตัวตรวจสำรอง lungpee-standard กำลังตรวจไฟล์ส่งออก 13-44 เทียบมาตรฐานอยู่ (ผลจะตามมาแก้เพิ่มถ้าพบจุดผิด)
- งานค้าง: รอผลตรวจเทียบแบบละเอียดของ subagent แล้วแก้จุดที่พบเพิ่ม · deploy 0.271.3 ขึ้นเว็บ/ตัวติดตั้งตามข้อ 3.1 เมื่อสั่ง · ให้ลุงพีตรวจสาย DC ข้างทางเดิน/รางที่เสาหม้อแปลง/ตู้ชิดผนังบนหน้าจอ

## 2026-12-15 (กฎเหล็กอ่านคลัง + จุดล้นอาคาร1↔2)
- ลุงพีสั่งเข้มงวด: สร้างกฎที่เข้มกว่าเดิมบังคับอ่านคลังความรู้ก่อนทำงาน (คลังทำไว้แล้วแต่ผู้ช่วยไม่สนใจไปอ่าน) — เขียนกฎเหล็กข้อ 7 ใน lungpee-oc-rules.md (หัวข้อโหมดนำเสนอ) + ข้อ 5 ใน ascs-rag.md + ส่วนกฎเหล็กใน skill ascs-cable-routing + ส่วนท้าย KB31 (piBot) แล้ว commit skills d2c1d734 และซิงก์ไป home: ก่อนงานสาย/ราง/เสา/ตู้ชิดผนังทุกครั้งต้องเปิด KB33+KB34 ไล่เช็กลิสต์ทีละข้อก่อนลงมือและก่อนนำเสนอ ห้ามออกแบบจากภาพจำ
- ผลตรวจละเอียด (subagent ตัวสำรอง lungpee-standard หลัง lungpee-deep ติดโควตา): จุดรุนแรงดิ่งทะลุถังหม้อแปลง + เฉียงลง MDB + คอนดอยต์สัญญาณลอยขวางลาน — แก้แล้ว: สายลงเสาคู่ตะวันออกผิวเสา (49.96) ในรางบันได สัญญาณลงระดับดิน0.3 ขึ้นเสาคู่ตะวันออก ปลายอาคารใส่ fit riser-in · DC อินเวอร์เตอร์4 ตัดมุมแผงและปลายตะขอแก้แล้วในรอบก่อน · ข้อสังเกตช่วงพาด 37 ม. x4 มาตรฐานไม่กำหนดตัวเลขสูงสุด ไม่ฟันธง
- อาคาร1↔2: footprint ไม่ทับกันแต่ห่างกันเพียง 0.017 ม. ที่มุมตะวันออกเฉียงเหนือของอาคาร1 (41.7,-14.95) ถึงแนวผนังตะวันตกอาคาร2 · ตู้ที่ย้ายชิดผนังอาคาร1 มีมุมหนึ่งล้ำเขตอาคาร2 (อินเวอร์เตอร์4) — ถอยตู้ทุกใบเข้าด้านในอาคาร1 อีก 0.06 ม. ตามแนวตั้งฉากผนัง ให้พ้นแนวผนังอาคาร2 อย่างน้อย ~0.05 ม. (หลังตู้ห่างแนวผนังอาคาร1 ~0.08 ม.) ปลายสายเลื่อนตาม · ส่งออกล่าสุด 14-02
- ค้างรอคำตัดสินลุงพี: ขอบหลังคาอาคาร1 ด้านตะวันออกเฉียงเหนือ (42.03,-14.95) ล้ำแนวผนังอาคาร2 ~0.31 ม. (overhang จากรูปทรงระนาบเดิม) — ตัดขอบระนาบหลังคาให้พ้นแนวผนังอาคาร2 หรือคงเดิม (กระทบแผงแถบขอบมุมนั้น)

## 2026-12-15 (โครงเหล็กคืน + รางบันไดตามโปรแกรม + ย้ายโครงสายตาม)
- คืนโครงเหล็กรองรับอุปกรณ์ 2 (กลุ่ม SMDB) ที่ลบไปตามคำสั่งลุงพี: ถอยกลุ่มตู้บนโครงเข้าด้านในอาคาร 1 อีก 0.61 ม. ให้เสาหลังโครงชิดแนวผนังด้านใน (พ้นเขตอาคาร 2) ตู้อยู่บนโครงห่างผนังเท่าความลึกโครง · โครงชุดโรงจอดรถ (1) อยู่ครบ · หัวงูเห่า 2 จุดถอดออกตามคำสั่ง (มีรางบันไดแทน)
- สายลงเสาหม้อแปลงตาม KB34: ลงผิวเสาคู่ตะวันออก (49.96) ในรางบันได ไม่ทะลุถัง/ใจกลางเสา · สัญญาณลงระดับดิน0.3 ขึ้นเสาคู่ตะวันออก · ระดับแร็ค LV 8.7/8.4 ตรง lvRackZ ของโปรแกรม (lvArmZ=8.6) — สายเมน/AC/สัญญาณขึ้นรางบันได ขนาดตามสูตรโปรแกรม (เมน 900 · AC 300 · สัญญาณ 150) สายวาดเป็นสายไฟตามขนาดจริง (0.271.2) · สาย DC ส้ม: ฝากกับรางที่มีอยู่แล้ว (รางไหนก็ได้ตามลุงพี) เดินรางบันไดข้างทางเดินขอบหลังคา โปรแกรมปรับขนาดเป็น 200 อัตโนมัติตามบรรจุ · รางมีฝาปิด (covered tray) เพิ่มการวาดในโปรแกรม 0.271.4 (f61c07d) ไว้ใช้กับงานท่อคอนดอยต์โดยเฉพาะ
- โปรแกรม 0.271.5 (9692372): moveAttachedRoutes ขยายผล — ย้ายโครง/อุปกรณ์แล้ว จุดสายที่อยู่บนตัวตู้ (รวมสายวาดเองที่ไม่ได้ผูก fromId/toId) ขยับตาม จุดข้างเคียงคงทิศช่วงใกล้แนวแกนและปรับความยาวตาม ส่วนรางเหนือตู้ (z พ้นยอดตู้) ไม่ขยับ · เทสต์ 2533 ผ่าน · กับดัก: จุดสายพิกัดเดียวกับเสาใน autoPoles จะถูก derive ดึงขึ้นลูกถ้วย — จุดโคนเสาเยื้องข้างเสา 0.25 ม. จึงคงแนวดิ่ง
- ส่งออกล่าสุด 14-06 (FAIL1 หม้อแปลงนอกเขตของลุงพี / WARN10 มีเตือนลดพิกัดกระแส DC บนรางเพิ่ม 1 ข้อ) · หน้าต่าง reload เป็น 0.271.5 ผนังทึบ ป้ายปิดแล้ว
- ค้าง: คำตัดสินตัดขอบหลังคาอาคาร1 มุมตะวันออกเฉียงเหนือ · deploy 0.271.5 ตามข้อ 3.1 เมื่อสั่ง

## 2026-12-15 (รางร่วมทุกสาย + ระยะห่างขั้นต่ำ 2 ซม.)
- ลุงพีสั่งเพิ่ม: สายม่วง (สัญญาณ) ห้ามทำรางแยก ฝากกับรางเดียวกับสายอื่นทุกเส้นจัดในรางเดียวกัน · สายส้ม (DC) ย้ายไปฝากกับรางแรดเดอร์ที่มีอยู่ (รางไหนก็ได้) ลบรางแยกของตัวเองออก · กฎเหล็ก: งานราง/ท่อ/สายห้ามจมในวัตถุใด ๆ (ผนัง เสา ตู้ หม้อแปลง) ต้องห่างผิววัตถุอย่างน้อย 0.02 ม. เสมอ (บันทึกใน KB33 + skill แล้ว)
- โปรแกรม 0.271.6 (1f8f8ac): Route.shared — เส้นทางที่ฝากรางร่วมจะไม่วาดรางของตัวเองและไม่นับรางซ้ำใน BOM (สายวาดเป็นสายไฟตามขนาดจริงบนรางเดิม) · 0.271.4 covered tray วาดรางตันมีฝาครอบ (f61c07d) · คลัง build ตรงรุ่นแล้ว (6fcae26)
- งานจริง (ส่งออก 14-36): DC 3 เส้นหลัก + DC บันไดเซอร์วิส shared=true วิ่งขอบหลังคาข้างทางเดิน ลงชายคาผิวผนังด้านนอก ฝากลงรางผนังเดิม (แนว s=-0.45 พ้นผิวผนังและหน้าเสาโครงสร้าง ≥0.02 ม. ทุกจุด) แล้วหักเข้าอินเวอร์เตอร์ · สัญญาณ shared ในราง 300 ร่วมกับ AC ตั้งแต่ MDB ขึ้นเสาหม้อแปลงและตามแนวผนังเหนือ · ผลตรวจ FAIL1 (หม้อแปลงนอกเขตของลุงพี) WARN10
- กับดักภาพนำเสนอ: focus+wheel ของสคริปต์นำเสนอมักได้ภาพไกล/ผิดมุม — ยืนยันงานราง/ระยะด้วยพิกัดและตัวเลขจากโปรแกรมเสมอ และเปิดหน้าจอจริงให้ลุงพีตรวจเอง อย่าเสียเวลากับภาพซูมที่ไม่ได้จุดงาน
- ค้าง: คำตัดสินตัดขอบหลังคาอาคาร1 · deploy 0.271.6 เมื่อสั่ง

## 2026-12-15 (ล็อก 464 แผง + SMDB 45°C)
- ลุงพีสั่งล็อกแผงรวม 464 แผง อินเวอร์เตอร์ 4 ตัวเท่าเดิม จัดสตริงใหม่: ตั้ง maxPanels อาคาร1=310 (โรงจอดรถ 154 คงเดิม) รวม 464 แผง 336.4 kWp · จัดสตริงได้ 33 สตริง×14 = 462 แผง เหลือเศษ 2 แผงต่อสตริงไม่ได้ (optimizer 1:2 บังคับ 14-14/สตริง ช่องอินเวอร์เตอร์เต็ม 33 สตริง) — แจ้งลุงพีตามจริงแล้ว คงแผงไว้ครบ 464 ตามคำสั่งล็อก · ส่งออก 15-35 (FAIL1 หม้อแปลงนอกเขต / WARN13 มีเตือนเศษสตริง 3 ข้อเพิ่ม)
- อุณหภูมิเริ่มต้นในตู้ SMDB: โปรแกรม 0.272.3 (6ade8e3) เปลี่ยนค่าเริ่มต้น ambientInsideC 40→45 °C ใน smdbModel + ข้อความ pb.boardNote (ตู้เดิมที่เว้นว่างใช้ค่าเริ่มต้นใหม่ทันทีโดยไม่ต้องแก้ข้อมูล)
- แปลน: หมุนขนานขอบกระดาษ+ทิศเหนือตาม (0.272.0) · ป้ายกลุ่มสตริงลด 50% (0.272.1 ทับกฎขั้นต่ำ 10pt เดิมตามคำสั่งล่าสุด) · PDF แบบก่อสร้างออกผ่านปุ่มส่งออก PDF ของโปรแกรมเท่านั้น (data-pdf → savePdf → เลือกโฟลเดอร์) ห้ามลัด page.pdf()
- ค้าง: คำตัดสินตัดขอบหลังคาอาคาร1 · deploy 0.272.3 เมื่อสั่ง

## 2026-12-15 (ทางเดินจัดแนวขนานแผง + ช่องหมุนองศา)
- โปรแกรม 0.273.0 (8ad8093): (1) ลากสร้างทางเดิน (walkDraft) — snapWalkEnd ใน siteExtras จัดปลายช่วงให้ขนานแกนแผง e1 ของระนาบที่ครอบจุดกึ่งกลางช่วง (หรือตั้งฉาก) ความยาวคงเดิม จุดถัดไปเริ่มจากปลายที่จัดแล้วตลอดเส้น ไม่เบี้ยว (2) หน้ารายละเอียดทางเดิน (path3) เพิ่มช่อง wk.rotDeg (องศา): แก้แล้วหมุนทั้งกลุ่มรอบจุดเริ่มเส้น run path3/at/rotDeg ตามมุมใหม่ · ทางเดินสี่เหลี่ยมเดี่ยวมีช่อง rotDeg เดิมอยู่แล้ว
- กับดักเดิม: walkway path3 ถูกซ่อนฟิลด์ x/y/dM/rotDeg ใน inspector (เงื่อนไข o.path3 ? []) — ช่องใหม่ wk.rotDeg แยกต่างหากไม่ชนฟิลด์เดิม
- งานจริง: ทางเดินเดิม wg-mxm19g5np (1 ช่วง path3) จัดแนวขนาน e1 แล้ว จำนวนแผงรวมคง 464 (336.4kWp) ส่งออก 15-41 · กฎทุกโมเดลอ่านคลังก่อนทำงานบันทึกทุกชุดแล้ว (oc-rules ข้อ7 ทั่วไป + rag ข้อ5 + KB31 + skill) · PDF แบบก่อสร้างออกผ่านปุ่ม data-pdf ของโปรแกรมเท่านั้น
- ค้าง: คำตัดสินตัดขอบหลังคาอาคาร1 · deploy 0.273.0 เมื่อสั่ง

## 2026-12-15 (ล็อกเป้า 334.95kWp + แปลนหมุนขนาน + ป้าย -50%)
- ลุงพีตัดสิน: ยอมรับเป้า 331–335 kWp ไม่ยุ่งอินเวอร์เตอร์ตั้งแต่แรกถูกแล้ว — ล็อกเงื่อนไขระบบลง KB33/skill แล้ว (ห้ามวางแผงเกินกำลังต่อสตริงหรือเพิ่ม/เปลี่ยนอินเวอร์เตอร์เองโดยไม่อนุมัติ)
- แผงอาคาร 1: ทดลอง buffer เขตทับซ้อน 0.02 (0.272.2) เติมช่องมุมตะวันออกเฉียงเหนือได้ 325 แผง แต่เกินช่องสตริง 22 สตริง → ล็อก maxPanels=308 (pickRows จากชายคาขึ้น) จัดสตริงใหม่ครบ 33 สตริง ไม่มีแผงค้างต่อ รวมระบบ 462 แผง 334.95 kWp เท่าเดิม · ช่องแหว่งมุมเดิมลดขนาดลงมาก (เหลือเฉพาะเขตทับอาคาร2 จริง + แถวบนส่วนเกินที่ตัดออกตามเป้า)
- รายงาน: แปลน PV หมุนขนานขอบกระดาษตามแนวอาคารยาวสุด ทิศเหนือหมุนตาม (0.272.0) · ป้ายกลุ่มสตริงลด 50% (0.272.1 ล่าสุดทับกฎขั้นต่ำ 10pt เดิมตามคำสั่งล่าสุด) · PDF แบบก่อสร้างออกผ่านปุ่มส่งออก PDF ของโปรแกรม (data-pdf) เท่านั้น ห้ามลัด page.pdf() เอง — กดปุ่มแล้วหน้าต่างเลือกโฟลเดอร์ (tkinter ฝั่งเซิร์ฟเวอร์) เปิดรอผู้ใช้ยืนยันที่โฟลเดอร์ส่งออก 15-10
- กับดัก: bump เวอร์ชันแล้วต้อง kb:build ก่อนเทสต์ ไม่งั้น kb จпередตก 2 เคสทุกครั้ง · presenter focus/wheel มักไม่ได้ภาพใกล้จุดงาน — ยืนยันด้วยพิกัด/ตัวเลขจากโปรแกรม
- ค้าง: คำตัดสินตัดขอบหลังคาอาคาร1 · deploy 0.272.2 เมื่อสั่ง

## 2026-12-15 (ปิดงานรางร่วม + เส้นส้มตะวันตก 30 ซม.)
- เส้นส้ม DC ทั้งสามเส้น + เส้นบริการ: ย้ายไปทิศตะวันตก 0.30 ม. ตามคำสั่งตรงจากภาพของลุงพี (เส้นดิ่งลงผนังห่างผิวผนังเดิม) — ปลายสายที่หลุดจากยอดตู้หลังเลื่อนจับกลับเข้าศูนย์ยอดอินเวอร์เตอร์ทุกเส้น (INV2/3/4 + บริการ→INV4) ส่งออกล่าสุด 14-43
- กฎเหล็กเพิ่ม (บันทึก KB33/skill แล้ว): งานราง/ท่อ/สายห้ามจมในวัตถุใด ๆ ต้องห่างผิววัตถุอย่างน้อย 0.02 ม. เสมอ (รางแนวผนังเผื่อครึ่งความกว้างราง+ขายึด พาดผ่านแนวเสาต้องพ้นหน้าเสา)
- โปรแกรม: 0.271.6 shared (ฝากรางร่วม ไม่วาดรางแยก ไม่นับ BOM ซ้ำ) · 0.271.5 ย้ายโครงสายตาม · 0.271.4 covered tray · คลังตรงรุ่น 481 ท่อน
- บทเรียนภาพตรวจ: presenter focus/wheel ของสคริปต์มักไม่ได้มุมที่ต้องการ — ยืนยันงานรางด้วยพิกัด/ระยะจากโปรแกรม + เปิดหน้าจอจริงให้ลุงพีตรวจ ห้ามเสียเวลากับภาพซูมที่ไม่ได้จุดงาน
- ค้าง: คำตัดสินตัดขอบหลังคาอาคาร1 มุมตะวันออกเฉียงเหนือ (ล้ำแนวผนังอาคาร2 ~0.31 ม.) · deploy 0.271.6 ตามข้อ 3.1 เมื่อสั่ง

## 2026-12-15 (รวมรางสายทุกเส้นรางเดียวกัน)
- ลุงพีสั่ง: สายม่วง (สัญญาณ) ไม่ทำรางแยก — ฝากกับรางเดียวกับสายอื่นทุกเส้นจัดอยู่ในรางบันไดเดียวกันสวย ๆ · สายส้ม (DC) ฝากมากับรางบันไดซ้ายมือ (รางที่มีอยู่แล้ว รางไหนก็ได้) ไม่สร้างรางแยกใหม่
- แก้แล้ว (ส่งออก 14-24): สัญญาณย้ายจากรางดินแยกขึ้นมาอยู่รางร่วม 300 มม. กับสายเมน (ขึ้นผิวเสาคู่ตะวันออก 49.93 ร่วมมัดกับสายเมน/AC ที่ 49.96 เยื้องข้างกันในรางเดียวกัน ตามแนวผนังเหนือเยื้อง 0.18 ม.) · จุดลงชายคาของ DC ทั้งสามเส้นย้ายมาลงบนแนวรางผนังเดิมพอดี (project ลงเส้นราง (41.07,-19.07,3.2)-(41.79,-14.88,3.2)) · DC บันไดเซอร์วิสลงรางเดียวกันแล้วหักเข้าอินเวอร์เตอร์ 4 · ช่วงเหนือหัวระหว่างเสาคงเป็นสายบนลูกถ้วยแยกชั้นตามแบบ (AC 8.7 / สัญญาณ 8.4) ไม่ใช่รางลอย
- หมายเหตุ: โปรแกรมวาดรางแยกตาม route (รางซ้อนทับแนวเดียวกัน = ดูเป็นรางเดียว สายเยื้องข้างกันในราง) — รางมีฝาปิด (covered tray) มีในโปรแกรม 0.271.4 ไว้ใช้เมื่อลุงพีระบุให้ใช้รางมีฝาปิดเฉพาะจุด
- ค้างเดิม: คำตัดสินตัดขอบหลังคาอาคาร1 · deploy 0.271.5 เมื่อสั่ง

## 2026-12-15 (แผ่นรวมแบบก่อสร้าง 3 กลุ่ม + เคลียร์เตือนอัตโนมัติ + กฎห้ามเปิดมุมมองโปร่งอัตโนมัติ)
- แผ่นรวมแบบก่อสร้าง (ตามรูปตัวอย่างของลุงพี · ยังไม่ bump/commit/deploy รอตรวจพรีวิว): โครงสร้างผัง+รูปด้าน B-B หน้าเดียว มาตราส่วนเดียวกัน จัดกึ่งกลาง ยืดรูปเต็มพื้นที่ (drawPlan/drawElevation แยก core ลงแถบได้ · แถบสูงตามเนื้อหา ผังไม่มี legend/เครื่องหมายตัดด้านบนในแผ่นรวม) · งานโยธา ตารางชิ้นส่วน+ปริมาณงานหน้าเดียว (scheduleDraw/quantityDraw แยก core · quantity compact) · PV SUMMARY มีผัง SCOPE เล็กบนหน้าเดียวกัน (scopeDraw แยก core · เฉพาะแผ่นแรกและเมื่อตารางไม่เต็มหน้า) · เทสต์ทั้งชุด 2535 ผ่านก่อนแก้รอบกึ่งกลาง · พรีวิวที่ F:\LocalAI\aiSolar\design-auto\docs\report-preview\combined\index.html
- เคลียร์เตือนอัตโนมัติเฉพาะงานที่เปิดอยู่: ตัวแก้มาตรฐานทำ 0 ขั้น (ไม่ติด 3 กลุ่มที่แก้เองได้) คง FAIL1/WARN13 · ที่เหลือต้องข้อมูลหน้างาน/ตัดสินใจ (รูปหลังคา 6 · กล่อง DC INV2 · SMDB Iz/ลัดวงจร/ความร้อน · DC 10ตร.มม. ตาราง 5-32 · หม้อแปลงสูง/นอกเขต · ระยะร่นแผง) ห้ามแต่งตัวเลขแทน
- เส้นสีฟ้าในรูป: คลิกกลางเส้นยืนยันจากโปรแกรม = AC SMDB→MDB (r-mxo84lt48 ยาว 248.7 ม.) ยังไม่ลบ รอลุงพีสั่งวิธีเดินสายทดแทน (ต่อท่อไปทางใด)
- กฎใหม่ลุงพี: ปุ่ม ผนังโปร่ง/หลังคาโปร่ง/พื้นแผง ห้ามเปิดอัตโนมัติ ถ้าผู้ใช้ไม่กดเอง (ขวางการทำงาน) — แก้โปรแกรมแล้ว (ยังไม่ commit รอรวมรอบ bump เดียวกับแผ่นรวม): ลบ xrayAuto (เปิดตามโหมดวาง/วาด/เลือกวัตถุ) เหลือเปิดเฉพาะปุ่มผู้ใช้ · strings.auto ไม่เปิดผนัง/หลังคาโปร่งเอง · ปิดพื้นแผงคืนสถานะเดิม (floorsPrior) · อัปเดตคำแนะนำปุ่ม · บันทึกกฎใน lungpee-oc-rules ข้อ 8 + ascs-rag commit 8fe718b7 push + install-skills แล้ว (home ต้อง pull+install ทีหลัง)
- ค้าง: ลุงพีตรวจพรีวิวแผ่นรวม/อนุมัติ bump+deploy · คำสั่งเดินสายทดแทนเส้น SMDB→MDB · ข้อมูลหน้างานเคลียร์เตือนที่เหลือ

## 2026-12-15 (ปุ่ม piBot สแตนบายตรงเดิม)
- ลุงพีสั่ง: ปุ่มกลม piBot ให้สแตนบายตรงตำแหน่งที่วางไว้ ถ้าไม่จับลากไปไหนห้ามย้ายเอง · โหมดนำเสนอจาก ASCSAI ทำงานปกติ
- สาเหตุที่ย้าย: ขั้นนำเสนอคลิก/ลากบนผังไปโดนปุ่ม (โปรแกรมจำตำแหน่ง+คืนตอนเปิดอยู่แล้ว) — แก้ ascs_agent.py present: ปิด pointer ปุ่มชั่วคราวระหว่างรันแล้วคืนค่าเดิมเสมอ (try/finally) · ทดสอบ present shot ทำงานปกติ ปุ่มอยู่ตรงเดิม
- บันทึกกฎ lungpee-oc-rules ข้อ 9 + ascs-rag commit 53611782 push + install-skills แล้ว (home pull ทีหลัง) · การแก้ ascs_agent.py ยังไม่ commit (รอรวมรอบ bump)

## 2026-12-15 — ปล่อยรุ่น 0.274.0 (แผ่นรวม + กฎมุมมองโปร่ง + ปุ่ม piBot)
- ลุงพีตรวจพรีวิวแล้วอนุมัติ commit/bump/build/deploy รวมรอบเดียว · bump minor 0.273.0→0.274.0 + kb:build (483 ท่อน) + typecheck/test 2535 ผ่าน/build
- commit: design-auto 0b63ee3 (เฉพาะไฟล์งานนี้ 13 ไฟล์ ไม่รวม _pdfs.json/sync-home-gui.ps1 ค้างของงานอื่น) · เว็บ asc e9c4fda (docs/studio อย่างเดียว) · ตัวติดตั้ง asc 6dcd17f (docs/ascs-release) · PROGRAMS.md b6d23c29 (repo F:\LocalAI)
- ชุดติดตั้ง: F:\LocalAI\setup_prg\installers\ASC-Studio-Setup-0.274.0.rar (38.5MB · ไม่มี .exe ค้างในโฟลเดอร์) + ASC-Studio-OCBridge-Setup-0.274.0.zip (ตรงรุ่น)
- เดสก์ท็อป installed อัปเดต 0.268.0→0.274.0 ด้วย updater.py --no-start แล้ว · รีสตาร์ทเซิร์ฟเวอร์ design-auto (app.py) แล้ว · ตรวจ bundle เว็บ(Pages)/local มี 0.274.0 ตรงกัน
- ส่งแจ้งเตือนสรุปเข้ามือถือแล้ว (notify-review) · เนื้อหาเดียวกันใน F:\LocalAI\notify\last-summary.txt
- ค้างเดิม: เส้น SMDB→MDB รอคำสั่งเดินสายทดแทน · เคลียร์เตือนต้องข้อมูลหน้างาน · home: pull aiSolar(F:\LocalAI repo คนละตัวกับ aiSolar ใน F:\LocalAI\aiSolar โปรดระวังชื่อซ้ำ) + design-auto/asc + install-skills

## 2026-12-15 (ปกตรงตัวอย่าง + ติ๊กแสดงภาพปก + หัวข้อในเล่มโชว์แผ่นย่อย/จำนวนหน้า — รอปล่อย)
- ปกแบบก่อสร้าง c01 ทำตรงตัวอย่างหน้าปก (coverHtml): หัวเลขที่เอกสาร · ชุดแบบก่อสร้าง (For Construct) · เสนอ/จัดทำโดย/วันที่/สถานะแบบ + ภาพ 3D กลางหน้าเมื่อเปิด · เพิ่มช่องติ๊ก "แสดงภาพหน้าปกในเอกสาร" ในการ์ดภาพหน้าปก (ReportCfg.coverImage จำกับไฟล์งาน · มีผลทุกชุดรายงาน: c01/proposal/engineering-utility ผ่าน shot3d) · พรีวิวลุงพีตรวจแล้วรอบภาพ (มีภาพ/ไม่มีภาพ)
- หัวข้อในเล่ม (เฉพาะชุดแบบก่อสร้าง): ใต้ชื่อหัวข้อโชว์ "n หน้า: รายชื่อแผ่นย่อย" นับจากเงื่อนไขเดียวกับ constructDoc (constructSubSheets ใน page.ts + cache ตาม updatedAt/toggles) · แก้ป้ายโครงสร้าง 5→4 แผ่น (i18n 3 ภาษา) · พรีวิวหน้าจอจริงผ่าน ASCSAI (sec-subs ขึ้นครบ · ไม่รบกวนงานที่เปิดอยู่ · คืนชุดรายงานเดิมหลังพรีวิว)
- ระหว่างทำงานมีอีกเซสชันปล่อย 0.274.1 (แก้ตัวอักษรทับในแผ่นรวม) — งานนี้ทับบน 0.274.1 ไม่ชน · เทสต์ทั้งชุด 2539 ผ่าน 1 พัง (i18n ข้อความฝังตายตัว) แก้แล้วเขียวเฉพาะไฟล์ · KB 10-report อัปเดตเรื่องแผ่นรวม/ปก/ติ๊กภาพปกแล้ว (kb:build ตอน bump)
- ค้าง: ลุงพีอนุมัติปล่อยรอบถัดไป (bump จาก 0.274.1) · เส้น SMDB→MDB รอคำสั่งเดินสายทดแทน

## 2026-12-15 — ปล่อยรุ่น 0.276.0 (piBot โมเดลฟรี + อ่านกฎก่อนทำงาน + วงจรหลายขั้น)
- ลุงพีสั่งทำทุกเฟสต่อเนื่องรวดเดียว (แผนย้ายโมเดลฟรีไป piBot): เฟส1 เจ้าฟรีสำเร็จรูป gwfree(127.0.0.1:11435/api/hub/openrouter/v1 ไม่ต้องคีย์)/orfree/requesty(router.eu)/nvidiafree + preset Cloudflare · resolveTaskProvider ตามประเภทงาน (fast/standard/deep/docs เก็บ design-auto.aiTaskModels) · freeFallbacks+isRateErr สลับตอน 429
- เฟส2 rulesBundle.ts: ชุดกฎตั้งต้น (i18n ai.rulesDigest + ท่อนมาตรฐานจากคลัง) แคชตามรุ่นโปรแกรม ฝังใน buildMessages ทุกครั้งที่ถาม (kbPropose ใน app.ts ส่ง ctx.rules)
- เฟส3 วงจรหลายขั้นใน assistant.ts ask(): เฉพาะโหมดทำเองไม่ต้องถาม สูงสุด 6 ขั้น หยุดเมื่อ bad/วนคำสั่งเดิม/needsConfirm/ครบขั้น (rm.loopBad/loopMax) · โหมดถามก่อนคงเดิมการ์ดทีละขั้น
- เฟส4 ปุ่มลัด design (auto.design) + routes (routes.auto→checks.run) · เฟส5 tests/aiFreeProviders.test.ts 5 เคส + แก้ assistant.test ให้ตรงวงจรใหม่
- ปล่อยรุ่น: bump minor 0.275.2→0.276.0 · commit design-auto 1d9324b · เว็บ asc 22722b8 · ตัวติดตั้ง asc be1608d · PROGRAMS 66a04445 · rar+OCBridge 0.276.0 ใน setup_prg\installers · เดสก์ท็อป installed 0.276.0 bundle เว็บ/local ตรงกัน (ไม่รีสตาร์ทเซิร์ฟเวอร์ dev เพราะมีงานอื่นเปิดอยู่ — เสิร์ฟ dist จากดิสก์ รีโหลดหน้าเอง)
- ส่งแจ้งเตือนมือถือแล้ว · ค้างเดิม: เส้น SMDB→MDB รอคำสั่งเดินสายทดแทน · เคลียร์เตือนต้องข้อมูลหน้างาน · home pull 3 repo + install-skills ทีหลัง

## 2026-12-15 — ปล่อยรุ่น 0.275.0 (ปกตรงตัวอย่าง + ติ๊กภาพปก + หัวข้อในเล่มโชว์แผ่นย่อย)
- ลุงพีอนุมัติ "ทำเลย" · bump minor 0.274.1→0.275.0 + kb:build + typecheck/test 2540 ผ่าน/build · commit design-auto 44e1883 (เฉพาะไฟล์รอบนี้ 11 ไฟล์)
- เว็บ asc b50181a (docs/studio) · ตัวติดตั้ง asc a844f93 (docs/ascs-release) · PROGRAMS.md 0a743242 (repo F:\LocalAI)
- ชุดติดตั้ง F:\LocalAI\setup_prg\installers\ASC-Studio-Setup-0.275.0.rar + OCBridge zip 0.275.0 (ตรงรุ่น)
- เดสก์ท็อป installed อัปเดตเป็น 0.275.0 ด้วย updater · bundle เว็บ(Pages)/local มี 0.275.0 ตรงกัน (ไม่ได้รีสตาร์ทเซิร์ฟเวอร์ dev เพราะมีงานอื่นเปิดอยู่ในหน้าต่างผู้ช่วย — เซิร์ฟเวอร์เสิร์ฟ dist จากดิสก์ รีโหลดหน้าเองได้)
- ส่งแจ้งเตือนมือถือแล้ว · ค้างเดิม: เส้น SMDB→MDB รอคำสั่งเดินสายทดแทน · เคลียร์เตือนต้องข้อมูลหน้างาน · home pull 3 repo + install-skills ทีหลัง

## 2026-12-15 (TeamChat 0.3.1 - แปล error ไฟล์ลูกในโฟลเดอร์ Drive)
- งาน: ผู้ใช้ถามป้ายดำ error จาก Google Drive (แอปไม่มีสิทธิ์เขียนไฟล์ลูกในโฟลเดอร์) โชว์ข้อความดิบภาษาอังกฤษบนเว็บจริง
- โมเดล/agent: Muse Ember 1.1 Free (lungpee-standard, variant ค่าเริ่มต้น) - งานโค้ดทั่วไปแก้ Edge Function ฝั่งเดียว
- สาเหตุที่ยืนยัน: operation บนโฟลเดอร์แม่ (ลบ/เปลี่ยนชื่อ/แชร์) ถูก Google บล็อกเมื่อมีไฟล์ลูกที่ token ของแอป (drive.file) ไม่ได้สร้าง/ไม่มีสิทธิ์เขียน - ไฟล์ลูกมักถูกอัปตรงใน Drive โดยคน ไม่ได้อัปผ่านแอป; โฟลเดอร์และไฟล์ไม่เสียหาย
- ที่แก้: humanDriveMsg() ใน Edge Function แปล pattern นี้เป็นไทย+ไอดีไฟล์+ลิงก์เปิดไฟล์+วิธีแก้ (ย้ายไฟล์ออก หรือแชร์ให้บัญชีแอปเป็นผู้แก้ไข) ใช้กับ drivePatch/driveCreateFolder/driveUpload/drive_share; bump 0.3.0 -> 0.3.1 (ฐานล่าสุดมีงานห้องประชุม 0.3.0 จากรอบอื่นแล้ว ห้ามถอยเวอร์ชัน)
- ไฟล์ที่แก้: F:\LocalAI\teamchat\supabase\functions\teamchat\index.ts, VERSION.json, web\app.js, web\index.html, CHANGELOG.md, README.md + F:\LocalAI\PROGRAMS.md
- ผลทดสอบ: node --check ผ่าน, deploy Edge Function สำเร็จ, commit 2ae47d0 push, Cloudflare ขึ้น 0.3.1 และตรวจเบราว์เซอร์จริง ver=0.3.1 console error ว่าง, commit PROGRAMS.md 7a7a454d push แล้ว
- ค้าง/ต่อ: โฟลเดอร์ต้นเรื่องยังต้องให้เจ้าของไฟล์ลูกจัดการตามข้อความใหม่ก่อนจึงลบ/แชร์โฟลเดอร์นั้นได้; graphify-out/ ใน teamchat ไม่ได้แตะตามเดิม

## 2026-12-15 (ASC Studio 0.274.1 - เลย์เอาต์แผ่นรวม/ผังฐานราก/แผ่นรวมโรงจอดรถ)
- งาน: ลุงพีแจ้งภาพตัวหนังสือทับกัน 3 จุด (แผ่นรวมตารางชิ้นส่วน+ปริมาณงานหัวข้อทับหมายเหตุ, เส้นประทะแยงขอบผังพื้นในผังโครงหลังคา/ผังพื้นโล่ง, ชื่อผังฐานรากทับกรอบบน) + สั่งรวมผังแผง PV เข้าแผ่นผังเสา+รูปด้าน B-B ของโรงจอดรถ ลดตัวอักษรแบบ 30%
- โมเดล/agent: Muse Ember 1.1 Free (lungpee-standard, variant ค่าเริ่มต้น) - งานโค้ดทั่วไปแก้เลย์เอาต์รายงานหลายไฟล์
- มาตรฐานที่ถือ: อ่าน CLAUDE.md design-auto + ค้นคลังก่อนงานรายงาน, bump patch, typecheck/test/build, ปล่อยครบตามข้อ 3.1 (เว็บ asc + ชุดติดตั้ง + OCBridge + rar + PROGRAMS.md + รีสตาร์ทเซิร์ฟเวอร์เดสก์ท็อป + ตรวจเลขเว็บ=เดสก์ท็อป + notify-review), เทสต์กันพังซ้ำทุกบั๊กที่แจ้ง, ห้ามใส่ชื่อลูกค้า/พิกัด/ราคาลงสรุปหรือความจำ
- ไฟล์ที่แก้: src/report/constructCivil.ts, src/report/constructRoofStruct.ts, src/report/constructStruct.ts, src/report/page.ts, src/sld/layoutSheet.ts (แยก pvLayoutContent), tests/constructCivil.test.ts, tests/structSheetsAll.test.ts, VERSION.json, CHANGELOG.md, README.md (TeamChat คนละงานไม่เกี่ยว)
- ผลทดสอบ: typecheck ผ่าน, เทสต์ชุดใหญ่ 255 ไฟล์ 2539 ผ่าน (6 ข้าม), build ผ่าน, พรีวิว SVG จริงตรวจตาจุดทับกันแล้วไม่ทับ, เว็บ+เดสก์ท็อป 0.274.1 ตรงกัน, commits: design-auto 3bcb898, asc web 1035ddb, asc release 2bdc69e, PROGRAMS d87ea018
- ค้าง/ต่อ: ให้ลุงพีเปิดแอปเดสก์ท็อป (รีสตาร์ทแล้ว) สร้าง PDF ชุดแบบก่อสร้างจากไฟล์งานจริงตรวจ 3 จุด + แผ่นรวมโรงจอดรถอีกครั้ง; หมายเหตุไฟล์ค้างเครื่อง out/usermanual/_pdfs.json และ scripts/sync-home-gui.ps1 ไม่ได้แตะตามกติกาเดิม

## 2026-12-15 · ASCS datasheet SMA STP 9000TL-20
- งาน: สร้างไฟล์ datasheet อินเวอร์เตอร์ SMA Sunny Tripower STP 9000TL-20 ตามแม่แบบ INVERTER_STRUCTURE 3.4 จากคู่มือผู้ผลิต (manuals.sma.de) นำเข้าโปรแกรมสำเร็จ (ds:inv:SMA|STP 9000TL-20) จัดสตริงใหม่ในงานที่เปิดอยู่
- โมเดล: Muse Ember (งาน ASCS ทั่วไป)
- ไฟล์ที่สร้าง: INV_SMA_STP-9000TL-20.txt ในโฟลเดอร์งานปัจจุบันของผู้ใช้ (F:\F_Download)
- ค้าง: ยังไม่บันทึกงานที่แก้เป็นไฟล์ (อยู่ในหน้าต่างโปรแกรม) รอผู้ใช้ตรวจ/สั่งบันทึก

## 2026-12-15 (ต่อ) · ASCS ปรับจำนวนแผง + Rapid Shutdown
- งาน: ในหน้าต่าง ASCS ที่เปิดอยู่ ลดแผงเหลือ 384 (249.6 kWp) ด้วยช่องจำนวนแผงของระนาบ ใส่ Rapid Shutdown แบบ module (rsd=module ไม่ใช้ optimizer) จัดสตริงใหม่ 23 สตริง ผลตรวจ ไม่ผ่าน 23 (STRING_OCPD ฟิวส์ gPV) เตือน 24
- สถานะ: ยังไม่บันทึกเป็นไฟล์ รอผู้ใช้ตรวจในหน้าต่าง

## 2026-12-15 (ต่อ2) · ASCS ย้ายเศษแผงไปทิศใต้
- งาน: สลับแถวบางส่วน 6 แผงไปอยู่ริมใต้สุดของระนาบ (แถวเต็ม 18 แผงไปอยู่ปลายเหนือ) รวมยัง 384 แผง จัดสตริงใหม่ 23 สตริง สีตามสตริงเปิดอยู่ (ปุ่ม on)
- ขอบเขตที่ผู้ใช้กำหนด: งานนี้แค่ผังวางแผงเสนอลูกค้าก่อน เรื่องตรวจแบบ/อุปกรณ์อื่นทำต่อหลังลูกค้าอนุมัติ
- สถานะ: อยู่ในหน้าต่างโปรแกรม ยังไม่บันทึกเป็นไฟล์

## 2026-12-15 (ต่อ3) · ASCS สีตามสตริงไม่ขึ้นเพราะข้อมูลเงา
- สาเหตุ: มีข้อมูลเงา (shade) ค้าง โค้ด ModelLayer ให้สี heat ของเงามีสิทธิ์เหนือกว่าสีตามสตริง แผงเงา 0% จึงเขียวทั้งผัง
- วิธีแก้ตามโปรแกรม: กดปุ่มเงาอีกครั้งเพื่อปิด (shade.run toggle) สีตามสตริงจึงแสดง (ตรวจ instanceColor หลายสี) เปิดเงาใหม่เมื่อไรสีสตริงจะถูกทับกลับ

## 2026-12-15 (ต่อ4) · ASCS จัดเศษแผงมุมตะวันออกเฉียงใต้
- งาน: เศษ 6 แผงย้ายไปก้อนมุมตะวันออกเฉียงใต้ (แถวตะวันออกสุด เฉพาะส่วนชิดขอบใต้) แถวอื่นเต็ม 18 แถว รวม 384 แผง จัดสตริงใหม่ 23 สตริงครบ 384 สีตามสตริงแสดง (เงาปิด)
- สถานะ: ในหน้าต่างโปรแกรม ยังไม่บันทึกเป็นไฟล์ ขอบเขตเดิม: ผังเสนอเสนอลูกค้าก่อน

## 2026-12-15 (ต่อ5) · ASCS ทางเดิน 0.4 ม. + โครงสร้างรองรับ
- งาน: ตั้งทางเดินแกนแถวทุก 2 แถว กว้าง 40 ซม. (เดิม 80 ซม.) โปรแกรมวางแผงใหม่ 443 แล้วจำกัดกลับ 384 แผง เศษมุมตะวันออกเฉียงใต้เหมือนเดิม จัดสตริงใหม่ 23 สตริงรูปแบบเดิม เปิด Mountings (mountType roof-rack)
- หมายเหตุ: ระยะห่างทางเดินต่อรอบ (2 แถว) วัดจริง 5.18 ม. โปรแกรมตั้งเป็นจำนวนแผงต่อกลุ่ม ตัวเลข 4.2 ม. จึงไม่ตรงเป๊ะ ต้องให้ผู้ใช้ยืนยันวิธีตีความ
- สถานะ: ในหน้าต่าง ยังไม่บันทึกไฟล์

## 2026-12-15 (ต่อ6) · ASCS ขยายพื้นที่ตะวันออก + ทางเดินจริง
- งาน: ขยาย panelArea ทิศตะวันออก +42 ม. (v 68->110) ใส่ walkway objects 10 เส้น (กว้าง 0.4 แผ่นละ 4.2) ในช่องเว้นเดิม โปรแกรมตัดแผงชิดทางเดินบางส่วนแล้วเติมแถวตะวันออกคืนครบ 384 แผง เศษมุมตะวันออกเฉียงใต้ จัดสตริง 23 รูปแบบเดิม เปิด Mountings
- ข้อควรระวัง: วัตถุทางเดินทำให้แผงบางแถวหาย/ขยับในผัง ต้องชดเชยด้วยพื้นที่ตะวันออกเสมอ ตรวจจำนวนทุกครั้ง
- สถานะ: ในหน้าต่าง ยังไม่บันทึกไฟล์

## 2026-12-15 (ต่อ7) · ASCS แก้โปรแกรม: ทางเดินที่วาดในช่องเว้นไม่ตัดแถว + บันทึกคลิกเมนูลง RAG
- สาเหตุ: derive ส่งวัตถุ walkway เป็น blocker ให้ตัววางกริดพื้นฐานตัดแถวที่คร่อมวงแหวนในตำแหน่งก่อนเลื่อนกลุ่ม (แถวถัดจากทางเดินหายแถวละเส้น)
- แก้: derive.ts ไม่ส่ง walkway blockers ให้ layoutBuiltRoof เมื่อ walkOn (ทางเดินแกนเปิด) — applyWalkways/snapToWalks ทำงานต่อเหมือนเดิม · เพิ่ม regression test ใน walkwayBest.test.ts
- เวอร์ชัน 0.275.1 commit b299d51 pushed · typecheck/test 2541 ผ่าน/build ผ่าน · kb:check ผ่าน kb:build 484 ท่อน piBot ค้นเจอท่อนใหม่
- หมายเหตุงาน: autosave ในหน้าต่างผู้ช่วยหายตอนรีโหลดรุ่นใหม่ สร้างผังคืนจากไฟล์ต้นฉบับ+ค่าตัวอย่างของผู้ใช้ (16x24 สตริง24x16 ทางเดิน11เส้น ระยะห่างทั้งงาน 0) ทดสอบสดผ่าน 384 แผง
- ค้าง: deploy เว็บ/ตัวติดตั้งตามรอบปล่อยรุ่นยังไม่ทำ · งานในหน้าต่างยังไม่บันทึกเป็นไฟล์

## 2026-12-15 (ต่อ8) · ASCS ทางเดินในแถบออกแบบไว้ แผงต้องไม่ขยับ (แก้โปรแกรม 0.275.2)
- หลักที่ลุงพีกำหนด: แถบทางเดินในผัง = ช่องเว้นที่ออกแบบไว้ ใส่วัตถุทางเดิน+โครงสร้างรองรับลงช่องนั้นต้องอยู่กึ่งกลางแถบ และแผงทุกแผ่นต้องอยู่ตำแหน่งเดิมไม่ขยับ พิกัด/กริดของแถบทางเดินต้องไม่ส่งผลกับทางเดินจริงที่วางตำแหน่งเดียวกัน
- ตัวแก้: snapToWalks ข้ามทางเดินที่อยู่กลางแถบทางเดินแกน (inStrip) · derive ไม่ส่ง walkway blockers ให้ตัววางกริดพื้นฐานและตัวเลื่อนกลุ่มเมื่อ walkOn · ตัดเฉพาะแผงที่คร่อมทางเดินนอกแถบหลัง snap
- วิธีใช้: ตั้งระยะห่างแผงจากทางเดินที่วาด (ทั้งงาน) เป็น 0 ซม. แล้ววางทางเดินในแถบเว้น แผงจะไม่ถูกดันออก (เดิม 10 ซม. จะดูดแผงชิดทางเดิน 15 ซม.)

## 2026-12-15 (ต่อ9) · ASCS แก้โปรแกรมรอบ 2: ทางเดินในแถบออกแบบไว้ แผงไม่ขยับเลย (0.275.2)
- สาเหตุที่เหลือ: snapToWalks ดูดแผงชิดทางเดินเท่าระยะตั้งพอดี (ขยับ 0.15 ม. เมื่อระยะตั้ง 0) และ applyWalkways เปลี่ยนตำแหน่งกริดเมื่อมีวัตถุทางเดิน
- แก้: derive ทำเครื่องหมาย inStrip ให้ทางเดินที่อยู่กลางแถบทางเดินแกนจาก walkStrips -> snap ข้ามตัวนั้น แผงอยู่ตำแหน่งเดิม · applyWalkways ไม่ใช้ walkway blockers เมื่อ walkOn · หลัง snap ตัดเฉพาะทางเดินนอกแถบที่คร่อมแผง
- เทสต์: เพิ่มเคสตำแหน่งแผงต้องไม่เปลี่ยนเลยเมื่อวางทางเดินในแถบ (centers เท่าเดิม) ผ่าน · ทั้งชุด 2542 ผ่าน · commit f2b61d0 pushed · วาง dist 0.275.2 ใน ASC Studio แล้ว
- ทดสอบสด: ตั้งระยะห่างทั้งงาน 0 + วาง 11 เส้น -> ตำแหน่งแผงก่อน/หลังเท่ากันเป๊ะ (POSITIONS_UNCHANGED) แผง 384 ทางเดิน 11 สตริง 24x16
- ข้อควรระวัง: autosave ในเบราว์เซอร์หายตอนรีโหลดข้ามรุ่น ต้องรอคืนสภาพก่อน patch และบันทึกไฟล์งานหลังแก้เสร็จทุกครั้ง

## 2026-12-15 (ต่อ10) · กฎตรวจวัตถุในโปรแกรมก่อนเพิ่ม (ลุงพีสั่ง)
- ก่อนเพิ่มวัตถุใดๆ ใน ASCS ต้องตรวจก่อนว่าโปรแกรมมีวัตถุชนิดนั้นอยู่แล้วหรือไม่ เรียกว่าอะไร สร้างด้วยกลไกใด (เมนู/dispatch/ชนิดวัตถุ/ฟิลด์) ห้ามประดิษฐ์ชนิดหรือชื่อใหม่เอง
- ป้าย เรียบ บนผังคือป้ายชื่อระนาบหลังคาเรียบ ไม่ใช่วัตถุที่เลือก ให้ดูแผงรายละเอียดด้านขวา
- ตรวจแล้ว: วัตถุทางเดิน 11 เส้นที่วางไว้มีฟิลด์ตรง walkwaySegment ของโปรแกรมทุกฟิลด์ (kind walkway, wM, dM, rotDeg, path3, walkGroup, pieceLenM) โปรแกรมรู้จักเป็นทางเดินปกติ (แผงรายละเอียดแสดง ทางเดิน 6 ถูกต้อง)
- บันทึกกฎนี้ใน ascs-rag.md แล้ว (ข้อ 5 หมวดกติกาตอบและทำงาน)

## 2026-12-15 (ต่อ11) · รอ session ASCS เสร็จแล้วปล่อยรุ่นพร้อมกัน (คำสั่งลุงพี)
- สถานะงานที่รอปล่อย: โปรแกรม v0.275.2 (commit f2b61d0 pushed) แก้ทางเดินในแถบออกแบบไว้แผงไม่ขยับ + ตัววางกริดไม่ตัดแถว / v0.275.1 (b299d51) แก้ทางเดินไม่ตัดแถวเมื่อ walkOn + บันทึกคลิกเมนูลง KB
- ยังไม่ทำ: deploy เว็บ asc / ตัวติดตั้ง Setup+OCBridge / .rar / PROGRAMS.md / รีสตาร์ทเซิร์ฟเวอร์เดสก์ท็อป — รอ session ชื่อ ASCS ทำงานเสร็จก่อน แล้วปล่อยรุ่นพร้อมกันตามคำสั่งลุงพี ห้ามปล่อยแยก
- ผังในหน้าต่างผู้ช่วยล่าสุด: 384 แผง 16x24 สตริง 24x16 ทางเดินจริง 11 เส้น (กว้าง 0.4 แผ่นละ 4.2) ระยะห่างทั้งงาน 0 ซม. Mountings เปิด สีตามสตริงเปิด เงาปิด — ยังไม่บันทึกเป็นไฟล์งาน
- กฎวัตถุ: ก่อนเพิ่มวัตถุใดๆ ต้องตรวจว่าโปรแกรมมีอยู่แล้วหรือไม่ เรียกว่าอะไร สร้างด้วยกลไกใด ห้ามประดิษฐ์ชนิด/ชื่อ/ฟิลด์ใหม่ (บันทึกใน ascs-rag.md ข้อ 5 แล้ว)
