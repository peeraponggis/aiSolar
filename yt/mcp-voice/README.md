# yt-voice MCP — ต่อท่อเสียงพากย์/โคลนเสียงของ YT ให้ OpenCode

เซิร์ฟเวอร์ MCP แบบ stdio (เขียนด้วย Python stdlib ล้วน ไม่ต้องลงแพ็กเกจเพิ่ม)
ที่เรียกใช้โค้ดเดิมของโปรแกรม YT Shorts ทั้งหมด: เสียงพื้นฐาน edge-tts, โคลน OpenVoice V2,
โคลนตรง F5-TTS-THAI และเสียงตัวละคร **Gemini 3.8 Flash TTS**
ตามบุคลิกตัวละครที่กำหนดใน `characters.json`

## เครื่องมือ (9 ตัว)

| เครื่องมือ | ทำอะไร |
|---|---|
| `yt_list_engines` | สถานะเอนจินโคลนทั้งสองตัว + เสียงพื้นฐานที่มี |
| `yt_list_voice_profiles` | รายการโปรไฟล์เสียงโคลนที่บันทึกไว้ พร้อมสถานะไฟล์อ้างอิงใช้ได้จริงไหม |
| `yt_list_characters` | ดูสเปกเสียงตามตัวละครปัจจุบัน |
| `yt_set_character_clone` | ผูก/ถอดโปรไฟล์โคลนให้ตัวละคร (ตั้งเอนจินและค่า tau ได้) |
| `yt_preview_character_voice` | สร้างเสียงตัวอย่างหนึ่งประโยคตามบุคลิกตัวละคร (โคลนถ้าผูกไว้, Gemini ถ้าตั้ง engine=gemini) |
| `yt_clone_audio` | แปลงไฟล์เสียงพื้นฐานเดิมให้เป็นน้ำเสียงโคลน (OpenVoice) ความยาวเท่าเดิมเป๊ะ |
| `yt_generate_dialogue` | สร้างเสียงบทสนทนาหลายบรรทัด แยกเสียง/โคลนรายตัวละครได้ พร้อมคำนวณเวลาเริ่มสะสมและเขียน `dialogue.json` |
| `yt_list_gemini_voices` | รายการเสียงตัวละคร Gemini ที่มีในเครื่อง (เสียงสตูดิโอ+สไตล์, ไฟล์ตัวอย่าง, โปรไฟล์ใน YT) |
| `yt_gemini_speak` | สร้างเสียงหนึ่งประโยคด้วยเสียงตัวละคร Gemini 3.8 TTS ของตัวละครนั้น |

## เสียงตัวละคร Gemini 3.8 Flash TTS

ตามคู่มือนักพัฒนา (`aistudio.google.com/learn/gemini-3.8-flash-tts-developer-guide`):
บทพูด (`text`) เป็นข้อความล้วนที่ต้องพูดจริงทั้งหมด ห้ามยัดคำสั่งกำกับลงในบท —
อารมณ์/จังหวะทั้งประโยคใส่ใน `speech_metadata.style` แยกต่างหาก และเสียงแทรก
เฉพาะจุดใช้แท็กมุมแหลมในบท เช่น `<laugh>`, `<short pause>` ส่วนบุคลิกถาวร
(อายุ น้ำเสียง) อยู่ในตัวเสียงสตูดิโอที่เลือก ไม่ใช่ในสไตล์

ตัวละครที่มีเสียง Gemini พร้อมใช้ (กำหนดใน `characters.json` ฟิลด์ `gemini_voice`/`gemini_style`):
ชาย (Puck), หญิง (Kore), แก้วหน้าม้าร่างม้า (Laomedeia), แก้วหน้าม้าร่างงาม (Vindemiatrix),
ผู้บรรยายชาย (Charon), ผู้บรรยายหญิง (Erinome), คุณลุงอบอุ่น (Algenib),
เด็กหญิงร่าเริง (Leda), ตัวร้ายหญิง (Pulcherrima), เจ้าชาย (Orus)

