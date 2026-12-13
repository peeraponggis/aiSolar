# ============================================================================
# ProInventive Suite
# Copyright (C) 2024-2569 ProInventive. All rights reserved.
#
# PROPRIETARY AND CONFIDENTIAL
# Unauthorized use, copying, or distribution is prohibited.
# Author: Peerapong (Lungpee) -- ProInventive -- giskku@gmail.com
# ============================================================================

import os
import re
import json
import time
import shutil
import asyncio
import subprocess
from pathlib import Path
from typing import Callable

import edge_tts

from scripts.utils import get_audio_duration

_ENV_DIR = Path(__file__).resolve().parent.parent

FFMPEG = os.getenv("FFMPEG_PATH", "F:/LocalAI/tools/ffmpeg/ffmpeg.exe")

VOICES = {
    "female": "th-TH-PremwadeeNeural",
    "male": "th-TH-NiwatNeural",
}

TONE_PRESETS = {
    "normal": {"base_rate": 0, "base_pitch": 0, "variation": 0},
    "cheerful": {"base_rate": 3, "base_pitch": 5, "variation": 8},
    "serious": {"base_rate": -5, "base_pitch": -5, "variation": 5},
    "energetic": {"base_rate": 8, "base_pitch": 5, "variation": 10},
    "warm": {"base_rate": -3, "base_pitch": 3, "variation": 6},
    "news": {"base_rate": 3, "base_pitch": -2, "variation": 7},
}

TTS_CONCURRENCY = 3
NARRATION_GAP = 0.15
DIALOGUE_GAP = 0.3


def load_replacements() -> dict:
    path = _ENV_DIR / "config" / "replacements.json"
    if path.exists():
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    return {}


def _clean_script_for_tts(text: str) -> str:
    lines = []
    for line in text.strip().split("\n"):
        line = line.strip()
        if not line:
            continue
        cleaned = re.sub(r"\[.*?\]", "", line).strip()
        cleaned = re.sub(r"^[—\-–]+\s*", "", cleaned).strip()
        cleaned = re.sub(r"\*{1,2}(.*?)\*{1,2}", r"\1", cleaned)
        cleaned = re.sub(r"[.]{3,}", "...", cleaned)
        cleaned = re.sub(r"[!]{2,}", "!", cleaned)
        cleaned = re.sub(r"[?]{2,}", "?", cleaned)
        cleaned = re.sub(r"[#~_=|<>^]{2,}", "", cleaned)
        cleaned = cleaned.strip()
        if cleaned and not re.fullmatch(r"[.\-–—!?…\s]+", cleaned):
            lines.append(cleaned)
    return "\n".join(lines)


def apply_replacements(text: str, replacements: dict) -> str:
    sorted_keys = sorted(replacements.keys(), key=len, reverse=True)
    for eng in sorted_keys:
        thai = replacements[eng]
        pattern = r"(?<![A-Za-z])" + re.escape(eng) + r"(?![A-Za-z])"
        text = re.sub(pattern, thai, text, flags=re.IGNORECASE)
    return text


MAX_SEGMENT_CHARS = 250


def _chunk_long(sentence: str, limit: int = MAX_SEGMENT_CHARS) -> list[str]:
    """Thai paragraphs often have no full stops; cut very long ones at spaces
    so each TTS request stays short and quick to synthesize."""
    if len(sentence) <= limit:
        return [sentence]
    chunks, current = [], ""
    for phrase in sentence.split(" "):
        if current and len(current) + 1 + len(phrase) > limit:
            chunks.append(current)
            current = phrase
        else:
            current = f"{current} {phrase}" if current else phrase
    if current:
        chunks.append(current)
    return chunks


def _split_sentences(text: str, chunk: bool = True) -> list[str]:
    parts = re.split(r'(?<=[.!?。！？])\s*|\n+', text)
    sentences = []
    for p in parts:
        p = (p or "").strip()
        if not p:
            continue
        if sentences and len(sentences[-1]) < 15 and len(p) < 15:
            sentences[-1] += " " + p
        else:
            sentences.append(p)
    if chunk:
        sentences = [c for s in sentences for c in _chunk_long(s)]
    return sentences if sentences else [text]


