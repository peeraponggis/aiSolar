# ============================================================================
# ProInventive Suite
# Copyright (C) 2024-2569 ProInventive. All rights reserved.
#
# PROPRIETARY AND CONFIDENTIAL
# Unauthorized use, copying, or distribution is prohibited.
# Author: Peerapong (Lungpee) -- ProInventive -- giskku@gmail.com
# ============================================================================

#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
voice_input.py - พูดคำสั่งแบบกดปุ่ม/คีย์ลัดแล้วพูด (push-to-talk) ถอดเสียงเป็นข้อความด้วย
faster-whisper (ออฟไลน์ ทำงานบน CPU) แล้วส่งต่อให้ agent loop ใน agent.py

พอร์ตมาจาก F:/LocalAI/translation/voice_input.py ของ Local Translator แบบแทบไม่แก้ (ไม่มี
Tkinter หรือโค้ดเฉพาะโปรแกรมแปลผูกอยู่เลยตั้งแต่ต้น - รับแค่ queue.Queue ธรรมดา)

เลือกรันบน CPU ไม่ใช่ GPU เพราะ GPU ของเครื่องถูกโมเดลคุยด้วย (Ollama) ใช้อยู่แล้ว การแย่ง VRAM
กันจะทำให้ทั้งสองช้าลง ส่วนโมเดลขนาด "small" เลือกเพราะแม่นพอสำหรับภาษาไทย/อังกฤษ แต่ยังโหลด/
ถอดเสียงสั้นๆ ได้ในไม่กี่วินาทีบน CPU ทั่วไป ไม่ใช้โหมดฟังตลอดเวลา (wake-word) เพราะกินทรัพยากร
ต่อเนื่องและมีประเด็นความเป็นส่วนตัว จึงใช้โหมดกดปุ่มพูด/กดอีกทีเพื่อหยุด เหมือนเครื่องส่งวิทยุ

โมเดลถูกโหลดครั้งแรกตอนเริ่มอัดเสียงครั้งแรก (lazy, ในเธรดพื้นหลัง ไม่บล็อก UI) เพื่อไม่ให้
ผู้ที่ไม่ใช้ฟีเจอร์นี้ต้องรอโหลดฟรีๆ ตอนเปิดโปรแกรม ครั้งแรกจะดาวน์โหลดจาก Hugging Face
(~500 MB ต้องต่ออินเทอร์เน็ต) แล้วแคชไว้ใช้ครั้งต่อไปโดยไม่ต้องโหลดซ้ำ

