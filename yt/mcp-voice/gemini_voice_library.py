# ============================================================================
# สร้างคลังเสียงตัวละครด้วย Gemini 3.8 Flash TTS ตาม characters.json
# เก็บตัวอย่างเสียงไว้ 2 ที่:
#   1) ห้องสมุดในเครื่อง (ค่าเริ่มต้น F:\F_Download\2d_cartoons\voice_library
#      หรือปรับด้วย env GEMINI_VOICE_LIBRARY / --out)
#   2) ลงทะเบียนเป็นโปรไฟล์เสียงในโปรแกรม YT (โฟลเดอร์ voices/<id>/ +
#      metadata.json) เพื่อเห็นและเลือกใช้ได้ในหน้าโปรแกรมทันที
# เสียงที่สร้างเป็นเสียงสตูดิโอสำเร็จรูปของ Gemini ไม่ใช่เสียงโคลนบุคคลจริง
# วิธีใช้:  python gemini_voice_library.py [--force] [--only id1,id2] [--out <โฟลเดอร์>]
# ============================================================================
import argparse
import json
import os
import shutil
import sys
import time
import uuid
import wave
from pathlib import Path

HERE = Path(__file__).resolve().parent
YT_BASE = Path(os.environ.get("YT_BASE") or HERE.parent)
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(YT_BASE))

import gemini_tts  # noqa: E402


def _machine_library_dir(override: str | None) -> Path:
    if override:
        return Path(override)
    env = os.environ.get("GEMINI_VOICE_LIBRARY")
    if env:
        return Path(env)
    default = Path(r"F:\F_Download\2d_cartoons\voice_library")
    if default.parent.exists():
        return default
    return YT_BASE / "projects" / "kaew-voice" / "gemini_library"


def _duration(path: Path) -> float:
    try:
        with wave.open(str(path)) as w:
            return round(w.getnframes() / max(1, w.getframerate()), 3)
    except Exception:
        return 0.0


def _find_profile(character_id: str) -> dict | None:
    voices_dir = YT_BASE / "voices"
    if not voices_dir.exists():
        return None
    for d in sorted(voices_dir.iterdir()):
        meta_path = d / "metadata.json"
        if d.is_dir() and meta_path.exists():
            try:
                meta = json.loads(meta_path.read_text(encoding="utf-8"))
            except Exception:
                continue
            if meta.get("character_id") == character_id:
                meta["id"] = d.name
                return meta
    return None


def _register_profile(cid: str, spec: dict, sample: Path, duration: float) -> str:
    existing = _find_profile(cid)
    pid = existing["id"] if existing else uuid.uuid4().hex[:8]
    pdir = YT_BASE / "voices" / pid
    pdir.mkdir(parents=True, exist_ok=True)
    shutil.copy2(sample, pdir / "reference.wav")
    meta = {
        "name": f"GEMINI::{cid} {spec.get('display_name', cid)}",
        "original_filename": f"gemini_{cid}.wav",
        "duration": duration,
        "created_at": time.time(),
        "source": "gemini-3.8-flash-tts generated character voice (prebuilt studio voice, not a real-person clone)",
        "gemini_voice": spec.get("gemini_voice"),
        "gemini_style": spec.get("gemini_style"),
        "character_id": cid,
    }
    (pdir / "metadata.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
    return pid


def main() -> int:
    ap = argparse.ArgumentParser(description="สร้างคลังเสียงตัวละคร Gemini 3.8 TTS")
    ap.add_argument("--force", action="store_true", help="สร้างเสียงใหม่ทับแม้มีไฟล์อยู่แล้ว")
    ap.add_argument("--only", default="", help="เฉพาะตัวละครเหล่านี้ คั่นด้วยจุลภาค")
    ap.add_argument("--out", default=None, help="โฟลเดอร์ห้องสมุดในเครื่อง (ค่าเริ่มต้น: F:\\F_Download\\2d_cartoons\\voice_library ถ้ามี)")
    args = ap.parse_args()

    chars = json.loads((HERE / "characters.json").read_text(encoding="utf-8"))
    only = {s.strip() for s in args.only.split(",") if s.strip()}
    lib_dir = _machine_library_dir(args.out)
    lib_dir.mkdir(parents=True, exist_ok=True)
    catalog = []
    for cid, spec in chars.items():
        voice = spec.get("gemini_voice")
        if not voice or (only and cid not in only):
            continue
        sample = lib_dir / f"{cid}.wav"
        if sample.exists() and sample.stat().st_size > 1000 and not args.force:
            print(f"[skip] {cid}: มีไฟล์อยู่แล้ว ({sample})")
        else:
            text = spec.get("gemini_sample_text") or ""
            if not text:
                print(f"[skip] {cid}: ไม่มี gemini_sample_text"); continue
            print(f"[gen] {cid} voice={voice} style={spec.get('gemini_style')!r}")
            gemini_tts.save_speech(text, voice, spec.get("gemini_style"), sample)
            time.sleep(6)  # เว้นจังหวะกันโควตา TTS ต่อนาทีของแผนฟรี
        dur = _duration(sample)
        pid = _register_profile(cid, spec, sample, dur)
        entry = {
            "character_id": cid, "display_name": spec.get("display_name", cid),
            "gemini_voice": voice, "gemini_style": spec.get("gemini_style"),
            "engine_primary": spec.get("engine") or "edge/clone (ดู characters.json)",
            "sample_text": spec.get("gemini_sample_text"),
            "machine_path": str(sample), "duration_sec": dur,
            "yt_profile_id": pid, "yt_profile_name": f"GEMINI::{cid} {spec.get('display_name', cid)}",
            "source": "gemini-3.8-flash-tts (prebuilt studio voice)",
        }
        catalog.append(entry)
        print(f"[ok] {cid}: {sample} ({dur}s) -> YT profile {pid}")
    (lib_dir / "voice_library.json").write_text(
        json.dumps({"generated_by": "gemini_voice_library.py", "characters": catalog}, ensure_ascii=False, indent=2),
        encoding="utf-8")
    print(f"เสร็จ {len(catalog)} ตัวละคร -> {lib_dir} + โปรไฟล์ใน YT (voices/)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