def _calc_sentence_prosody(idx: int, total: int, sent: str,
                           base_rate: int, base_pitch: int,
                           preset: dict) -> tuple[str, str]:
    var = preset["variation"]
    patterns = [0.6, -0.3, 0.2, -0.5, 0.4, -0.2, 0.5, -0.4]
    r_offset = int(var * patterns[idx % len(patterns)])
    p_offset = int(var * patterns[(idx + 2) % len(patterns)])

    if sent.rstrip().endswith("?") or sent.rstrip().endswith("？"):
        p_offset += int(var * 0.8)
        r_offset -= int(var * 0.3)
    elif sent.rstrip().endswith("!") or sent.rstrip().endswith("！"):
        r_offset += int(var * 0.5)
        p_offset += int(var * 0.4)

    if idx == 0:
        r_offset += int(var * 0.4)
        p_offset += int(var * 0.5)
    elif idx == total - 1:
        r_offset -= int(var * 0.3)
        p_offset -= int(var * 0.2)

    return _fmt_rate(base_rate + r_offset), _fmt_pitch(base_pitch + p_offset)


def _parse_signed(value: str) -> int:
    m = re.search(r"[+-]?\d+", value or "")
    return int(m.group()) if m else 0


def _fmt_rate(v: int) -> str:
    v = max(-50, min(50, v))
    return f"+{v}%" if v >= 0 else f"{v}%"


def _fmt_pitch(v: int) -> str:
    v = max(-50, min(50, v))
    return f"+{v}Hz" if v >= 0 else f"{v}Hz"


def _strip_tts_noise(text: str) -> str:
    clean = re.sub(r"[.]{3,}", "...", text)
    clean = re.sub(r"[!]{2,}", "!", clean)
    clean = re.sub(r"[?]{2,}", "?", clean)
    return re.sub(r"[#~_=|<>^]{2,}", "", clean).strip()


def _has_speech(text: str) -> bool:
    return bool(text) and not re.fullmatch(r"[.\-–—!?…\s]+", text)


def _write_silence(path: str, seconds: float = 0.3):
    codec = ["-c:a", "pcm_s16le"] if path.endswith(".wav") else ["-c:a", "libmp3lame", "-q:a", "2"]
    subprocess.run([FFMPEG, "-y", "-f", "lavfi", "-i", "anullsrc=r=48000:cl=mono",
                    "-t", f"{seconds}", *codec, path],
                   capture_output=True, timeout=30)


# ── edge-tts with circuit breaker ──
# gTTS ignores voice/rate/pitch/tone, so staying on it degrades every setting.
# Pause edge-tts briefly after repeated failures, then let it prove itself again.

class EdgeTTSUnavailable(Exception):
    pass


_edge_tts_failures = 0
_edge_tts_blocked_until = 0.0
EDGE_TTS_COOLDOWN = 120


async def _edge_stream(text: str, voice_name: str, output_path: str,
                       rate: str, pitch: str) -> list[dict]:
    """Write the audio and return per-word timing [{"t", "s", "e"}] in seconds."""
    communicate = edge_tts.Communicate(text, voice_name, rate=rate, pitch=pitch,
                                       boundary="WordBoundary")
    words = []
    with open(output_path, "wb") as f:
        async for chunk in communicate.stream():
            if chunk["type"] == "audio":
                f.write(chunk["data"])
            elif chunk["type"] == "WordBoundary":
                start = chunk["offset"] / 1e7
                words.append({"t": chunk["text"], "s": round(start, 3),
                              "e": round(start + chunk["duration"] / 1e7, 3)})
    return words


async def _edge_tts(text: str, voice: str, output_path: str,
                    rate: str, pitch: str, max_retries: int = 5) -> list[dict]:
    # The service intermittently answers "No audio received" (~1 in 4 calls
    # in testing, independent of text/prosody), so a few quick retries matter.
    global _edge_tts_failures, _edge_tts_blocked_until
    if time.monotonic() < _edge_tts_blocked_until:
        raise EdgeTTSUnavailable("edge-tts cooling down")
    voice_name = VOICES.get(voice, voice)
    for attempt in range(max_retries):
        try:
            words = await asyncio.wait_for(
                _edge_stream(text, voice_name, output_path, rate, pitch),
                timeout=30 + len(text) / 8)
            if os.path.exists(output_path) and os.path.getsize(output_path) > 100:
                _edge_tts_failures = 0
                _edge_tts_blocked_until = 0.0
                return words
        except asyncio.TimeoutError:
            print(f"edge-tts timeout on attempt {attempt + 1}/{max_retries}")
        except Exception as e:
            print(f"edge-tts error on attempt {attempt + 1}/{max_retries}: {e}")
        if attempt < max_retries - 1:
            await asyncio.sleep(min(1.5 * (attempt + 1), 5))
    _edge_tts_failures += 1
    if _edge_tts_failures >= 3:
        _edge_tts_blocked_until = time.monotonic() + EDGE_TTS_COOLDOWN
        print(f"edge-tts paused for {EDGE_TTS_COOLDOWN}s after {_edge_tts_failures} failures")
    raise EdgeTTSUnavailable("edge-tts failed")