สร้าง/อัปเดตตัวอย่างเสียงทุกตัวด้วยสคริปต์ `gemini_voice_library.py` — ไฟล์เสียงเก็บที่
ห้องสมุดในเครื่อง (ค่าเริ่มต้น `F:\F_Download\2d_cartoons\voice_library` ปรับได้ด้วย
env `GEMINI_VOICE_LIBRARY`) และลงทะเบียนเป็นโปรไฟล์ใน YT (`voices/<id>/` ชื่อขึ้นต้น
`GEMINI::`) ให้เห็นและเลือกใช้ในหน้าโปรแกรมได้ทันที โควตาแผนฟรีมีจำกัดต่อนาที
สคริปต์จะเว้นจังหวะและลองใหม่ให้อัตโนมัติเมื่อเจอ HTTP 429

เสียงเหล่านี้เป็นเสียงสตูดิโอสำเร็จรูปของ Gemini ไม่ใช่เสียงโคลนบุคคลจริง —
ใช้สร้างเสียงได้เลยโดยไม่ต้องมีไฟล์อ้างอิงหรือคำยินยอมของบุคคล

## ตัวละครตั้งต้น (`characters.json`)

- `male_lead` ชาย — เสียงนิวัตน์พื้นฐาน + โคลนโปรไฟล์ `2798236b` (NiwatClone) ผ่าน OpenVoice, tau 0.3 (Gemini: Puck)
- `female_lead` หญิง — เสียงเปรมวดีมาตรฐาน (Gemini: Kore)
- `kaew_horse` แก้วหน้าม้าร่างม้า — เปรมวดีโทน energetic รวม +12% / +8Hz (Gemini: Laomedeia)
- `kaew_beauty` แก้วหน้าม้าร่างงาม — เปรมวดี −12% / −4Hz (Gemini: Vindemiatrix)
- ตัวละครอื่น (ผู้บรรยายชาย/หญิง, คุณลุง, เด็กหญิง, ตัวร้าย, เจ้าชาย) — ใช้ Gemini เป็นทางหลัก (`engine: "gemini"`)

ปรับบุคลิกได้ในไฟล์นี้โดยตรง หรือเรียก `yt_set_character_clone` ผ่าน MCP

## ลงทะเบียนกับ OpenCode (ทำไว้แล้วบนเครื่องนี้)

```powershell
$py = "C:\Users\Lenovo\AppData\Local\Programs\Python\Python312\python.exe"  # ปรับตามเครื่อง
opencode mcp add ytvoice --global `
  --env PYTHONIOENCODING=utf-8 --env PYTHONDONTWRITEBYTECODE=1 --env YT_BASE=F:\LocalAI\yt `
  -- $py "F:\LocalAI\yt\mcp-voice\server.py"
opencode mcp list   # ต้องโชว์ ytvoice connected
```

ข้อกำหนดแวดล้อม: Python ของเครื่องต้องมี `edge-tts` และ `python-dotenv` (อยู่ใน
`requirements.txt` ของโปรแกรมอยู่แล้ว) ส่วนเอนจินโคลนใช้ venv แยกเดิมของโปรแกรม
(`.venv-clone` / `.venv-f5`) ผ่าน subprocess เหมือนหน้าจอโปรแกรมทุกประการ
ฟีเจอร์ Gemini ใช้คีย์จาก env `GEMINI_API_KEY`/`GOOGLE_API_KEY` หรือไฟล์ `.env` ของโปรแกรม

## ข้อควรทราบ

- โปรไฟล์เสียงที่ไม่มีไฟล์อ้างอิง (`usable=false`) จะใช้โคลนไม่ได้ — อัปโหลดไฟล์เสียงกลับเข้าไปในโปรไฟล์นั้นในหน้าโปรแกรมก่อน
- โคลนเฉพาะเสียงที่เจ้าของเสียงอนุญาตให้ใช้เท่านั้น การบันทึกโปรไฟล์ในโปรแกรมไม่มีช่องบันทึกคำยินยอม ให้เช็กสิทธิ์ก่อนใช้เชิงพาณิชย์ทุกครั้ง
- เสียงที่สร้างจะถูกเก็บใต้ `projects\<ชื่อโปรเจกต์>\audio\` (พรีวิวอยู่ `projects\kaew-voice\audio\previews\`)
