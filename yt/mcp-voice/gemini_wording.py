# ============================================================================
# สร้าง wording กลางสำหรับบันทึกเสียงพื้นฐาน (ใช้ได้ทุกคลิป) ผ่าน Gemini API
# ปลายทางเดียวกับ curl ตัวอย่าง:
#   POST https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent
#   Header: X-goog-api-key: <key>
# คีย์อ่านจาก (ตามลำดับ): env GEMINI_API_KEY / GOOGLE_API_KEY, หรือไฟล์
# <YT>/.env (GOOGLE_API_KEY / GEMINI_API_KEY) — โปรแกรมนี้ไม่พิมพ์คีย์ออกมา
# ผลลัพธ์: เขียนไฟล์ wording_neutral.txt ข้างสคริปต์นี้ และพิมพ์ข้อความให้ดู
# ============================================================================
import json
import os
import sys
import urllib.request
import urllib.error
from pathlib import Path

HERE = Path(__file__).resolve().parent
YT_BASE = Path(os.environ.get("YT_BASE") or HERE.parent)
ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent"

PROMPT = """จงเขียน wording ภาษาไทย 2 ส่วนต่อไปนี้ให้พร้อมใช้บันทึกเสียงพื้นฐานไปใช้พากย์เสียงได้ทุกคลิป โดยผลลัพธ์ใช้ข้อความล้วน ห้ามใส่คำอธิบายเพิ่มนอกหัวข้อ

ส่วนที่ 1: คำยินยอมอ่านบันทึกเสียง (แบบสั้น อ่านจบในประมาณ 20 วินาที) ให้ 2 แบบคือแบบผู้ชาย (ผม/ครับ) และแบบผู้หญิง (ดิฉัน/ค่ะ) โดยใช้ช่องว่าง [ชื่อ-นามสกุล] และ [ชื่อผู้รับอนุญาต/ชื่อช่อง] แทนข้อมูลจริง ห้ามใส่ชื่อเรื่องเฉพาะลงในคำยินยอม

ส่วนที่ 2: บทอ่านตัวอย่างเสียงกลาง ความยาวอ่านประมาณ 90 วินาที โทนเป็นกลางแบบเล่าเรื่องให้ความรู้ ใช้ได้ทุกคลิป ไม่ผูกกับเรื่องใดเรื่องหนึ่ง โดย:
- ประโยคแรกเป็นประโยคเปิดตัวแนะนำตัวที่อ่านจบในประมาณ 8 วินาที ให้ 2 แบบ (ชาย ผม/ครับ, หญิง ดิฉัน/ค่ะ) โดยใช้ [ชื่อ] แทนชื่อจริง
- เนื้อเรื่องที่เหลือเป็นข้อความเดียวกันทั้งสองแบบ ไม่ต้องแยกฉบับชาย/หญิง
- ครอบคลุมเสียงวรรณยุกต์ไทยครบทั้ง 5 เสียง มีประโยคคำถาม ประโยคอุทาน และประโยคธรรมดา
- มีตัวเลขและวันที่เขียนเป็นคำอ่านไทย (เช่น ราคา ร้อยละ วันที่ เดือน ปี พ.ศ.)
- เนื้อหาเป็นเรื่องทั่วไป เช่น ธรรมชาติ อาหาร เทคโนโลยี การเดินทาง การเรียนรู้ ไม่ใส่ชื่อบุคคลหรือชื่อรายการที่มีอยู่จริง
- ประโยคสุดท้ายเป็นประโยคปิดขอบคุณและบอกลาแบบกลาง ๆ

จัดรูปแบบด้วยหัวข้อ "ส่วนที่ 1 คำยินยอม" และ "ส่วนที่ 2 บทอ่านตัวอย่างกลาง" และวงเล็บกำกับเฉพาะ [ชื่อ] [ชื่อผู้รับอนุญาต/ชื่อช่อง] เท่านั้น"""


def _key_from_env_file() -> str:
    env_path = YT_BASE / ".env"
    try:
        lines = env_path.read_text(encoding="utf-8", errors="replace").splitlines()
    except OSError:
        return ""
    found = {}
    for line in lines:
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        found[k.strip()] = v.strip().strip('"').strip("'")
    return found.get("GEMINI_API_KEY") or found.get("GOOGLE_API_KEY") or ""


def _get_key() -> str:
    return (os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
            or _key_from_env_file() or "")


def main() -> int:
    out_path = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE / "wording_neutral.txt"
    key = _get_key()
    if not key:
        print("ไม่พบ API key: ตั้งค่า env GEMINI_API_KEY (หรือ GOOGLE_API_KEY) "
              "หรือใส่ GOOGLE_API_KEY ไว้ในไฟล์ .env ของโฟลเดอร์ YT ก่อนรัน แล้วลองใหม่", file=sys.stderr)
        return 2
    body = {"contents": [{"parts": [{"text": PROMPT}]}]}
    req = urllib.request.Request(
        ENDPOINT, data=json.dumps(body).encode("utf-8"), method="POST",
        headers={"Content-Type": "application/json", "X-goog-api-key": key})
    try:
        with urllib.request.urlopen(req, timeout=120) as resp:
            data = json.loads(resp.read().decode("utf-8", "replace"))
    except urllib.error.HTTPError as e:
        detail = e.read().decode("utf-8", "replace")[:500] if e.fp else ""
        print(f"Gemini API ตอบกลับ HTTP {e.code}: {detail}", file=sys.stderr)
        return 1
    except Exception as e:  # noqa: BLE001
        print(f"เรียก Gemini API ไม่สำเร็จ: {e}", file=sys.stderr)
        return 1
    texts = []
    for cand in data.get("candidates") or []:
        for part in ((cand.get("content") or {}).get("parts") or []):
            if part.get("text"):
                texts.append(part["text"])
    result = "\n".join(texts).strip()
    if not result:
        print("Gemini ตอบกลับมาโดยไม่มีข้อความ", file=sys.stderr)
        return 1
    out_path.write_text(result + "\n", encoding="utf-8")
    print(result)
    print(f"\n[บันทึกที่] {out_path}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
