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
oc_runner.py - ให้ OpenCode (OC serve เบื้องหลัง พอร์ต 4096) ทำงานให้ลุงพีแบบเต็มรูปแบบ
ผ่านลุงพี agent (เสียง/พิมพ์) โดยแบ่ง 2 ขั้นเพื่อความปลอดภัย:
  1) propose_plan() - OC "เสนอแผน" อย่างเดียวยังไม่แตะเครื่องมือ/ไฟล์ใด ๆ (เอเจนต์ lungpee-plan: อ่านอย่างเดียว)
  2) execute_plan() - ผู้ใช้กดอนุมัติแผนแล้วเท่านั้น จึงรันจริงด้วย --auto (เอเจนต์ lungpee: ไฟล์ .opencode/agent/lungpee.md)

รูปแบบเดียวกับ oc-bridge ของ ASC Studio (scripts/oc-bridge/oc-bridge.mjs):
สั่ง `opencode run --attach http://127.0.0.1:4096 --format json` เก็บเฉพาะข้อความสุดท้าย
สำคัญ: stdio stdin ต้องเป็น 'ignore' ไม่งั้น opencode run รอข้อความจาก stdin ไม่จบ (เจอตอนทดสอบจริง)
"""
import json
import logging
import os
import subprocess
import threading
import time
from pathlib import Path

log = logging.getLogger(__name__)
_LOCK = threading.Lock()   # รันงาน OC ได้ทีละงาน (เซิร์ฟเวอร์ตัวเดียวกับ piBot bridge)
_SERVE = "http://127.0.0.1:4096"
PLAN_TIMEOUT = 240
EXEC_TIMEOUT = 900


def _find_localai() -> Path:
    p = Path(__file__).resolve().parent
    while p.parent != p:
        if (p / "tools" / "opencode").is_dir():
            return p
        p = p.parent
    return Path(__file__).resolve().parent.parent


LOCALAI = _find_localai()
OC_HOME = LOCALAI / "tools" / "opencode"
OC_EXE = os.environ.get("OPENCODE_EXE") or str(OC_HOME / "node_modules" / "opencode-ai" / "bin" / "opencode.exe")
DEFAULT_CWD = str(OC_HOME / "ascs-work")


def _extract_say(out: str):
    """ข้อความคำตอบสุดท้ายจาก event แบบ json ของ `opencode run --format json`"""
    groups = {}
    for line in out.splitlines():
        s = line.strip()
        if not s.startswith("{"):
            continue
        try:
            ev = json.loads(s)
        except ValueError:
            continue
        part = ev.get("part") or {}
        if part.get("type") == "text" and str(part.get("text") or "").strip():
            groups.setdefault(part.get("messageID") or "m", {})[part.get("id") or "p"] = part["text"].strip()
    if groups:
        # รวมทุกข้อความของผู้ช่วยตามลำดับ (รวมคำนำระหว่างใช้เครื่องมือด้วย) — ขั้นวางแผนต้องการเห็นเนื้อหาครบ ไม่ใช่แค่ก้อนสุดท้าย
        parts = []
        for g in groups.values():
            t = "\n\n".join(g.values()).strip()
            if t:
                parts.append(t)
        return "\n\n".join(parts).strip() or None
    # ไม่มีข้อความจากโมเดลเลย: ถ้าเอาต์พุตเป็น event JSON ล้วนให้คืน None (ห้ามเอาก้อน JSON ไปพูด/แสดงแทนคำตอบ)
    lines = [l.strip() for l in out.splitlines() if l.strip()]
    if not lines or sum(1 for l in lines if l.startswith("{")) >= max(1, len(lines) // 2):
        return None
    return "\n".join(lines[-30:])


CANCELLED = "CANCELLED"   # err พิเศษ: ผู้ใช้กดหยุดตอบ — ผู้เรียกห้ามลอง fallback ต่อ (จะไปเริ่มงานใหม่ทันที)


def _run(prompt: str, title: str, timeout_s: int, cwd: str, auto: bool = False, agent: str = None, stop_event=None):
    env = dict(os.environ)
    env.update({
        "XDG_CONFIG_HOME": str(OC_HOME / "home" / "config"),
        "XDG_DATA_HOME": str(OC_HOME / "home" / "data"),
        "XDG_CACHE_HOME": str(OC_HOME / "home" / "cache"),
        "XDG_STATE_HOME": str(OC_HOME / "home" / "state"),
        "OPENCODE_CONFIG": str(OC_HOME / "home" / "config" / "opencode" / "opencode.json"),
        "PYTHONIOENCODING": "utf-8",
        "PYTHONUTF8": "1",
    })
    args = [OC_EXE, "run", "--attach", _SERVE, "--format", "json", "--title", title, "--dir", cwd]
    if agent:
        args += ["--agent", agent]
    if auto:   # --auto อนุมัติเฉพาะสิทธิ์ที่ไม่ได้ถูกห้ามไว้ชัดเจน (headless ไม่มีหน้าจอให้กด จึงจำเป็น ไม่งั้นงานจบเงียบ)
        args.append("--auto")
    args.append(prompt)
    log.info("oc_runner: เริ่ม %s (cwd=%s auto=%s)", title, cwd, auto)
    try:
        proc = subprocess.Popen(args, cwd=cwd, env=env, stdin=subprocess.DEVNULL,
                                stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                text=True, encoding="utf-8", errors="replace")
    except OSError as e:
        return None, f"เปิด OpenCode ไม่ได้: {e}"
    # รอจบแบบวนเช็คทุกวินาที (communicate เรียกซ้ำหลัง TimeoutExpired ได้) เพื่อให้ปุ่มหยุดตอบยกเลิกได้ทันที
    deadline = time.time() + timeout_s
    while True:
        try:
            out, err = proc.communicate(timeout=1)
            break
        except subprocess.TimeoutExpired:
            if stop_event is not None and stop_event.is_set():
                proc.kill()
                out, err = proc.communicate()
                log.info("oc_runner: ผู้ใช้กดหยุดตอบ — ฆ่า %s แล้ว", title)
                return _extract_say(out or ""), CANCELLED
            if time.time() >= deadline:
                proc.kill()
                out, err = proc.communicate()
                return _extract_say(out or ""), f"หมดเวลา {timeout_s} วินาทีระหว่างทำงาน"
    say = _extract_say(out or "")
    if say:
        return say, None
    tail = (err or "").strip().splitlines()[-3:]
    return None, "OC ไม่ตอบกลับ" + (f" ({' / '.join(tail)})" if tail else "")


def propose_plan(task: str, cwd: str = DEFAULT_CWD, stop_event=None):
    """ให้ OC เสนอแผนอย่างเดียว — ห้ามแตะเครื่องมือ/ไฟล์ใด ๆ ในขั้นนี้"""
    prompt = "\n".join([
        "คุณคือ ลุงพี (OpenCode agent สำหรับงานแก้โค้ด ผ่านโปรแกรมผู้ช่วยเสียง lungpee-agent) ที่ทำงานเบื้องหลังให้ผู้ใช้ (เจ้าของเครื่อง)",
        f"งานที่ผู้ใช้สั่ง: {task}",
        "ตอนนี้เป็นขั้น «เสนอแผน» เท่านั้น:",
        "- อ่าน/ค้นหาไฟล์เพื่อวางแผนได้ แต่ห้ามแก้ไฟล์ ห้ามรันคำสั่ง ห้ามเปิดโปรแกรม (ระบบล็อกเครื่องมือเหล่านั้นไว้แล้วในขั้นนี้)",
        "- ตอบเป็นภาษาไทยกระชับ: จะทำอะไรบ้างเป็นข้อ ๆ ไม่เกิน 8 ขั้น ให้ระบุไฟล์ โฟลเดอร์ โปรแกรม หรือคำสั่งที่จะใช้ให้ชัด",
        "- ท้ายสุดเขียนบรรทัดเดียวว่า: พร้อมทำเมื่อผู้ใช้กดอนุมัติ",
    ])
    with _LOCK:
        # เอเจนต์ lungpee-plan ถูกล็อกสิทธิ์แก้ไฟล์/รันคำสั่งไว้ใน opencode.json แล้ว --auto ที่นี่อนุมัติเฉพาะเครื่องมืออ่าน/วางแผน
        # (ไม่งั้น run แบบ headless จะขออนุญาตไม่ได้แล้วจบเงียบโดยไม่มีข้อความ - เจอตอนทดสอบจริง)
        say, err = _run(prompt, "lungpee-agent: เสนอแผน", PLAN_TIMEOUT, cwd, auto=True, agent="lungpee-plan", stop_event=stop_event)
        if err == CANCELLED:
            return say, CANCELLED
        if not say:
            # บางครั้งเซสชันจบเงียบเมื่อโมเดลชนสิทธิ์ที่ถูกห้าม — ถอยไปเอเจนต์หลักด้วยคำสั่งสั้นแบบข้อความล้วน
            # (รูปแบบสั้นนี้ทดสอบจริงแล้ว: โมเดลตอบแผนเป็นข้อความโดยไม่สร้างไฟล์)
            short = (f"ช่วยวางแผนงานนี้เป็นข้อ ๆ สั้น ๆ ไม่เกิน 8 ขั้น ห้ามลงมือทำเอง ห้ามสร้างหรือแก้ไฟล์ใด ๆ: {task} "
                     "ท้ายสุดเขียนบรรทัดเดียวว่า พร้อมทำเมื่อผู้ใช้กดอนุมัติ")
            say, err = _run(short, "lungpee-agent: เสนอแผน (ข้อความล้วน)", PLAN_TIMEOUT, cwd, auto=True, stop_event=stop_event)
            if err == CANCELLED:
                return say, CANCELLED
        if say and "พร้อมทำเมื่อผู้ใช้กดอนุมัติ" not in say:
            # โมเดลบางครั้งจบหลังอ่านไฟล์โดยไม่สรุปแผน — ถามซ้ำแบบข้อความล้วนอีกครั้งเดียว
            say2, _err2 = _run(f"ช่วยวางแผนงานนี้เป็นข้อ ๆ สั้น ๆ ไม่เกิน 8 ขั้น ห้ามลงมือทำเอง ห้ามสร้างหรือแก้ไฟล์ใด ๆ และห้ามเรียกเครื่องมือเพิ่ม ตอบเป็นข้อความอย่างเดียว: {task} ท้ายสุดเขียนบรรทัดเดียวว่า พร้อมทำเมื่อผู้ใช้กดอนุมัติ",
                               "lungpee-agent: เสนอแผน (ถามซ้ำ)", PLAN_TIMEOUT, cwd, auto=True, stop_event=stop_event)
            if say2:
                return say2, None
        return say, err


def execute_plan(task: str, plan: str, cwd: str = DEFAULT_CWD, stop_event=None):
    """ลงมือทำงานจริงหลังผู้ใช้กดอนุมัติแผนแล้ว — OC ใช้เครื่องมือได้เต็มที่"""
    prompt = "\n".join([
        "คุณคือ ลุงพี (OpenCode agent สำหรับงานแก้โค้ด ผ่านโปรแกรมผู้ช่วยเสียง lungpee-agent) ที่ทำงานเบื้องหลังให้ผู้ใช้ (เจ้าของเครื่อง)",
        "ผู้ใช้กดอนุมัติแผนนี้แล้ว ให้ลงมือทำงานให้เสร็จจริงโดยใช้เครื่องมือได้เต็มที่",
        f"งานเดิม: {task}",
        f"แผนที่อนุมัติ:\n{plan}",
        "กติกา:",
        "- ทำตามแผนให้ครบ ถ้าติดปัญหาให้ปรับวิธีที่ยังอยู่ในขอบเขตงานเดิมแล้วทำต่อให้จบ ไม่ต้องรอถาม",
        "- ห้ามลบไฟล์หรือโฟลเดอร์ใด ๆ เด็ดขาด (ย้าย/แก้/สร้างได้ตามแผน)",
        "- ถ้าต้องสั่งงานใน ASC Studio ให้ใช้ ascs_command โดยขึ้นต้นข้อความด้วย [oc-drive] เสมอ และห้ามกดยืนยันการ์ด (apply) เอง",
        "- ตอบกลับเฉพาะ «สรุปผลสุดท้าย» ที่จะพูดให้ผู้ใช้ฟัง เป็นภาษาไทยสั้น ๆ ว่าเสร็จอะไรไปบ้าง ไฟล์ใดถูกสร้าง/แก้ที่ไหน",
    ])
    with _LOCK:
        # ขั้นลงมือทำจริงใช้เอเจนต์ lungpee (primary · กฎลุงพีเต็มรูปแบบในไฟล์ agent)
        # ถ้าเครื่องนั้นยังไม่มีเอเจนต์นี้ (เช่นยังไม่ได้ติดตั้งไฟล์ agent) จะเงียบ/ไม่ตอบ — ถอยไปเอเจนต์หลักให้งานไม่ค้าง
        say, err = _run(prompt, "lungpee-agent: ลงมือทำงาน", EXEC_TIMEOUT, cwd, auto=True, agent="lungpee", stop_event=stop_event)
        if err == CANCELLED:
            return say, CANCELLED
        if not say:
            say, err = _run(prompt, "lungpee-agent: ลงมือทำงาน (เอเจนต์หลัก)", EXEC_TIMEOUT, cwd, auto=True, stop_event=stop_event)
        return say, err
