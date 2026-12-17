# ============================================================================
# yt-voice MCP server
# ต่อท่อเสียงพากย์/โคลนเสียงของ YT Shorts Automation ให้ OpenCode (และ MCP
# client อื่น) เรียกใช้ตามบุคลิกตัวละครได้ โดยใช้โค้ดเดิมของโปรแกรมทั้งหมด:
#   - เสียงพื้นฐาน edge-tts (scripts.generate_audio: VOICES/TONE_PRESETS)
#   - โคลน OpenVoice V2 (scripts.voice_clone)
#   - โคลนตรง F5-TTS-THAI (scripts.f5_clone)
#   - โปรไฟล์เสียงที่บันทึกไว้ในโฟลเดอร์ voices/ ของโปรแกรม
# ตัวเซิร์ฟเวอร์ใช้ JSON-RPC over stdio แบบ stdlib ล้วน (ไม่ต้องลงแพ็กเกจเพิ่ม)
# ข้อความทั้งหมดที่พิมพ์ลง stdout ระหว่างทำงานจะถูกเบนไป stderr เพื่อไม่ให้
# รบกวนโปรโตคอล MCP
# ============================================================================
import asyncio
import contextlib
import json
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
YT_BASE = Path(os.environ.get("YT_BASE") or HERE.parent)
CHARACTERS_PATH = HERE / "characters.json"
OUT_ROOT = Path(os.environ.get("YT_VOICE_OUT") or (YT_BASE / "projects" / "kaew-voice" / "audio"))
sys.path.insert(0, str(YT_BASE))


def _ffmpeg() -> str:
    env = os.environ.get("FFMPEG_PATH")
    candidates = [env, str(YT_BASE.parent / "tools" / "ffmpeg" / "ffmpeg.exe"), shutil.which("ffmpeg")]
    for c in candidates:
        if c and Path(c).exists():
            return c
    return candidates[1] or "ffmpeg"


def _log(*args):
    print("[yt-voice]", *args, file=sys.stderr, flush=True)


def _load_characters() -> dict:
    with open(CHARACTERS_PATH, "r", encoding="utf-8") as f:
        return json.load(f)


