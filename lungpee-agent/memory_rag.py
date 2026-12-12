# ============================================================================
# ProInventive Suite
# Copyright (C) 2024-2569 ProInventive. All rights reserved.
#
# PROPRIETARY AND CONFIDENTIAL
# Unauthorized use, copying, or distribution is prohibited.
# Author: Peerapong (Lungpee) -- ProInventive -- giskku@gmail.com
# ============================================================================

# -*- coding: utf-8 -*-
"""
memory_rag.py - บันทึกคำสั่ง/เรื่องที่ผู้ใช้สั่งไว้ แล้วค้นกลับมาแบบ RAG ก่อนตอบคำถามถัดไป

ทุกคำถามที่ลุงพีรับ (พิมพ์/เสียง/API) ถูกบันทึกอัตโนมัติลง
%APPDATA%\\lungpee-agent\\memory.json (เฉพาะในเซสชันนี้ + ข้ามเซสชัน อยู่ในเครื่องนี้เท่านั้น)
พร้อมเวกเตอร์ embedding จากโมเดล bge-m3 ในเครื่อง (Ollama /api/embed) ถ้ามี —
ค้นด้วย cosine similarity เอาเรื่องใกล้เคียงสุด TOP_K รายการมาฉีดเข้า system prompt
ถ้า Ollama/embed ใช้ไม่ได้ จะถอยไปค้นด้วยคำสำคัญ (substring) แทน ไม่พังเงียบ (log เตือนไว้เสมอ)

เก็บสูงสุด MAX_RECORDS รายการล่าสุด (ตัดเก่าทิ้งอัตโนมัติ) — ข้อมูล "จำไว้ว่า..." (notes)
อยู่คนละไฟล์ใน settings.json ไม่เกี่ยวกับไฟล์นี้
"""
import json
import logging
import math
import os
import threading
import urllib.request
from datetime import datetime

log = logging.getLogger(__name__)

OLLAMA_URL = "http://" + os.environ.get("OLLAMA_HOST", "127.0.0.1:11434").replace("http://", "")
EMBED_MODEL = os.environ.get("LUNGPEE_EMBED_MODEL", "bge-m3")
MAX_RECORDS = 1000
TOP_K = 5
MIN_SCORE = 0.30        # cosine ต่ำกว่านี้ถือว่าไม่เกี่ยวพอ ไม่ฉีดเข้าระบบให้รก context

_DIR = os.path.join(os.environ.get("APPDATA", os.path.expanduser("~")), "lungpee-agent")
MEMORY_FILE = os.path.join(_DIR, "memory.json")
_LOCK = threading.Lock()


def _load():
    try:
        with open(MEMORY_FILE, "r", encoding="utf-8") as f:
            data = json.load(f)
        recs = data.get("records") if isinstance(data, dict) else data
        return recs if isinstance(recs, list) else []
    except FileNotFoundError:
        return []
    except Exception:
        log.warning("โหลดหน่วยจำ RAG ไม่สำเร็จ — เริ่มไฟล์ว่าง", exc_info=True)
        return []


def _save(records):
    os.makedirs(_DIR, exist_ok=True)
    tmp = MEMORY_FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump({"records": records}, f, ensure_ascii=False)
    os.replace(tmp, MEMORY_FILE)


def embed_texts(texts):
    """แปลงข้อความ list -> list ของเวกเตอร์ด้วย bge-m3 ผ่าน Ollama /api/embed
    คืน None ถ้าใช้ไม่ได้ (Ollama ปิด / ไม่มีโมเดล) — ผู้เรียกต้องมีทางถอย"""
    if not texts:
        return []
    try:
        body = json.dumps({"model": EMBED_MODEL, "input": list(texts)}).encode("utf-8")
        req = urllib.request.Request(OLLAMA_URL + "/api/embed", data=body,
                                     headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=120) as r:
            out = json.loads(r.read().decode("utf-8"))
        vecs = out.get("embeddings") or []
        return vecs if len(vecs) == len(list(texts)) else None
    except Exception as e:
        log.warning("embed ด้วย %s ไม่สำเร็จ (%s) — ค้นถอยไปใช้คำสำคัญแทน", EMBED_MODEL, e)
        return None


def _cosine(a, b):
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    return dot / (na * nb) if na and nb else 0.0


def _keyword_score(query, text):
    """คะแนนถอยเมื่อ embed ใช้ไม่ได้: นับคำ/ช่วงอักขระที่ตรงกัน (ภาษาไทยไม่มีช่องว่างเสมอ
    จึงเทียบทั้งคำที่แยกด้วยช่องว่าง และ substring ของแต่ละคำในคำถาม)"""
    q = query.lower()
    t = text.lower()
    score = 0
    for w in q.split():
        if len(w) >= 2 and w in t:
            score += len(w)
    if q.strip() and q.strip() in t:
        score += 10
    return score


def remember(text):
    """บันทึกคำสั่ง/คำถาม 1 รายการ (ตัดซ้ำติดกัน + จำกัดจำนวนล่าสุด) — เรียกหลังจบงานแต่ละครั้ง"""
    text = " ".join(str(text or "").split())
    if not text:
        return
    with _LOCK:
        records = _load()
        if records and records[-1].get("text") == text:
            return
        vecs = embed_texts([text])
        records.append({
            "ts": datetime.now().strftime("%Y-%m-%d %H:%M"),
            "text": text,
            "vec": vecs[0] if vecs else None,
        })
        if len(records) > MAX_RECORDS:
            records = records[-MAX_RECORDS:]
        try:
            _save(records)
        except Exception:
            log.warning("บันทึกหน่วยจำ RAG ไม่สำเร็จ", exc_info=True)


def search_context(query, k=TOP_K):
    """ค้นเรื่องที่บันทึกไว้ใกล้เคียงคำถามนี้สุด คืนข้อความพร้อมฉีดเข้า prompt (ว่าง = ไม่มีอะไรเกี่ยวพอ)"""
    query = " ".join(str(query or "").split())
    if not query:
        return ""
    with _LOCK:
        records = [r for r in _load() if (r.get("text") or "").strip()]
        if not records:
            return ""
        # เติมเวกเตอร์ให้รายการเก่าที่ยังไม่มี (เช่นบันทึกตอน Ollama ปิด)
        missing = [r for r in records if not r.get("vec")]
        if missing:
            vecs = embed_texts([r["text"] for r in missing])
            if vecs:
                for r, v in zip(missing, vecs):
                    r["vec"] = v
                try:
                    _save(records)
                except Exception:
                    log.warning("บันทึกเวกเตอร์เติมกลับหน่วยจำ RAG ไม่สำเร็จ", exc_info=True)
        qvecs = embed_texts([query])
        hits = []
        if qvecs:
            qv = qvecs[0]
            scored = [( _cosine(qv, r.get("vec")), r) for r in records]
            hits = [r for s, r in sorted(scored, key=lambda p: p[0], reverse=True)
                    if s >= MIN_SCORE][:k]
        else:
            scored = [(_keyword_score(query, r["text"]), r) for r in records]
            hits = [r for s, r in sorted(scored, key=lambda p: p[0], reverse=True) if s > 0][:k]
        if not hits:
            return ""
        lines = ["เรื่อง/คำสั่งที่ผู้ใช้เคยบันทึกไว้ใกล้เคียงกับคำถามนี้ "
                 "(ใช้ประกอบคำตอบเฉพาะส่วนที่เกี่ยวจริง ถ้าไม่เกี่ยวอย่าฝืนโยง):"]
        lines += [f"- [{r.get('ts', '')}] {r['text']}" for r in hits]
        return "\n".join(lines)
