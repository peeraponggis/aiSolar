# asca-control — คุม ASC Architect จาก OpenCode

MCP server ไม่มี dependency (Node 18+) ให้ผู้ช่วย AI ใน **OpenCode** สั่งงาน ASC Architect (ASCA) ผ่าน REST API ที่พอร์ต 11440

| เครื่องมือ | คำอธิบาย |
|---|---|
| `asca_help` | คู่มือย่อภาษาไทย |
| `asca_health` | ตรวจว่า ASCA เปิดอยู่ไหม |
| `asca_status` | สถานะเต็ม (โปรแกรมย่อย · ข้อมูลอากาศ · ค่าเริ่มต้น) |
| `asca_projects` | รายการโครงการ / ดูโครงการเดียว |
| `asca_files` | ไฟล์ CAD + งาน ASC Studio ที่นำเข้าได้ |
| `asca_yield` | คำนวณผลผลิตไฟฟ้าโซลาร์ (pvlib) |
| `asca_strings` | จัดสตริงโซลาร์ |
| `asca_sld` | สร้าง Single Line Diagram |
| `asca_import` | นำเข้างาน ASC Studio → โครงการ ASCA |
| `asca_knowledge` | คลังความรู้ ASCA (17 บทความ) |

## ตั้งค่าใน OpenCode

เพิ่มใน `opencode.json`:

```json
{
  "mcp": {
    "servers": {
      "asca-control": {
        "type": "local",
        "command": ["node", "F:/LocalAI/asca-control/src/index.mjs"],
        "protocol": "legacy"
      }
    }
  },
  "instructions": [
    "F:/LocalAI/asca-control/asca-rules.md"
  ]
}
```

## ก่อนใช้

1. เปิด ASC Architect (`pee_architec.bat` หรือ shortcut บน Desktop) ให้พอร์ต 11440 ทำงาน
2. ใน OpenCode พิมพ์ เช่น "ASCA เปิดอยู่ไหม" → ผู้ช่วยเรียก `asca_health`

## ทดสอบ

```bash
node --test test/server.test.mjs
```

## ตัวแปรสภาพแวดล้อม

| ตัวแปร | ค่าเริ่มต้น | คำอธิบาย |
|---|---|---|
| `ASCA_PORT` | `11440` | พอร์ตของ ASC Architect |
| `ASCA_ROOT` | `<ไดรฟ์>:\LocalAI\pee_architec` | โฟลเดอร์ ASCA (สำหรับอ่านคลังความรู้) |

## ที่เกี่ยวข้อง

- **ASC Architect**: `F:\LocalAI\pee_architec` (server/app.py · v0.42.0)
- **ascs-control**: `F:\LocalAI\ascs-control` (แม่แบบ MCP สำหรับ ASC Studio)
- **design-auto**: `F:\LocalAI\aiSolar\design-auto` (ASC Studio)