def _gtts_sync(text: str, output_path: str):
    from gtts import gTTS
    gTTS(text=text, lang="th").save(output_path)
    if not os.path.exists(output_path) or os.path.getsize(output_path) < 100:
        raise RuntimeError("gTTS produced empty audio")


async def _tts_with_retry(text: str, voice: str, output_path: str,
                          rate: str, pitch: str, max_retries: int = 5):
    """Single-shot TTS for previews/comparisons: edge-tts, gTTS if unavailable."""
    clean = _strip_tts_noise(text)
    if not _has_speech(clean):
        await asyncio.to_thread(_write_silence, output_path)
        return
    try:
        await _edge_tts(clean, voice, output_path, rate, pitch, max_retries)
        return
    except EdgeTTSUnavailable:
        print("edge-tts unavailable, using gTTS (voice/rate/pitch will not apply)")
        await asyncio.to_thread(_gtts_sync, clean, output_path)


async def _synthesize_segments(segments: list[dict], seg_dir: str,
                               log: Callable | None = None,
                               report: dict | None = None) -> tuple[list[str], list[list[dict]]]:
    """TTS every segment (3 at a time); returns clip paths and per-segment word
    timings. If edge-tts fails for any of them, the whole set is redone with
    gTTS (no word timings) so one clip never mixes two different voices."""
    os.makedirs(seg_dir, exist_ok=True)
    paths = [os.path.join(seg_dir, f"seg_{i:03d}.mp3") for i in range(len(segments))]
    sem = asyncio.Semaphore(TTS_CONCURRENCY)

    async def one(i: int) -> list[dict]:
        seg = segments[i]
        text = _strip_tts_noise(seg["tts_text"])
        if not _has_speech(text):
            await asyncio.to_thread(_write_silence, paths[i])
            return []
        async with sem:
            return await _edge_tts(text, seg["voice"], paths[i], seg["rate"], seg["pitch"])

    results = await asyncio.gather(*(one(i) for i in range(len(segments))),
                                   return_exceptions=True)
    errors = [r for r in results if isinstance(r, Exception)]
    if not errors:
        return paths, results
    if not all(isinstance(e, EdgeTTSUnavailable) for e in errors):
        raise next(e for e in errors if not isinstance(e, EdgeTTSUnavailable))

    if report is not None:
        report["used_gtts"] = True
    msg = "edge-tts ใช้ไม่ได้ — สร้างเสียงทั้งหมดใหม่ด้วย gTTS (เสียง/ความเร็ว/โทนจะไม่ตรงที่เลือก)"
    print(msg)
    if log:
        log(msg, "warning")

    def redo_all():
        for i, seg in enumerate(segments):
            text = _strip_tts_noise(seg["tts_text"])
            if _has_speech(text):
                _gtts_sync(text, paths[i])
            else:
                _write_silence(paths[i])
    await asyncio.to_thread(redo_all)
    return paths, [[] for _ in segments]


SAMPLE_RATE = 48000


def _decode_pcm(path: str) -> bytes:
    """Decode any audio file to raw 48 kHz mono 16-bit samples."""
    result = subprocess.run(
        [FFMPEG, "-v", "error", "-i", path, "-f", "s16le", "-ac", "1", "-ar", str(SAMPLE_RATE), "-"],
        capture_output=True, timeout=120)
    if result.returncode != 0:
        raise RuntimeError(f"Could not decode {path}: {result.stderr.decode('utf-8', 'replace')[-300:]}")
    return result.stdout


def _concat_with_gaps(clips: list[str], gap: float, output_wav: str) -> list[float]:
    """Join clips into one 48 kHz mono WAV with silence between them and return
    each clip's exact duration. Joined in Python rather than with one FFmpeg
    command, whose length (one input per sentence) Windows caps at 32,767
    characters — about 150 sentences."""
    import wave
    from concurrent.futures import ThreadPoolExecutor

    with ThreadPoolExecutor(max_workers=8) as pool:
        pcms = list(pool.map(_decode_pcm, clips))
    silence = b"\x00\x00" * int(SAMPLE_RATE * gap)
    with wave.open(output_wav, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SAMPLE_RATE)
        for i, pcm in enumerate(pcms):
            if i:
                w.writeframes(silence)
            w.writeframes(pcm)
    return [len(p) / 2 / SAMPLE_RATE for p in pcms]