คำศัพท์เฉพาะ (ชื่อ "ลุงพี" เอง, ชื่อโปรแกรม ฯลฯ) ที่ Whisper มักฟังผิด ("ลุงพี" เคยถูกถอดเป็น
"ลงคี่"/"ลงพี่" ตอนทดสอบจริง) แก้โดยส่ง initial_prompt ให้โมเดล - เป็นฟีเจอร์มาตรฐานของ Whisper
ที่ช่วย "โน้มเอียง" คำศัพท์/โทนการถอดเสียงไปทางคำที่กำหนดไว้ ไม่ใช่การเทรนโมเดลใหม่หรือเก็บเสียง
ผู้ใช้จริงๆ (เบากว่ามากและไม่ต้องมีขั้นตอนอัดเสียงฝึกโมเดลแยก) รายชื่อคำอยู่ใน voice_vocab.txt
แก้ไฟล์นั้นเพิ่มคำเองได้เลยโดยไม่ต้องแก้โค้ด
"""
import logging
import os
import threading

import numpy as np
import sounddevice as sd

log = logging.getLogger(__name__)

MODEL_SIZE = "small"
SAMPLE_RATE = 16000
MAX_SECONDS = 30          # กันอัดค้างถ้าผู้ใช้ลืมกดหยุด
MIN_SECONDS = 0.3         # สั้นกว่านี้ถือว่าไม่ได้พูดอะไร (กดพลาด/ปล่อยเร็วไป)
VOCAB_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "voice_vocab.txt")


def _load_vocab_prompt():
    """อ่านรายการคำศัพท์จาก voice_vocab.txt (บรรทัดละคำ/วลี, # นำหน้า = คอมเมนต์) มาต่อกันเป็น
    ข้อความเดียวให้ Whisper ใช้เป็น initial_prompt คืน None ถ้าไม่มีไฟล์/ไม่มีคำเลย"""
    try:
        with open(VOCAB_FILE, "r", encoding="utf-8") as f:
            words = [line.strip() for line in f if line.strip() and not line.strip().startswith("#")]
        return " ".join(words) if words else None
    except Exception:
        return None

_model = None
_model_lock = threading.Lock()


def _get_model():
    global _model
    with _model_lock:
        if _model is None:
            from faster_whisper import WhisperModel
            log.info("กำลังโหลดโมเดลถอดเสียง faster-whisper (%s, CPU) ครั้งแรก ...", MODEL_SIZE)
            _model = WhisperModel(MODEL_SIZE, device="cpu", compute_type="int8")
            log.info("โหลดโมเดลถอดเสียงเสร็จแล้ว")
    return _model


def _device_name(dev):
    try:
        return (dev.get("name") or "").strip()
    except Exception:
        try:
            return (dev["name"] or "").strip()
        except Exception:
            return str(dev).strip()


def _is_input_device(dev):
    try:
        return int(dev.get("max_input_channels") or 0) > 0
    except Exception:
        try:
            return int(dev["max_input_channels"]) > 0
        except Exception:
            return False


def list_input_devices():
    """รายชื่อไมค์ในเครื่อง (ชื่ออุปกรณ์ ไม่เอาซ้ำ) — ใช้ทำช่องเลือกไมค์ในหน้าตั้งค่า
    หมายเหตุ: sd.query_devices(kind="input") คืน dict ของอุปกรณ์เริ่มต้นตัวเดียว ไม่ใช่รายการทั้งหมด
    จึงต้องดึง query_devices() ทั้งหมดแล้วกรอง max_input_channels > 0
    คืน [] ถ้า sounddevice เปิดอุปกรณ์ไม่ได้ (หน้าตั้งค่าจะเหลือแค่ค่าเริ่มต้นของ Windows)"""
    try:
        names = []
        for dev in sd.query_devices():
            if not _is_input_device(dev):
                continue
            name = _device_name(dev)
            if name and name not in names:
                names.append(name)
        return names
    except Exception:
        log.warning("อ่านรายชื่อไมค์ไม่ได้", exc_info=True)
        return []


class VoiceInput:
    """q: queue.Queue ของ agent.py - ส่งผลลัพธ์กลับเป็น ("stt_recording", bool) /
    ("stt_done", text) / ("stt_error", msg) ให้ main loop อ่านแล้วส่งต่อให้ agent ประมวลผล"""

    def __init__(self, q, device_name=""):
        self.q = q
        self.device_name = device_name or ""  # ชื่อไมค์จากหน้าตั้งค่า (ว่าง = ค่าเริ่มต้นของ Windows)
        self.recording = False
        self._frames = []
        self._stream = None
        self._max_timer = None

    def _resolve_device(self):
        """ชื่อไมค์ที่เก็บไว้ -> ดัชนีอุปกรณ์ปัจจุบัน (เลขลำดับเปลี่ยนได้เวลาเสียบ/ถอด จึงเก็บเป็นชื่อ)
        หาไม่เจอ/ไม่ได้เลือก = None (ใช้ค่าเริ่มต้นของ Windows)"""
        if not self.device_name:
            return None
        try:
            for idx, dev in enumerate(sd.query_devices()):
                if _is_input_device(dev) and _device_name(dev) == self.device_name:
                    return idx
            log.warning("ไม่พบไมค์ที่เลือกไว้ (%s) — ใช้ไมค์เริ่มต้นของ Windows แทน", self.device_name)
        except Exception:
            log.warning("หาไมค์ที่เลือกไว้ไม่สำเร็จ — ใช้ไมค์เริ่มต้นของ Windows แทน", exc_info=True)
        return None

    def toggle(self):
        self.stop() if self.recording else self.start()

    def start(self):
        if self.recording:
            return
        self._frames = []
        threading.Thread(target=_get_model, daemon=True).start()   # เริ่มโหลดโมเดลล่วงหน้าระหว่างอัด

        def callback(indata, frames, time_info, status):
            if status:
                log.debug("sounddevice status: %s", status)
            self._frames.append(indata.copy())

        try:
            self._stream = sd.InputStream(samplerate=SAMPLE_RATE, channels=1, dtype="float32", callback=callback, device=self._resolve_device())
            self._stream.start()
        except Exception as e:
            log.warning("เปิดไมโครโฟนไม่ได้", exc_info=True)
            self.q.put(("stt_error", f"เปิดไมโครโฟนไม่ได้: {e}"))
            return
        self.recording = True
        self._max_timer = threading.Timer(MAX_SECONDS, self.stop)
        self._max_timer.daemon = True; self._max_timer.start()
        self.q.put(("stt_recording", True))

    def stop(self):
        if not self.recording:
            return
        self.recording = False
        if self._max_timer:
            self._max_timer.cancel(); self._max_timer = None
        self.q.put(("stt_recording", False))
        try:
            self._stream.stop(); self._stream.close()
        except Exception:
            log.debug("ปิดสตรีมไมโครโฟนไม่สำเร็จ", exc_info=True)
        frames, self._frames = self._frames, []
        if not frames:
            self.q.put(("stt_error", "ไม่ได้ยินเสียง ลองพูดอีกครั้ง")); return
        audio = np.concatenate(frames, axis=0).flatten()
        if len(audio) < SAMPLE_RATE * MIN_SECONDS:
            self.q.put(("stt_error", "ไม่ได้ยินเสียง ลองพูดอีกครั้ง")); return

        def job():
            try:
                model = _get_model()
                segments, _info = model.transcribe(audio, language=None, vad_filter=True,
                                                   initial_prompt=_load_vocab_prompt())
                text = "".join(seg.text for seg in segments).strip()
                if text:
                    self.q.put(("stt_done", text))
                else:
                    self.q.put(("stt_error", "ถอดเสียงไม่ได้ยินข้อความ ลองพูดอีกครั้ง"))
            except Exception as e:
                log.exception("ถอดเสียงผิดพลาด")
                self.q.put(("stt_error", str(e)))
        threading.Thread(target=job, daemon=True).start()