def _save_characters(data: dict) -> None:
    with open(CHARACTERS_PATH, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


def _duration(path: str) -> float:
    try:
        from scripts.utils import get_audio_duration
        return round(float(get_audio_duration(path) or 0.0), 3)
    except Exception:
        return 0.0


def _to_wav48k(src: str, dst: str) -> str:
    Path(dst).parent.mkdir(parents=True, exist_ok=True)
    r = subprocess.run([_ffmpeg(), "-y", "-v", "error", "-i", src, "-ar", "48000",
                        "-ac", "1", "-acodec", "pcm_s16le", dst],
                       capture_output=True, timeout=180)
    if r.returncode != 0 or not os.path.exists(dst) or os.path.getsize(dst) <= 100:
        raise RuntimeError(f"แปลงเสียงเป็น WAV ไม่สำเร็จ: {(r.stderr or b'').decode('utf-8', 'replace')[-300:]}")
    return dst


def _final_rate_pitch(spec: dict) -> tuple[str, str]:
    from scripts.generate_audio import TONE_PRESETS, _fmt_pitch, _fmt_rate
    preset = TONE_PRESETS.get(spec.get("tone") or "normal", TONE_PRESETS["normal"])
    rate = max(-50, min(50, int(spec.get("rate") or 0) + int(preset.get("base_rate") or 0)))
    pitch = max(-50, min(50, int(spec.get("pitch") or 0) + int(preset.get("base_pitch") or 0)))
    return _fmt_rate(rate), _fmt_pitch(pitch)


def _process_text(text: str) -> str:
    from scripts.generate_audio import _clean_script_for_tts, apply_replacements, load_replacements
    return apply_replacements(_clean_script_for_tts(text), load_replacements())


async def _edge_to_wav(text: str, voice_name: str, rate: str, pitch: str, out_wav: str) -> None:
    from scripts.generate_audio import _tts_with_retry
    Path(out_wav).parent.mkdir(parents=True, exist_ok=True)
    tmp_mp3 = out_wav + ".base.mp3"
    try:
        await _tts_with_retry(text, voice_name, tmp_mp3, rate, pitch)
        _to_wav48k(tmp_mp3, out_wav)
    finally:
        try:
            os.remove(tmp_mp3)
        except OSError:
            pass


async def _synth_line(spec: dict, text: str, out_wav: str) -> dict:
    """สร้างเสียงหนึ่งบรรทัดตามสเปกตัวละคร (โคลนถ้าผูกโปรไฟล์ไว้ ไม่งั้นเสียงพื้นฐาน)."""
    from scripts.generate_audio import VOICES, _polish_audio
    processed = _process_text(text)
    if not processed:
        raise ValueError("ข้อความว่างหลังทำความสะอาดสำหรับ TTS")
    Path(out_wav).parent.mkdir(parents=True, exist_ok=True)
    rate_s, pitch_s = _final_rate_pitch(spec)
    voice_name = VOICES.get(spec.get("base_voice") or "female", VOICES["female"])
    notes: list[str] = []
    clone_id = (spec.get("clone_profile_id") or "").strip()
    engine = (spec.get("clone_engine") or "openvoice").strip().lower()
    tau = float(spec.get("tau") or 0.3)
    ref_path = None
    if clone_id:
        from scripts.voice_clone import get_reference_path
        ref_path = get_reference_path(clone_id)
        if not ref_path:
            notes.append(f"โปรไฟล์โคลน {clone_id} ไม่มีไฟล์เสียงอ้างอิงที่ใช้งานได้ — ใช้เสียงพื้นฐานแทน")

    # Gemini 3.8 TTS: ตัวละครที่ engine=gemini ใช้เสียงสตูดิโอ + style ตามคู่มือ
    if (spec.get("engine") or "").strip().lower() == "gemini" and spec.get("gemini_voice"):
        try:
            import gemini_tts
            wav_bytes = await asyncio.to_thread(
                gemini_tts.generate_speech_wav, processed, spec["gemini_voice"], spec.get("gemini_style"))
            Path(out_wav).write_bytes(wav_bytes)
            await asyncio.to_thread(_polish_audio, out_wav)
            return {"engine_used": "gemini-3.8-flash-tts", "voice": spec["gemini_voice"],
                    "style": spec.get("gemini_style"), "rate": rate_s, "pitch": pitch_s, "notes": notes}
        except Exception as e:  # noqa: BLE001 - ถอยไปเส้นทางเดิมของตัวละครนั้น
            notes.append(f"Gemini TTS ไม่สำเร็จ ({str(e)[:200]}) — ใช้เส้นทางเดิมต่อ")

    # F5: สังเคราะห์ตรงจากข้อความด้วยเสียงอ้างอิง
    if clone_id and ref_path and engine == "f5-tts-thai":
        from scripts.f5_clone import clone_with_f5, is_f5_available
        if is_f5_available():
            try:
                await clone_with_f5(processed, ref_path, out_wav)
                await asyncio.to_thread(_polish_audio, out_wav)
                return {"engine_used": "f5-tts-thai", "rate": rate_s, "pitch": pitch_s, "notes": notes}
            except Exception as e:  # noqa: BLE001 - fallback chain แบบเดียวกับหน้าพรีวิวของโปรแกรม
                notes.append(f"F5 ล้มเหลว ({str(e)[-200:]}) — ลอง OpenVoice ต่อ")
        else:
            notes.append("F5-TTS-THAI ไม่พร้อมใช้งาน — ลอง OpenVoice ต่อ")

    # OpenVoice: แปลงเสียงพื้นฐานให้เป็นน้ำเสียงอ้างอิง
    if clone_id and ref_path:
        from scripts.voice_clone import clone_voice
        base_wav = out_wav + ".base.wav"
        await _edge_to_wav(processed, voice_name, rate_s, pitch_s, base_wav)
        cloned = await clone_voice(base_wav, ref_path, out_wav, tau=tau)
        try:
            os.remove(base_wav)
        except OSError:
            pass
        if cloned:
            await asyncio.to_thread(_polish_audio, out_wav)
            return {"engine_used": "openvoice", "rate": rate_s, "pitch": pitch_s, "notes": notes}
        notes.append("โคลน OpenVoice ไม่สำเร็จ — ใช้เสียงพื้นฐานแทน")

    # เสียงพื้นฐานอย่างเดียว
    await _edge_to_wav(processed, voice_name, rate_s, pitch_s, out_wav)
    return {"engine_used": "edge-tts", "voice": voice_name, "rate": rate_s, "pitch": pitch_s, "notes": notes}


# ---------------------------------------------------------------- tools ---
def tool_list_engines() -> dict:
    from scripts.generate_audio import VOICES
    from scripts.tts_engines import list_clone_engines
    return {"engines": list_clone_engines(), "edge_voices": VOICES, "yt_base": str(YT_BASE)}


def tool_list_voice_profiles() -> dict:
    from scripts.voice_clone import get_reference_path, list_voice_profiles
    out = []
    for p in list_voice_profiles():
        pid = p["id"]
        ref = get_reference_path(pid)
        vdir = YT_BASE / "voices" / pid
        out.append({
            "id": pid,
            "name": p.get("name", ""),
            "duration_sec": p.get("duration", 0),
            "reference_path": ref,
            "usable": bool(ref),
            "has_se_cache": (vdir / "se_cache").exists(),
            "has_f5_ref_text": bool(p.get("f5_ref_text")),
        })
    return {"profiles": out, "count": len(out), "usable_count": sum(1 for x in out if x["usable"])}


def tool_list_characters() -> dict:
    return {"path": str(CHARACTERS_PATH), "characters": _load_characters()}


def tool_set_character_clone(a: dict) -> dict:
    cid = (a.get("character_id") or "").strip()
    chars = _load_characters()
    if cid not in chars:
        raise ValueError(f"ไม่พบตัวละคร {cid!r} (มี: {', '.join(chars)})")
    clone_id = (a.get("clone_profile_id") or "").strip()
    engine = (a.get("clone_engine") or "openvoice").strip().lower()
    if engine not in ("openvoice", "f5-tts-thai"):
        raise ValueError("clone_engine ต้องเป็น openvoice หรือ f5-tts-thai")
    if clone_id:
        from scripts.voice_clone import get_reference_path
        if not get_reference_path(clone_id):
            raise ValueError(f"โปรไฟล์ {clone_id} ไม่มีไฟล์เสียงอ้างอิงที่ใช้งานได้ — ดูรายการด้วย yt_list_voice_profiles")
    chars[cid]["clone_profile_id"] = clone_id
    chars[cid]["clone_engine"] = engine
    if a.get("tau") is not None:
        chars[cid]["tau"] = max(0.05, min(0.9, float(a["tau"])))
    _save_characters(chars)
    return {"character_id": cid, "character": chars[cid]}


async def tool_preview_character_voice(a: dict) -> dict:
    cid = (a.get("character_id") or "").strip()
    text = a.get("text") or ""
    chars = _load_characters()
    if cid not in chars:
        raise ValueError(f"ไม่พบตัวละคร {cid!r} (มี: {', '.join(chars)})")
    if not text.strip():
        raise ValueError("กรุณาระบุ text")
    spec = chars[cid]
    ts = time.strftime("%Y%m%d_%H%M%S")
    out = OUT_ROOT / "previews" / f"{cid}_{ts}.wav"
    r = await _synth_line(spec, text[:500], str(out))
    return {"character_id": cid, "display_name": spec.get("display_name", cid),
            "text": text[:500], "path": str(out), "duration_sec": _duration(str(out)), **r}


async def tool_clone_audio(a: dict) -> dict:
    """แปลงไฟล์เสียงพื้นฐานเดิม ให้เป็นน้ำเสียงของโปรไฟล์โคลน (OpenVoice) โดยคงจังหวะเดิมเป๊ะ"""
    from scripts.generate_audio import _polish_audio
    from scripts.voice_clone import clone_voice, get_reference_path
    base = a.get("base_audio_path") or ""
    clone_id = (a.get("clone_profile_id") or "").strip()
    tau = float(a.get("tau") or 0.3)
    if not os.path.exists(base):
        raise ValueError(f"ไม่พบไฟล์เสียงพื้นฐาน: {base}")
    ref = get_reference_path(clone_id) if clone_id else None
    if not ref:
        raise ValueError(f"โปรไฟล์โคลน {clone_id!r} ไม่มีไฟล์เสียงอ้างอิงที่ใช้งานได้")
    out = (a.get("output_path") or "").strip()
    if not out:
        stem = Path(base).stem
        out = str(OUT_ROOT / "cloned" / f"{stem}_cloned_{time.strftime('%H%M%S')}.wav")
    Path(out).parent.mkdir(parents=True, exist_ok=True)
    if Path(base).suffix.lower() != ".wav":
        tmp_wav = out + ".base.wav"
        _to_wav48k(base, tmp_wav)
    else:
        tmp_wav = base
    ok = await clone_voice(tmp_wav, ref, out, tau=tau)
    if tmp_wav != base:
        try:
            os.remove(tmp_wav)
        except OSError:
            pass
    if not ok:
        raise RuntimeError("โคลนเสียง OpenVoice ไม่สำเร็จ (ดู log ฝั่งเซิร์ฟเวอร์ YT)")
    await asyncio.to_thread(_polish_audio, out)
    return {"base_audio_path": base, "clone_profile_id": clone_id, "tau": tau,
            "path": out, "duration_sec": _duration(out), "engine_used": "openvoice"}


async def tool_generate_dialogue(a: dict) -> dict:
    """สร้างเสียงบทสนทนาหลายบรรทัดต่อเนื่อง ใช้สเปกเสียงแยกรายตัวละคร (โคลนรายบรรทัดได้)"""
    chars = _load_characters()
    lines = a.get("lines") or []
    if not lines:
        raise ValueError("กรุณาระบุ lines: [{character, text}, ...]")
    project = re_safe(a.get("project_name") or "kaew-voice")
    gap = float(a.get("gap") or 0.3)
    out_dir = YT_BASE / "projects" / project / "audio" / "lines"
    out_dir.mkdir(parents=True, exist_ok=True)
    clips = []
    t = 0.0
    for i, ln in enumerate(lines):
        cid = (ln.get("character") or "").strip()
        text = (ln.get("text") or "").strip()
        if cid not in chars:
            raise ValueError(f"บรรทัดที่ {i+1}: ไม่พบตัวละคร {cid!r}")
        if not text:
            raise ValueError(f"บรรทัดที่ {i+1}: ข้อความว่าง")
        out = out_dir / f"line_{i:02d}_{cid}.wav"
        r = await _synth_line(chars[cid], text, str(out))
        dur = _duration(str(out))
        clips.append({"index": i, "character": cid, "display_name": chars[cid].get("display_name", cid),
                      "text": text, "path": str(out), "duration_sec": dur, "start_sec": round(t, 3),
                      "engine_used": r.get("engine_used"), "notes": r.get("notes", [])})
        t += dur + gap
        _log(f"dialogue line {i} {cid} dur={dur}s engine={r.get('engine_used')}")
    total = round(t - gap, 3) if clips else 0.0
    manifest = {"project": project, "gap": gap, "total_duration_sec": total, "clips": clips}
    with open(out_dir / "dialogue.json", "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
    return manifest


def re_safe(name: str) -> str:
    return "".join(c if (c.isalnum() or c in "-_") else "-" for c in str(name)).strip("-") or "kaew-voice"


def tool_list_gemini_voices() -> dict:
    from scripts.voice_clone import get_reference_path, list_voice_profiles
    chars = _load_characters()
    by_char = {}
    for p in list_voice_profiles():
        if p.get("character_id"):
            by_char[p["character_id"]] = p
    lib_env = os.environ.get("GEMINI_VOICE_LIBRARY")
    if lib_env:
        lib_dir = Path(lib_env)
    elif Path(r"F:\F_Download\2d_cartoons\voice_library").parent.exists():
        lib_dir = Path(r"F:\F_Download\2d_cartoons\voice_library")
    else:
        lib_dir = YT_BASE / "projects" / "kaew-voice" / "gemini_library"
    out = []
    for cid, spec in chars.items():
        if not spec.get("gemini_voice"):
            continue
        sample = lib_dir / f"{cid}.wav"
        prof = by_char.get(cid)
        out.append({
            "character_id": cid, "display_name": spec.get("display_name", cid),
            "gemini_voice": spec["gemini_voice"], "gemini_style": spec.get("gemini_style"),
            "primary_engine": spec.get("engine") or "edge/clone",
            "sample_path": str(sample) if sample.exists() else None,
            "sample_duration_sec": _duration(str(sample)) if sample.exists() else 0.0,
            "yt_profile_id": prof["id"] if prof else None,
            "yt_profile_usable": bool(prof and get_reference_path(prof["id"])),
        })
    return {"characters": out, "count": len(out), "library_dir": str(lib_dir)}


async def tool_gemini_speak(a: dict) -> dict:
    cid = (a.get("character_id") or "").strip()
    text = a.get("text") or ""
    chars = _load_characters()
    if cid not in chars:
        raise ValueError(f"ไม่พบตัวละคร {cid!r} (มี: {', '.join(chars)})")
    if not chars[cid].get("gemini_voice"):
        raise ValueError(f"ตัวละคร {cid} ยังไม่มี gemini_voice ใน characters.json")
    if not text.strip():
        raise ValueError("กรุณาระบุ text")
    spec = dict(chars[cid])
    spec["engine"] = "gemini"
    out = OUT_ROOT / "gemini" / f"{cid}_{time.strftime('%Y%m%d_%H%M%S')}.wav"
    r = await _synth_line(spec, text, str(out))
    return {"character_id": cid, "display_name": spec.get("display_name", cid),
            "text": text, "path": str(out), "duration_sec": _duration(str(out)), **r}


TOOLS = [
    {"name": "yt_list_engines", "description": "ดูสถานะเอนจินเสียงของ YT (OpenVoice V2 / F5-TTS-THAI พร้อมใช้ไหม) และเสียงพื้นฐาน edge-tts ที่มี",
     "inputSchema": {"type": "object", "properties": {}}},
    {"name": "yt_list_voice_profiles", "description": "รายการโปรไฟล์เสียงโคลนที่บันทึกไว้ใน YT พร้อมสถานะว่าไฟล์เสียงอ้างอิงใช้งานได้จริงไหม (usable)",
     "inputSchema": {"type": "object", "properties": {}}},
    {"name": "yt_list_characters", "description": "ดูสเปกเสียงตามบุคลิกตัวละครปัจจุบัน (เสียงพื้นฐาน, rate/pitch, โทน, โปรไฟล์โคลนที่ผูกไว้)",
     "inputSchema": {"type": "object", "properties": {}}},
    {"name": "yt_set_character_clone", "description": "ผูก/ถอดโปรไฟล์เสียงโคลนให้กับตัวละคร (clone_profile_id ว่าง = ใช้เสียงพื้นฐาน) พร้อมตั้งเอนจินและค่า tau",
     "inputSchema": {"type": "object", "required": ["character_id"], "properties": {
         "character_id": {"type": "string"}, "clone_profile_id": {"type": "string"},
         "clone_engine": {"type": "string", "enum": ["openvoice", "f5-tts-thai"]}, "tau": {"type": "number"}}}},
    {"name": "yt_preview_character_voice", "description": "สร้างเสียงตัวอย่างหนึ่งประโยคด้วยบุคลิกของตัวละคร (โคลนถ้าผูกโปรไฟล์ไว้) คืนพาธไฟล์เสียงและความยาว",
     "inputSchema": {"type": "object", "required": ["character_id", "text"], "properties": {
         "character_id": {"type": "string"}, "text": {"type": "string"}}}},
    {"name": "yt_clone_audio", "description": "แปลงไฟล์เสียงพื้นฐานเดิมให้เป็นน้ำเสียงของโปรไฟล์โคลนด้วย OpenVoice (จังหวะและความยาวเท่าเดิม) เหมาะกับไฟล์ MP3 ที่มีอยู่แล้ว",
     "inputSchema": {"type": "object", "required": ["base_audio_path", "clone_profile_id"], "properties": {
         "base_audio_path": {"type": "string"}, "clone_profile_id": {"type": "string"},
         "tau": {"type": "number"}, "output_path": {"type": "string"}}}},
    {"name": "yt_generate_dialogue", "description": "สร้างเสียงบทสนทนาหลายบรรทัดต่อเนื่องต่อตัวละคร (โคลนแยกเสียงรายบรรทัดได้) คืนพาธทุกคลิป เวลาเริ่มสะสม และความยาวรวม พร้อมเขียน dialogue.json",
     "inputSchema": {"type": "object", "required": ["lines"], "properties": {
         "lines": {"type": "array", "items": {"type": "object", "required": ["character", "text"], "properties": {
             "character": {"type": "string"}, "text": {"type": "string"}}}},
         "project_name": {"type": "string"}, "gap": {"type": "number"}}}},
    {"name": "yt_list_gemini_voices", "description": "รายการเสียงตัวละคร Gemini 3.8 TTS ที่มีในเครื่อง (เสียงสตูดิโอ+สไตล์ต่อตัวละคร, ไฟล์ตัวอย่างในห้องสมุดเครื่อง และโปรไฟล์ใน YT)",
     "inputSchema": {"type": "object", "properties": {}}},
    {"name": "yt_gemini_speak", "description": "สร้างเสียงหนึ่งประโยคด้วยเสียงตัวละคร Gemini 3.8 TTS (ใช้ gemini_voice + gemini_style ของตัวละครนั้นตามคู่มือ: บทพูดล้วนแยกจากสไตล์)",
     "inputSchema": {"type": "object", "required": ["character_id", "text"], "properties": {
         "character_id": {"type": "string"}, "text": {"type": "string"}}}},
]

_HANDLERS = {
    "yt_list_engines": lambda a: tool_list_engines(),
    "yt_list_voice_profiles": lambda a: tool_list_voice_profiles(),
    "yt_list_characters": lambda a: tool_list_characters(),
    "yt_set_character_clone": lambda a: tool_set_character_clone(a),
    "yt_preview_character_voice": lambda a: tool_preview_character_voice(a),
    "yt_clone_audio": lambda a: tool_clone_audio(a),
    "yt_generate_dialogue": lambda a: tool_generate_dialogue(a),
    "yt_list_gemini_voices": lambda a: tool_list_gemini_voices(),
    "yt_gemini_speak": lambda a: tool_gemini_speak(a),
}


async def handle_tool(name: str, args: dict) -> dict:
    fn = _HANDLERS.get(name)
    if fn is None:
        raise ValueError(f"ไม่รู้จักเครื่องมือ {name!r}")
    r = fn(args or {})
    if asyncio.iscoroutine(r):
        r = await r
    return r


# -------------------------------------------------------------- protocol ---
def _send(obj: dict) -> None:
    sys.stdout.write(json.dumps(obj, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def main() -> None:
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass
    _log(f"yt-voice MCP ready (YT_BASE={YT_BASE})")
    for raw in sys.stdin.buffer:
        line = raw.strip()
        if not line:
            continue
        try:
            req = json.loads(line.decode("utf-8", "replace"))
        except Exception:
            continue
        method = req.get("method") or ""
        req_id = req.get("id")
        if req_id is None:
            continue  # notification
        params = req.get("params") or {}
        try:
            if method == "initialize":
                want = params.get("protocolVersion") or "2024-11-05"
                ver = want if want in ("2024-11-05", "2025-03-26", "2025-06-18") else "2024-11-05"
                result = {"protocolVersion": ver, "capabilities": {"tools": {}},
                          "serverInfo": {"name": "yt-voice", "version": "1.0.0"}}
            elif method == "ping":
                result = {}
            elif method == "tools/list":
                result = {"tools": TOOLS}
            elif method == "tools/call":
                name = params.get("name") or ""
                arguments = params.get("arguments") or {}
                with contextlib.redirect_stdout(sys.stderr):
                    data = asyncio.run(handle_tool(name, arguments))
                result = {"content": [{"type": "text", "text": json.dumps(data, ensure_ascii=False, indent=2)}]}
            else:
                _send({"jsonrpc": "2.0", "id": req_id,
                       "error": {"code": -32601, "message": f"Method not found: {method}"}})
                continue
        except Exception as e:  # noqa: BLE001 - ส่งกลับเป็น tool error ให้ client เห็น
            _log("tool error:", repr(e))
            result = {"content": [{"type": "text", "text": f"ERROR: {e}"}], "isError": True}
        _send({"jsonrpc": "2.0", "id": req_id, "result": result})


if __name__ == "__main__":
    main()