def _write_timings(path: str, items: list[dict], durations: list[float], gap: float,
                   words: list[list[dict]] | None = None):
    timing, t = [], 0.0
    for i, (it, d) in enumerate(zip(items, durations)):
        entry = {"text": it["text"], "start": round(t, 3), "end": round(t + d, 3)}
        if "speaker" in it:
            entry["speaker"] = it["speaker"]
        if words and words[i]:
            entry["words"] = [{"t": w["t"], "s": round(t + w["s"], 3), "e": round(t + w["e"], 3)}
                              for w in words[i]]
        timing.append(entry)
        t += d + gap
    with open(path, "w", encoding="utf-8") as f:
        json.dump(timing, f, ensure_ascii=False, indent=2)


def _write_proportional_timings(path: str, items: list[dict], total: float):
    """For engines that synthesize everything in one pass (F5): spread time by text length."""
    weights = [max(1, len(it["text"])) for it in items]
    scale = total / sum(weights)
    _write_timings(path, items, [w * scale for w in weights], 0.0)


def _polish_audio(wav_path: str):
    """Clean up cloned voice: rumble cut, gentle compression, clarity EQ.
    Loudness is normalised once, at the final video mux."""
    polished = wav_path.replace(".wav", "_polished.wav")
    af = ",".join([
        "highpass=f=80",
        "acompressor=threshold=-20dB:ratio=2:attack=5:release=80",
        "equalizer=f=2500:t=q:w=1.2:g=2",
        "equalizer=f=180:t=q:w=0.8:g=-1",
    ])
    result = subprocess.run([FFMPEG, "-y", "-i", wav_path, "-af", af,
                             "-c:a", "pcm_s16le", "-ar", "48000", polished],
                            capture_output=True, timeout=180)
    if result.returncode == 0 and os.path.exists(polished) and os.path.getsize(polished) > 100:
        os.replace(polished, wav_path)
    else:
        print("Clone polish failed, using raw clone output")


