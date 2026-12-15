# ชุดติดตั้ง OpenCode (OC) สำหรับเครื่องอื่น

ติดตั้งค่าตั้ง OpenCode ชุดเดียวกับเครื่องหลัก: โมเดลฟรีเป็นค่าเริ่มต้น (Muse Ember 1.1 ฟรี),
agents `lungpee-fast / lungpee-standard / lungpee-deep / lungpee-docs` ชี้โมเดลฟรีและสลับตัวอัตโนมัติเมื่อโควต้าเต็ม,
โพลิซีโชว์เฉพาะกลุ่มฟรี, MCP `ascs / ascs-control / pi-control`, และไฟล์กฎ lungpee + ascs-rag ผ่าน instructions

## ในชุดนี้
- `opencode.template.json` — ค่าตั้งต้นแบบ (ไม่มี API key ฝังอยู่เลย อ่านคีย์จาก Environment Variables)
- `install-oc.ps1` — ตัวติดตั้ง (สำรองไฟล์เดิมก่อนเขียนทุกครั้ง)
- `oc-session-memory.snapshot.md` — สำเนาไฟล์ความจำ session ล่าสุด (ติดตั้งเฉพาะเมื่อเครื่องปลายทางยังไม่มีไฟล์นี้)

## ขั้นตอนติดตั้งเครื่องใหม่
1. ติดตั้ง OpenCode Desktop บนเครื่องนั้นก่อน
2. Clone repo หลักมาที่ `<ไดรฟ์>:\LocalAI` (laptop = `F:` · home = `C:`) — ใน repo มีโฟลเดอร์ `skills\` และโปรแกรมที่ MCP อ้างถึง
3. รันตัวติดตั้ง (เปิด PowerShell ในโฟลเดอร์นี้):
   `powershell -ExecutionPolicy Bypass -File .\install-oc.ps1`
   - สคริปต์หาไดรฟ์ LocalAI ให้เอง (F: ก่อน, ไม่เจอใช้ C:) หรือระบุเอง `-Drive F`
   - ไฟล์เดิมที่ `%USERPROFILE%\.config\opencode\opencode.json` จะถูกสำรองเป็น `.bak-<เวลา>` ก่อนเขียนทับ
4. ตั้งคีย์ฟรีของเครื่องนั้นใน Environment Variables (ระดับ User) เท่าที่มี:
   - `REQUESTY_API_KEY` — Requesty (router.eu)
   - `NVIDIA_API_KEY` — build.nvidia.com
   - `OPENROUTER_API_KEY` — openrouter.ai (ใช้รุ่น `:free` ได้แม้ไม่เติมเงิน)
   - `CLOUDFLARE_ACCOUNT_ID` (+ token ของ Workers AI ถ้าจะใช้ cf-workers-free)
   ตัวอย่าง: `[Environment]::SetEnvironmentVariable('NVIDIA_API_KEY','คีย์ของคุณ','User')`
5. รีสตาร์ท OpenCode (ปิด/เปิดแอปใหม่) แล้วทดสอบพิมพ์งานเล็ก ๆ หนึ่งงาน — โปรแกรมต้องตอบด้วย Muse Ember 1.1 ฟรีเป็นค่าเริ่มต้น และ `lungpee-fast` ตอบด้วย DeepSeek ฟรี

## หมายเหตุเฉพาะเครื่อง
- `gw-openrouter` (Lungpee Gateway พอร์ต 11435) มีเฉพาะเครื่องหลัก ถ้าเครื่องปลายทางไม่มี Gateway กลุ่มนั้นจะใช้ไม่ได้ แต่โมเดลเริ่มต้น (opencode provider) และกลุ่มฟรีอื่นยังใช้ได้ตามปกติ
- piBot ใน ASC Studio มีชุดโมเดลฟรีของตัวเองอยู่แล้ว (Gateway/OpenRouter ฟรี/Requesty/NVIDIA) ไม่ต้องตั้งซ้ำจากชุดนี้
- ไฟล์ความจำ `notify\oc-session-memory.md` เป็นของเฉพาะเครื่องตามกฎเดิม — ชุดนี้คัดลอกเฉพาะเมื่อเครื่องปลายทางยังไม่มีไฟล์
