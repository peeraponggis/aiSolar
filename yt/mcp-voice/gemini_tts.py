# ============================================================================
# Gemini 3.8 Flash TTS — สร้างเสียงตัวละครตามคู่มือนักพัฒนา
# (https://aistudio.google.com/learn/gemini-3.8-flash-tts-developer-guide)
#
# หลักการจากคู่มือ:
#   text          = บทพูดล้วน ๆ (verbatim) ห้ามยัดคำสั่งกำกับลงไป ไม่งั้นถูกอ่านออกเสียง
#   speechMetadata.style = อารมณ์/จังหวะการพูดทั้งประโยค (สั้น ๆ)
#   inline tags   = เสียงแทรก ณ จุดนั้น เช่น <laugh> <short pause>
#   voice         = เสียงสตูดิโอสำเร็จรูป (30 เสียง) ผ่าน speechConfig.voiceConfig.voice
# ผลลัพธ์ unary เป็นไฟล์ WAV สมบูรณ์ (16-bit PCM 24kHz mono) จาก base64 ใน inlineData
# คีย์อ่านจาก env GEMINI_API_KEY/GOOGLE_API_KEY หรือไฟล์ .env ของโปรแกรม YT
# (ไม่พิมพ์คีย์ออกมา) ผ่าน generativelanguage API (AI Studio API key)
# โควตาแผนฟรีจำกัดต่อนาที: ถ้าเจอ HTTP 429/5xx จะเว้นระยะแล้วลองใหม่ให้อัตโนมัติ
# ============================================================================
import base64
import io
import json
import os
import sys
import time
import urllib.error
import urllib.request
import wave
from pathlib import Path

HERE = Path(__file__).resolve().parent
YT_BASE = Path(os.environ.get("YT_BASE") or HERE.parent)
MODEL = "gemini-3.8-flash-tts"
ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash-tts:generateContent"


def _key_from_env_file() -> str:
    try:
        lines = (YT_BASE / ".env").read_text(encoding="utf-8", errors="replace").splitlines()
    except OSError:
        return ""
    found = {}
    for line in lines:
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            found[k.strip()] = v.strip().strip('"').strip("'")
    return found.get("GEMINI_API_KEY") or found.get("GOOGLE_API_KEY") or ""


def get_key() -> str:
    return (os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
            or _key_from_env_file() or "")


def _body(text: str, voice: str, style: str | None) -> dict:
    part = {"text": text}
    if style:
        part["speechMetadata"] = {"style": style}
    return {"contents": [{"role": "user", "parts": [part]}],
            "generationConfig": {"responseModalities": ["AUDIO"],
                                 "speechConfig": {"voiceConfig": {"voice": voice}}}}


def _post(body: dict, key: str) -> bytes:
    req = urllib.request.Request(
        ENDPOINT, data=json.dumps(body).encode("utf-8"), method="POST",
        headers={"Content-Type": "application/json", "X-goog-api-key": key})
    with urllib.request.urlopen(req, timeout=180) as resp:
        data = json.loads(resp.read().decode("utf-8", "replace"))
    for cand in data.get("candidates") or []:
        for part in ((cand.get("content") or {}).get("parts") or []):
            inline = part.get("inlineData") or part.get("inline_data") or {}
            b64 = inline.get("data")
            if b64:
                return base64.b64decode(b64)
            if part.get("text"):
                raise RuntimeError(f"API ตอบกลับเป็นข้อความแทนเสียง: {part['text'][:200]}")
    raise RuntimeError(f"API ไม่ได้ส่งข้อมูลเสียงกลับมา: {json.dumps(data)[:400]}")


def _to_wav_bytes(raw: bytes) -> bytes:
    """WAV อยู่แล้วคืนตรง ๆ; ถ้าเป็น PCM ดิบ (L16) ให้ห่อเป็น WAV 24kHz mono ให้"""
    if raw[:4] == b"RIFF":
        return raw
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(24000)
        w.writeframes(raw)
    return buf.getvalue()


def generate_speech_wav(text: str, voice: str, style: str | None = None) -> bytes:
    """สร้างเสียงหนึ่งประโยค คืนค่าเป็น bytes ของไฟล์ WAV (24kHz mono)"""
    key = get_key()
    if not key:
        raise RuntimeError("ไม่พบ API key: ตั้งค่า env GEMINI_API_KEY/GOOGLE_API_KEY "
                           "หรือใส่ GOOGLE_API_KEY ในไฟล์ .env ของโฟลเดอร์ YT ก่อน")
    last_error = None
    for attempt in range(5):
        try:
            raw = _post(_body(text, voice, style), key)
            return _to_wav_bytes(raw)
        except urllib.error.HTTPError as e:
            detail = ""
            try:
                detail = e.read().decode("utf-8", "replace")[:300]
            except Exception:
                pass
            last_error = f"HTTP {e.code}: {detail}"
            if e.code in (429, 500, 502, 503, 504) and attempt < 4:
                wait = 15 * (2 ** attempt)
                print(f"[gemini_tts] ติดโควตา/เซิร์ฟเวอร์ ({e.code}) รอ {wait} วิแล้วลองใหม่...", file=sys.stderr, flush=True)
                time.sleep(wait)
                continue
            break
        except Exception as e:  # noqa: BLE001
            last_error = str(e)
            if attempt < 4:
                time.sleep(10 * (2 ** attempt))
                continue
            break
    raise RuntimeError(f"สร้างเสียงด้วย Gemini ไม่สำเร็จ: {last_error}")


def save_speech(text: str, voice: str, style: str | None, out_path: str | Path) -> Path:
    out = Path(out_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_bytes(generate_speech_wav(text, voice, style))
    return out