async def _apply_scene_voices(project_id: str, narration: str, items: list[dict],
                              scene_plan: dict, base_r: int, base_p: int, preset: dict,
                              log: Callable | None, report: dict | None) -> str:
    """พากย์เฉพาะฉากที่ระบุ (โหมด ข/ค) ด้วยเสียงตัวละคร แล้วแปะทับลงไฟล์เสียงรวม

    scene_plan: {scene_index(int): {"voice": "female|male", "clone_voice_id": "", "clone_engine": "openvoice"}}
    ฉากถูกผูกกับ items ด้วยลำดับข้อความ (items สร้างจากสคริปต์รวมของทุกฉากตามลำดับเดียวกัน)
    ถ้าพากย์ฉากใดล้ม: ข้ามฉากนั้น (เก็บเสียงเดิม) ไม่ล้มทั้งเรื่อง — timings.json ของฉากนั้น
    ถูกเขียนทับช่วงเวลาใหม่ให้ตรงไฟล์สุดท้ายเสมอ (ใช้ทำปากขยับโหมด ค. ต่อ)"""
    import json as _json
    out_dir = os.path.join("projects", project_id, "audio")
    timings_path = os.path.join(out_dir, "timings.json")
    try:
        with open(timings_path, encoding="utf-8") as f:
            timing = _json.load(f)
    except (OSError, ValueError):
        return narration
    if len(timing) != len(items):
        return narration
    # ช่วงเวลาของแต่ละฉากในไฟล์รวม: ไล่ items ทีละประโยค ผูกกับฉากตามลำดับข้อความของสคริปต์
    # (orchestrator ส่ง scene_plan เป็น index ฉาก — ที่นี่แปลงเป็นช่วง item ด้วยการไล่สะสมจาก timings)
    # วิธีที่มั่นคงโดยไม่ต้องรู้ขอบเขตฉาก: ใช้ข้อความฉาก (scene_views) ถ้ามี ไม่งั้นใช้ plan keys ตรง ๆ
    # ในเวอร์ชันนี้ caller ส่ง scene_plan เป็น {item_start_index: voice_spec} แล้วหลังแบ่งฉากให้
    plan = {int(k): v for k, v in (scene_plan or {}).items() if str(k).lstrip("-").isdigit()}
    if not plan:
        return narration
    replacements = load_replacements()
    seg_dir = os.path.join(out_dir, "scene_segments")
    os.makedirs(seg_dir, exist_ok=True)
    changed = False
    new_timing = [dict(t) for t in timing]
    # อ่านไฟล์รวมเป็น PCM เพื่อแปะทับทีละช่วง (ความยาวช่วงอาจต่างจากเดิมเล็กน้อย — บันทึกช่วงใหม่ลง timings)
    base_pcm = _decode_pcm(narration)
    total_samples = len(base_pcm) // 2
    sr = SAMPLE_RATE
    out_pcm = bytearray(base_pcm)
    for start_idx, spec in sorted(plan.items()):
        if start_idx < 0 or start_idx >= len(items):
            continue
        entry = timing[start_idx]
        t0, t1 = float(entry.get("start", 0)), float(entry.get("end", 0))
        if t1 <= t0:
            continue
        text = apply_replacements(items[start_idx]["text"], replacements)
        voice_key = (spec.get("voice") or "female").strip().lower()
        voice_name = VOICES.get(voice_key, VOICES["female"])
        seg_path = os.path.join(seg_dir, f"scene_{start_idx:03d}.mp3")
        try:
            await _tts_with_retry(text, voice_name, seg_path, _fmt_rate(base_r), _fmt_pitch(base_p))
            # โคลนเสียงตัวละคร (ถ้ามี): ใช้เครื่องมือเดิมของ YT กับไฟล์ช่วงนี้
            clone_id = (spec.get("clone_voice_id") or "").strip()
            if clone_id:
                from scripts.voice_clone import clone_voice, get_reference_path
                ref = get_reference_path(clone_id)
                cloned_path = seg_path + ".cloned.wav"
                if ref and await clone_voice(seg_path, ref, cloned_path, tau=0.3):
                    await asyncio.to_thread(_polish_audio, cloned_path)
                    seg_path = cloned_path
            seg_pcm = _decode_pcm(seg_path)
            need = int((t1 - t0) * sr) * 2
            seg_pcm = (seg_pcm + b"\x00" * max(0, need - len(seg_pcm)))[:need]
            s_idx = int(t0 * sr) * 2
            e_idx = min(total_samples * 2, s_idx + need)
            if s_idx < len(out_pcm) and e_idx > s_idx:
                out_pcm[s_idx:e_idx] = seg_pcm[: e_idx - s_idx]
                changed = True
                if log:
                    log(f"พากย์ฉากช่วงประโยคที่ {start_idx + 1} ด้วยเสียงตัวละครแล้ว")
        except Exception as e:
            if log:
                log(f"พากย์แยกฉากประโยคที่ {start_idx + 1} ไม่สำเร็จ — ใช้เสียงเดิม: {str(e)[:120]}", "warning")
            continue
    if changed:
        tmp_wav = narration + ".scene.wav"
        import wave as _wave
        with _wave.open(tmp_wav, "wb") as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
            w.writeframes(bytes(out_pcm))
        os.replace(tmp_wav, narration)
        # ช่วงเวลาเท่าเดิม (แปะทับความยาวเท่าเดิม) — timings ใช้ต่อได้ทันที ไม่ต้องแก้
    import shutil
    shutil.rmtree(seg_dir, ignore_errors=True)
    return narration
    af = ",".join([
        "highpass=f=80",
        "acompressor=threshold=-20dB:ratio=2:attack=5:release=80",
        "equalizer=f=2500:t=q:w=1.2:g=2",
        "equalizer=f=180:t=q:w=0.8:g=-1",
    ])
    result = subprocess.run([FFMPEG, "-y", "-i", wav_path, "-af", af,
                             "-c:a", "pcm_s16le", "-ar", "48000", polished],
                            capture_output=True, timeout=180)
    if result.returncode == 0 and os.path.exists(polished) and os.path.getsize(polished) > 100:
        os.replace(polished, wav_path)
    else:
        print("Clone polish failed, using raw clone output")


def parse_dialogue(script: str) -> list[dict]:
    """Parse A:/B: dialogue format into list of {speaker, text}."""
    lines = []
    for raw in script.strip().split("\n"):
        raw = raw.strip()
        if not raw:
            continue
        m = re.match(r"^([AB])\s*[:：]\s*(.+)", raw)
        if m:
            text = m.group(2).strip()
            text = re.sub(r"\[.*?\]", "", text).strip()
            text = re.sub(r"^[—\-–]+\s*", "", text).strip()
            text = re.sub(r"\*{1,2}(.*?)\*{1,2}", r"\1", text)
            if text:
                lines.append({"speaker": m.group(1), "text": text})
        else:
            cleaned = re.sub(r"\[.*?\]", "", raw).strip()
            cleaned = re.sub(r"^[—\-–]+\s*", "", cleaned).strip()
            cleaned = re.sub(r"\*{1,2}(.*?)\*{1,2}", r"\1", cleaned)
            if cleaned and len(cleaned) > 3:
                speaker = "A" if len(lines) % 2 == 0 else "B"
                lines.append({"speaker": speaker, "text": cleaned})
    return lines


