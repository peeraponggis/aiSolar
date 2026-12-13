# yt-voice MCP — ต่อท่อเสียงพากย์/โคลนเสียงของ YT ให้ OpenCode

เซิร์ฟเวอร์ MCP แบบ stdio (เขียนด้วย Python stdlib ล้วน ไม่ต้องลงแพ็กเกจเพิ่ม)
ที่เรียกใช้โค้ดเดิมของโปรแกรม YT Shorts ทั้งหมด: เสียงพื้นฐาน edge-tts, โคลน OpenVoice V2
และโคลนตรง F5-TTS-THAI ผ่านงานสร้างเสียงตาม**บุคลิกตัวละคร**ที่กำหนดใน `characters.json`

## เครื่องมือ (7 ตัว)

| เครื่องมือ | ทำอะไร |
|---|---|
| `yt_list_engines` | สถานะเอนจินโคลนทั้งสองตัว + เสียงพื้นฐานที่มี |
| `yt_list_voice_profiles` | รายการโปรไฟล์เสียงโคลนที่บันทึกไว้ พร้อมสถานะไฟล์อ้างอิงใช้ได้จริงไหม |
| `yt_list_characters` | ดูสเปกเสียงตามตัวละครปัจจุบัน |
| `yt_set_character_clone` | ผูก/ถอดโปรไฟล์โคลนให้ตัวละคร (ตั้งเอนจินและค่า tau ได้) |
| `yt_preview_character_voice` | สร้างเสียงตัวอย่างหนึ่งประโยคตามบุคลิกตัวละคร (โคลนถ้าผูกไว้) |
| `yt_clone_audio` | แปลงไฟล์เสียงพื้นฐานเดิมให้เป็นน้ำเสียงโคลน (OpenVoice) ความยาวเท่าเดิมเป๊ะ |
| `yt_generate_dialogue` | สร้างเสียงบทสนทนาหลายบรรทัด แยกเสียง/โคลนรายตัวละครได้ พร้อมคำนวณเวลาเริ่มสะสมและเขียน `dialogue.json` |

## ตัวละครตั้งต้น (`characters.json`)

- `male_lead` ชาย — เสียงนิวัตน์ + โคลนโปรไฟล์ `2798236b` (NiwatClone) ผ่าน OpenVoice, tau 0.3
- `female_lead` หญิง — เสียงเปรมวดีมาตรฐาน (ยังไม่ผูกโคลน)
- `kaew_horse` แก้วหน้าม้าร่างม้า — เปรมวดีโทน energetic รวม +12% / +8Hz (ซุกซนพลังสูง)
- `kaew_beauty` แก้วหน้าม้าร่างงาม — เปรมวดี −12% / −4Hz (สง่านุ่มช้า)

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

## ข้อควรทราบ

- โปรไฟล์เสียงที่ไม่มีไฟล์อ้างอิง (`usable=false`) จะใช้โคลนไม่ได้ — อัปโหลดไฟล์เสียงกลับเข้าไปในโปรไฟล์นั้นในหน้าโปรแกรมก่อน
- โคลนเฉพาะเสียงที่เจ้าของเสียงอนุญาตให้ใช้เท่านั้น การบันทึกโปรไฟล์ในโปรแกรมไม่มีช่องบันทึกคำยินยอม ให้เช็กสิทธิ์ก่อนใช้เชิงพาณิชย์ทุกครั้ง
- เสียงที่สร้างจะถูกเก็บใต้ `projects\<ชื่อโปรเจกต์>\audio\` (พรีวิวอยู่ `projects\kaew-voice\audio\previews\`)
