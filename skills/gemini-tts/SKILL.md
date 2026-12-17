---
name: gemini-tts
description: ใช้ทุกครั้งที่ต้องสร้างเสียงตัวละคร/เสียงพากย์ด้วย Gemini 3.8 Flash TTS (Google AI Studio) — ออกแบบเสียงตามบุคลิก สร้างเสียงตัวอย่างหลายตัวละคร เก็บคลังเสียงไว้ใช้เลือกตามตัวละคร หรือสร้างบทสนทนาหลายเสียงพูด โดยแยกบทพูดออกจากสไตล์ตามคู่มือนักพัฒนา
---

# Gemini 3.8 Flash TTS — สร้างเสียงตัวละครตามบุคลิก

อ้างอิงวิธีจากคู่มือนักพัฒนา: https://aistudio.google.com/learn/gemini-3.8-flash-tts-developer-guide

## หลักการ 3 ส่วน (สำคัญที่สุด — ทำผิดวิธีนี้เสียงจะเพี้ยน)

| ส่วน | ช่องใน API | หน้าที่ |
|---|---|---|
| **Cast (เสียง)** | `speechConfig.voiceConfig.voice` | บุคลิกถาวรของตัวละคร: เลือกเสียงสตูดิโอสำเร็จรูป 30 เสียง หรือออกแบบเสียงใหม่ (Voice Design) |
| **Direct (สไตล์)** | `speechMetadata.style` ต่อท่อนพูด | อารมณ์/จังหวะทั้งประโยค เช่น `"cheerful and friendly"`, `"whispered urgently"` — สั้น ๆ พอ |
| **Speech (บทพูด)** | `text` | บทพูดล้วน ๆ ที่ต้องพูดจริงทั้งหมด + แท็กเสียงเฉพาะจุด `<laugh>`, `<short pause>`, `<gasp>` ใส่ตรงจุดที่เกิดเสียง |

กฎเหล็กจากคู่มือ:
- **ห้ามยัดคำสั่งกำกับลงใน `text`** (เช่น "Say cheerfully:") — `text` ถูกถือเป็นบทพูดแบบ verbatim จะถูกอ่านออกเสียงและทำให้เสียง drift
- บุคลิกถาวร (วัย เพศ น้ำเสียง) อยู่ใน**ตัวเสียง** ไม่ใช่ใน style — style เปลี่ยนอารมณ์เฉพาะประโยคเท่านั้น
- ทดสอบด้วย style ว่างก่อนเสมอ ประโยคส่วนใหญ่ไม่ต้องใส่ style เลยก็ออกมาดี เพิ่ม style สั้น ๆ เฉพาะจังหวะที่ต้องการ

## โมดูลและคลังเสียงบนเครื่องนี้

- โมดูลสร้างเสียง: `F:\LocalAI\yt\mcp-voice\gemini_tts.py`
  (`generate_speech_wav(text, voice, style)` / `save_speech(...)` คืนไฟล์ WAV 24kHz mono)
  เรียก `POST https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash-tts:generateContent`
  ด้วย header `X-goog-api-key` — คีย์อ่านจาก env `GEMINI_API_KEY`/`GOOGLE_API_KEY`
  หรือไฟล์ `.env` ของโปรแกรม YT (**ห้ามพิมพ์/ส่งต่อคีย์**) และลองใหม่เองเมื่อเจอ HTTP 429
- ทะเบียนตัวละคร: `F:\LocalAI\yt\mcp-voice\characters.json` — ทุกตัวมี
  `gemini_voice` (ชื่อเสียงสตูดิโอ), `gemini_style`, `gemini_sample_text`
- สร้างตัวอย่างเสียงทุกตัวและลงทะเบียนเข้า YT ด้วย:
  `python F:\LocalAI\yt\mcp-voice\gemini_voice_library.py [--force] [--only id,...]`
  ผลลัพธ์: ห้องสมุดในเครื่อง `F:\F_Download\2d_cartoons\voice_library\<id>.wav` (+ `voice_library.json`)
  และโปรไฟล์ใน YT (`yt\voices\<id>\` ชื่อขึ้นต้น `GEMINI::`) ให้เลือกใช้ในหน้าโปรแกรมได้ทันที
- ผ่าน MCP (เซิร์ฟเวอร์ `ytvoice` ใน OpenCode): `yt_list_gemini_voices` ดูคลังเสียง,
  `yt_gemini_speak` สั่งตัวละครพูดหนึ่งประโยค, ตัวละครที่ตั้ง `"engine": "gemini"` ใน
  `characters.json` จะใช้เสียงนี้ใน `yt_preview_character_voice` / `yt_generate_dialogue` โดยอัตโนมัติ

## เสียงสตูดิโอ (30 เสียง) — เลือกตามลักษณ์

Achernar (Soft) · Achird (Friendly) · Algenib (Gravelly) · Algieba (Smooth) · Alnilam (Firm) ·
Aoede (Breezy) · Autonoe (Bright) · Callirrhoe (Easy-going) · Charon (Informative) ·
Despina (Smooth) · Enceladus (Breathy) · Erinome (Clear) · Fenrir (Excitable) ·
Gacrux (Mature) · Iapetus (Clear) · Kore (Firm) · Laomedeia (Upbeat) · Leda (Youthful) ·
Orus (Firm) · Puck (Upbeat) · Pulcherrima (Forward) · Rasalgethi (Informative) ·
Sadachbia (Lively) · Sadaltager (Knowledgeable) · Schedar (Even) · Sulafat (Warm) ·
Umbriel (Easy-going) · Vindemiatrix (Gentle) · Zephyr (Bright) · Zubenelgenubi (Casual)

## ตัวอย่างการเรียก (REST)

```json
{
  "contents": [{"role": "user", "parts": [{
    "text": "<laugh> ฮ่า ๆ ฉันเองแหละ!",
    "speechMetadata": {"style": "excited, playful and energetic"}
  }]}],
  "generationConfig": {
    "responseModalities": ["AUDIO"],
    "speechConfig": {"voiceConfig": {"voice": "Laomedeia"}}
  }
}
```

ผลลัพธ์ unary เป็น WAV สมบูรณ์ใน `candidates[0].content.parts[0].inlineData.data` (base64) — เขียนตรงเป็นไฟล์ `.wav` ได้เลย (ถ้าเป็น PCM ดิบ L16 ให้ห่อด้วย wave header 24kHz mono ก่อนใช้)

## ข้อจำกัดที่ต้องรู้

- บทสนทนาหลายผู้พูดในคำขอเดียวทำได้สูงสุด **2 เสียง (prebuilt)** + ต้องแยก `speech_metadata.speaker` รายเทิร์น; เกิน 2 ตัวละครให้สร้างรายเทิร์นแล้วต่อเสียงเอง (วิธีเดียวกับที่ pipeline ของเราทำ)
- ห้ามใส่ `temperature`/`topP`/`topK` (API ตอบ INVALID_ARGUMENT)
- โควตาแผนฟรีจำกัดต่อนาที — เจอ 429 ให้เว้นจังหวะแล้วลองใหม่ (โมดูลมี retry/backoff ให้แล้ว)
- เสียงเหล่านี้เป็นเสียงสตูดิโอสำเร็จรูปของ Google **ไม่ใช่เสียงโคลนบุคคลจริง** — ใช้สร้างเสียงตัวละครได้ตามเงื่อนไขผู้ให้บริการ โดยไม่ต้องมีไฟล์อ้างอิงหรือคำยินยอมของบุคคลใด ๆ