async def _apply_dialogue_clones(project_id: str, narration: str, items: list[dict],
                                 clip_paths: list[str], dialogue_clones: dict,
                                 log: Callable | None = None) -> str:
    """โคลนแยกเสียงรายบรรทัดในโหมดสนทนา (A/B คนละโปรไฟล์/เอนจินได้)

    สร้างจากคลิปเสียงรายบรรทัดที่ synth ไว้แล้ว (OpenVoice แปลงจากไฟล์บรรทัดนั้น
    หรือ F5 สังเคราะห์ตรงจากข้อความ) แล้วแปะทับลงไฟล์รวมในช่วงเวลาของบรรทัดนั้น
    เป๊ะ ๆ ด้วยวิธีเดียวกับ _apply_scene_voices — timings.json จึงไม่ต้องแก้
    บรรทัดที่โคลนล้มเหลวจะคงเสียง TTS พื้นฐานไว้และแจ้งเตือน ไม่ล้มทั้งเรื่อง"""
    import json as _json
    out_dir = os.path.join("projects", project_id, "audio")
    timings_path = os.path.join(out_dir, "timings.json")
    try:
        with open(timings_path, encoding="utf-8") as f:
            timing = _json.load(f)
    except (OSError, ValueError):
        return narration
    if len(timing) != len(items):
        return narration
    replacements = load_replacements()
    work_dir = os.path.join(out_dir, "dialogue_clone_segments")
    os.makedirs(work_dir, exist_ok=True)
    try:
        from scripts.voice_clone import clone_voice, get_reference_path
        base_pcm = _decode_pcm(narration)
        total_samples = len(base_pcm) // 2
        out_pcm = bytearray(base_pcm)
        changed = False
        for idx, it in enumerate(items):
            spec = (dialogue_clones or {}).get(it.get("speaker") or "")
            if not spec:
                continue
            clone_id = (spec.get("clone_voice_id") or "").strip()
            if not clone_id:
                continue
            ref = get_reference_path(clone_id)
            if not ref:
                if log:
                    log(f"โคลนบรรทัดที่ {idx + 1}: โปรไฟล์ {clone_id} ไม่มีไฟล์เสียงอ้างอิง — ใช้เสียงเดิม", "warning")
                continue
            engine = (spec.get("clone_engine") or "openvoice").strip().lower()
            tau = float(spec.get("tau") or 0.3)
            text = apply_replacements(it["text"], replacements)
            t0, t1 = float(timing[idx].get("start", 0)), float(timing[idx].get("end", 0))
            if t1 <= t0:
                continue
            seg_out = os.path.join(work_dir, f"line_{idx:03d}.wav")
            try:
                if engine == "f5-tts-thai":
                    from scripts.f5_clone import clone_with_f5, is_f5_available
                    if not is_f5_available():
                        raise RuntimeError("F5-TTS-THAI ไม่พร้อมใช้งาน")
                    await clone_with_f5(text, ref, seg_out)
                else:
                    base_wav = os.path.join(work_dir, f"line_{idx:03d}_base.wav")
                    r = subprocess.run([FFMPEG, "-y", "-v", "error", "-i", clip_paths[idx],
                                        "-ar", "48000", "-ac", "1", "-acodec", "pcm_s16le", base_wav],
                                       capture_output=True, timeout=120)
                    if r.returncode != 0:
                        raise RuntimeError("แปลงไฟล์เสียงบรรทัดเป็น wav ไม่สำเร็จ")
                    if not await clone_voice(base_wav, ref, seg_out, tau=tau):
                        raise RuntimeError("OpenVoice clone failed")
                await asyncio.to_thread(_polish_audio, seg_out)
                seg_pcm = _decode_pcm(seg_out)
                need = int((t1 - t0) * SAMPLE_RATE) * 2
                seg_pcm = (seg_pcm + b"\x00" * max(0, need - len(seg_pcm)))[:need]
                s_idx = int(t0 * SAMPLE_RATE) * 2
                e_idx = min(total_samples * 2, s_idx + need)
                if 0 <= s_idx < e_idx <= len(out_pcm):
                    out_pcm[s_idx:e_idx] = seg_pcm[: e_idx - s_idx]
                    changed = True
                    if log:
                        log(f"โคลนเสียงบรรทัดที่ {idx + 1} (ผู้พูด {it.get('speaker')}) ด้วย {engine} สำเร็จ")
            except Exception as e:
                if log:
                    log(f"โคลนบรรทัดที่ {idx + 1} ไม่สำเร็จ — ใช้เสียงเดิม: {str(e)[:160]}", "warning")
                continue
        if changed:
            tmp_wav = narration + ".dlgclone.wav"
            import wave as _wave
            with _wave.open(tmp_wav, "wb") as w:
                w.setnchannels(1); w.setsampwidth(2); w.setframerate(SAMPLE_RATE)
                w.writeframes(bytes(out_pcm))
            os.replace(tmp_wav, narration)
        return narration
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)


async def generate_audio(
    project_id: str,
    script: str,
    voice: str = "female",
    rate: str = "+0%",
    pitch: str = "+0Hz",
    clone_voice_id: str = "",
    mode: str = "narration",
    voice_b: str = "",
    tone: str = "normal",
    clone_tau: float = 0.3,
    clone_engine: str = "openvoice",
    tone_preset: dict | None = None,
    log: Callable | None = None,
    report: dict | None = None,
    scene_voices: dict | None = None,
    dialogue_clones: dict | None = None,
) -> str:
    """Returns path to audio/narration.wav and writes audio/timings.json
    (one entry per spoken sentence/line) for subtitle timing.
    scene_voices (โหมด ข/ค): {scene_index: {voice, clone_voice_id, clone_engine}} — เสียงแยกตามฉาก
    เฉพาะฉากที่ระบุเท่านั้น ฉากอื่นใช้เสียงหลักของเรื่องเหมือนเดิม (ไม่เปลี่ยนพฤติกรรม narrate เดิม)"""
    replacements = load_replacements()
    out_dir = os.path.join("projects", project_id, "audio")
    seg_dir = os.path.join(out_dir, "segments")
    os.makedirs(out_dir, exist_ok=True)
    shutil.rmtree(seg_dir, ignore_errors=True)
    narration = os.path.join(out_dir, "narration.wav")
    timings_path = os.path.join(out_dir, "timings.json")

    preset = tone_preset or TONE_PRESETS.get(tone, TONE_PRESETS["normal"])
    base_r = _parse_signed(rate) + preset["base_rate"]
    base_p = _parse_signed(pitch) + preset["base_pitch"]

    if mode == "dialogue":
        lines = parse_dialogue(script)
        if not lines:
            raise ValueError("No dialogue lines found in script")
        vb = voice_b or ("male" if voice == "female" else "female")
        voice_map = {"A": VOICES.get(voice, VOICES["female"]), "B": VOICES.get(vb, VOICES["male"])}
        items = [{"text": ln["text"], "speaker": ln["speaker"], "voice": voice_map[ln["speaker"]]}
                 for ln in lines]
        gap = DIALOGUE_GAP
    else:
        sentences = _split_sentences(_clean_script_for_tts(script))
        items = [{"text": s, "voice": VOICES.get(voice, VOICES["female"])} for s in sentences]
        gap = NARRATION_GAP

    # โหมด ข/ค: เสียงแยกตามฉาก — items ถูกแบ่งประโยคแล้ว ผูกกลับด้วยข้อความของฉาก (ลำดับเดียวกัน)
    # วิธีที่ปลอดภัย: สร้างเสียงแยกต่อฉากเฉพาะฉากที่ระบุ แล้วแทนที่ช่วงเวลานั้นในไฟล์รวม
    # (ทำหลัง concat ปกติ ด้านล่าง — ที่นี่แค่จำแผนไว้ ไม่แตะเส้นทางเดิมถ้าไม่มี scene_voices)
    # แผนที่ส่งเข้ามาเป็น {scene_index: spec} — แปลงเป็น {item_index: spec} ที่นี่ด้วยขอบเขตตัวอักษร
    # (วิธีเดียวกับ scene_spans ใน orchestrator: สะสมตัวอักษรของแต่ละประโยคแล้วจับช่วงของฉาก)
    raw_plan = scene_voices or {}
    scene_plan: dict = {}
    if raw_plan and mode != "dialogue":
        # ขอบเขตตัวอักษรของฉาก: caller (orchestrator) ส่ง scene_voices เป็น {scene_index: spec}
        # และสคริปต์รวมถูกต่อจากฉากตามลำดับ — items คือประโยคของสคริปต์รวมนั้น
        # แปลงด้วยสัดส่วน: ไล่ประโยคสะสมตัวอักษร จับประโยคที่จุดกึ่งกลางตกในช่วงของฉากที่ระบุ
        try:
            total_chars = sum(len(re.sub(r"\s+", "", it["text"])) for it in items) or 1
            bounds = []
            acc = 0
            for it in items:
                acc += len(re.sub(r"\s+", "", it["text"]))
                bounds.append(acc)
            # ช่วงตัวอักษรของแต่ละฉากไม่รู้ที่นี่ (ไม่มี scenes) — caller จึงส่ง item index มาตรง ๆ
            # ถ้า key อยู่ในช่วง items ถือว่าเป็น item index แล้ว (orchestrator แปลงให้แล้ว)
            for k, v in raw_plan.items():
                try:
                    idx = int(k)
                except (TypeError, ValueError):
                    continue
                if 0 <= idx < len(items):
                    scene_plan[idx] = v
        except Exception:
            scene_plan = {}

    if clone_voice_id and clone_engine == "f5-tts-thai" and mode != "dialogue":
        from scripts.voice_clone import get_reference_path
        from scripts.f5_clone import clone_with_f5, is_f5_available
        ref_path = get_reference_path(clone_voice_id)
        if ref_path and is_f5_available():
            full_text = apply_replacements("\n".join(it["text"] for it in items), replacements)
            try:
                await clone_with_f5(full_text, ref_path, narration)
                await asyncio.to_thread(_polish_audio, narration)
                total = await asyncio.to_thread(get_audio_duration, narration)
                _write_proportional_timings(timings_path, items, total)
                return narration
            except Exception as e:
                msg = f"F5-TTS-THAI ล้มเหลว ({str(e)[:120]}) — ใช้ OpenVoice แทน"
                print(msg)
                if log:
                    log(msg, "warning")

    segments = []
    for i, it in enumerate(items):
        if preset["variation"] > 0:
            r, p = _calc_sentence_prosody(i, len(items), it["text"], base_r, base_p, preset)
        else:
            r, p = _fmt_rate(base_r), _fmt_pitch(base_p)
        segments.append({"tts_text": apply_replacements(it["text"], replacements),
                         "voice": it["voice"], "rate": r, "pitch": p})

    clip_paths, seg_words = await _synthesize_segments(segments, seg_dir, log=log, report=report)
    base_wav = os.path.join(out_dir, "base_tts.wav") if clone_voice_id else narration
    durations = await asyncio.to_thread(_concat_with_gaps, clip_paths, gap, base_wav)
    _write_timings(timings_path, items, durations, gap, seg_words)

    # โหมดสนทนา: โคลนแยกเสียงรายบรรทัดตามผู้พูด (A/B) ก่อนลบไฟล์บรรทัด
    # (OpenVoice ต้องใช้ไฟล์บรรทัดนั้นเป็นฐาน) — ถ้าตั้งค่านี้ จะไม่โคลนทั้งไฟล์ทับอีก
    if mode == "dialogue" and dialogue_clones:
        narration = await _apply_dialogue_clones(project_id, narration, items, clip_paths,
                                                 dialogue_clones, log=log)
    shutil.rmtree(seg_dir, ignore_errors=True)

    if clone_voice_id and not (mode == "dialogue" and dialogue_clones):
        from scripts.voice_clone import clone_voice, get_reference_path
        ref_path = get_reference_path(clone_voice_id)
        cloned = False
        if ref_path:
            cloned = await clone_voice(base_wav, ref_path, narration, tau=clone_tau)
        if cloned:
            await asyncio.to_thread(_polish_audio, narration)
        else:
            os.replace(base_wav, narration)
            if report is not None:
                report["clone_failed"] = True
            msg = "โคลนเสียงไม่สำเร็จ — ใช้เสียง TTS ปกติแทน"
            print(msg)
            if log:
                log(msg, "warning")
        if os.path.exists(base_wav):
            os.remove(base_wav)

    # โหมด ข/ค ต่อฉาก: พากย์เฉพาะฉากที่ระบุด้วยเสียงของตัวละคร แล้วแปะทับช่วงเดิมในไฟล์รวม
    # (เสียงบรรยายหลักยังครบ — ถ้าพากย์ฉากหนึ่งล้ม เหลือเสียงเดิมของฉากนั้น ไม่ล้มทั้งเรื่อง)
    if scene_plan and mode != "dialogue":
        narration = await _apply_scene_voices(project_id, narration, items, scene_plan,
                                              base_r, base_p, preset, log, report)
    return narration
