# ============================================================================
# ProInventive Suite
# Copyright (C) 2024-2569 ProInventive. All rights reserved.
#
# PROPRIETARY AND CONFIDENTIAL
# Unauthorized use, copying, or distribution is prohibited.
# Author: Peerapong (Lungpee) -- ProInventive -- giskku@gmail.com
# ============================================================================

"""ทะเบียนตัวละครประจำเรื่อง + รูปแบบภาพต่อฉาก (ก/ข/ค) สำหรับ YT Shorts

เลือกรูปแบบได้ทั้งระดับเรื่อง (ค่าตั้งในการสร้าง) และระดับฉาก (field "kind" ในฉาก):
    narrate — ก. เล่าเรื่อง: ภาพสต็อก/ภาพ AI ตามฉาก + เสียงบรรยาย (พฤติกรรมเดิมของ YT ทุกอย่าง)
    still   — ข. ตัวการ์ตูนประจำเรื่องแบบภาพนิ่ง: ภาพตัวละครคงที่ (prompt คงที่ + seed) สลับตามฉาก
    talk    — ค. ตัวการ์ตูนพูดได้: ภาพตัวละครนิ่ง + ปากขยับตามจังหวะเสียงจริง (timings.json) ในขั้นเรนเดอร์
              เป็นการขยับปากแบบประหยัด (เปิด/ปิดตามพลังงานเสียง) ไม่ใช่ lip-sync ระดับฟอนีม

ตัวละคร 1 ตัว = {id, name, look_prompt (อังกฤษคงที่ทุกภาพ), persona (ไทย), voice, clone_voice_id, clone_engine}
เก็บที่ characters/characters.json (แยกจาก data ของ Multi Tools) — แก้ผ่าน API /api/characters ได้เลย
"""
import hashlib
import json
import os
import re
import uuid

CHARACTERS_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "characters")
CHARACTERS_FILE = os.path.join(CHARACTERS_DIR, "characters.json")
KINDS = ("narrate", "still", "talk")
DEFAULT_KIND = "narrate"
# ลายเซ็นภาพคงที่ของแต่ละตัวละคร (seed จากชื่อ+คำอธิบาย) — ภาพเดียวกันprompt+seed ให้หน้าตาใกล้เคียงกันข้ามฉาก
_STYLE = "flat 2D cartoon illustration, clean lines, consistent character design, same face and outfit in every image"


def _slug(text: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", (text or "").lower()).strip("-")
    return s[:32] or "char"


def _seed_for(character: dict) -> int:
    h = hashlib.md5(f"{character.get('name','')}|{character.get('look_prompt','')}".encode("utf-8")).hexdigest()
    return int(h[:8], 16) % 2_000_000_000


def load_all() -> list[dict]:
    try:
        with open(CHARACTERS_FILE, encoding="utf-8") as f:
            data = json.load(f)
        return data if isinstance(data, list) else []
    except (OSError, ValueError):
        return []


def save_all(items: list[dict]) -> None:
    os.makedirs(CHARACTERS_DIR, exist_ok=True)
    tmp = CHARACTERS_FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(items, f, ensure_ascii=False, indent=2)
    os.replace(tmp, CHARACTERS_FILE)


def get(cid: str) -> dict | None:
    return next((c for c in load_all() if c.get("id") == cid), None)


def _clean(b: dict, cid: str | None = None) -> dict:
    name = (b.get("name") or "").strip()
    look = (b.get("look_prompt") or "").strip()
    if not name:
        raise ValueError("ใส่ชื่อตัวละคร")
    if not look:
        raise ValueError("ใส่คำอธิบายรูปร่างหน้าตาชุด (look_prompt)")
    out = {
        "id": cid or (f"{_slug(name)}-{uuid.uuid4().hex[:4]}"),
        "name": name[:60],
        "look_prompt": look[:500],
        "persona": (b.get("persona") or "").strip()[:300],
        "voice": (b.get("voice") or "female").strip() or "female",
        "clone_voice_id": (b.get("clone_voice_id") or "").strip(),
        "clone_engine": (b.get("clone_engine") or "openvoice").strip() or "openvoice",
    }
    out["seed"] = _seed_for(out)
    return out


def upsert(b: dict, cid: str | None = None) -> dict:
    items = load_all()
    c = _clean(b, cid)
    items = [x for x in items if x.get("id") != c["id"]]
    items.append(c)
    save_all(items)
    return c


def remove(cid: str) -> None:
    save_all([c for c in load_all() if c.get("id") != cid])


def character_prompt(character: dict, action: str = "") -> str:
    """Prompt ภาพของฉากหนึ่งสำหรับตัวละครตัวนี้ — ล็อกหน้าตา/ชุดคงที่ แล้วเติมแอ็กชัน/ฉากตามบท"""
    base = f"{character.get('look_prompt','').strip()}, {_STYLE}"
    act = (action or "").strip()
    return f"{base}, {act}" if act else base


def scene_kind(scene: dict, default_kind: str = DEFAULT_KIND) -> str:
    k = (scene.get("kind") or "").strip().lower()
    return k if k in KINDS else (default_kind if default_kind in KINDS else DEFAULT_KIND)


def scene_character(scene: dict) -> dict | None:
    """ตัวละครที่พูด/โผล่ในฉากนี้ (field "character" = id) หรือ None ถ้าไม่มี/ถูกลบไปแล้ว"""
    cid = (scene.get("character") or "").strip()
    return get(cid) if cid else None


async def ensure_character_images(project_id: str, characters: list[dict], engine: str = "flux",
                                  shape: str = "portrait", log=None) -> dict[str, str]:
    """สร้างภาพประจำตัวละคร (ใบหน้าเต็มตัว ยืนตรง) เก็บที่ projects/<id>/characters/<cid>.png
    ใช้ seed คงที่ของตัวละคร — เรียกเฉพาะตอนสร้างเรื่องใหม่ ไม่สร้างซ้ำถ้ามีไฟล์อยู่แล้ว"""
    from scripts.ai_images import generate_images, is_available
    if not characters or not is_available():
        return {}
    out_dir = os.path.join("projects", project_id, "characters")
    os.makedirs(out_dir, exist_ok=True)
    todo, paths = [], []
    for c in characters:
        p = os.path.join(out_dir, f"{c['id']}.png")
        if os.path.exists(p):
            paths.append((c["id"], p))
        else:
            todo.append(c)
    if todo:
        if log:
            log(f"สร้างภาพประจำตัวละคร {len(todo)} ตัว (seed คงที่ของแต่ละตัว)...")
        prompts = [character_prompt(c, "full body standing portrait, facing camera, neutral background")
                   for c in todo]
        made = await generate_images(prompts, engine, shape)
        import shutil
        for c, src in zip(todo, made):
            if src and os.path.exists(src):
                dst = os.path.join(out_dir, f"{c['id']}.png")
                shutil.copy2(src, dst)
                paths.append((c["id"], dst))
            elif log:
                log(f"สร้างภาพตัวละคร {c.get('name')} ไม่สำเร็จ — ฉากของตัวนี้จะใช้ภาพ AI ปกติ", "warning")
    return dict(paths)


POSE_ACTIONS = ("arms relaxed at sides, smiling",
                "one hand raised waving hello",
                "hands on hips, confident stance",
                "arms crossed, thinking pose")


async def ensure_character_poses(project_id: str, character: dict, engine: str = "flux",
                                 shape: str = "portrait", log=None) -> list[str]:
    """แบบ B: สร้างภาพเดียวกันหลายอิริยาบถ (หน้าตา/ชุดคงที่ prompt+seed เดิม) เก็บที่ characters/<id>_pose<n>.png
    คืน list ของ path ที่สำเร็จ (เรียงตาม POSE_ACTIONS) — เรียกใช้เฉพาะฉาก talk เพื่อให้สลับท่าได้ลื่น"""
    from scripts.ai_images import generate_images, is_available
    if not character or not is_available():
        return []
    out_dir = os.path.join("projects", project_id, "characters")
    os.makedirs(out_dir, exist_ok=True)
    todo, paths = [], []
    for i, act in enumerate(POSE_ACTIONS):
        p = os.path.join(out_dir, f"{character['id']}_pose{i}.png")
        if os.path.exists(p):
            paths.append(p)
        else:
            todo.append((i, act, p))
    if todo:
        if log:
            log(f"สร้างภาพหลายอิริยาบถของ {character.get('name')} ({len(todo)} ท่า)...")
        prompts = [character_prompt(character, act + ", full body, facing camera, neutral background")
                   for _, act, _ in todo]
        made = await generate_images(prompts, engine, shape)
        import shutil
        for (i, act, dst), src in zip(todo, made):
            if src and os.path.exists(src):
                shutil.copy2(src, dst)
                paths.append(dst)
            elif log:
                log(f"สร้างท่า {i + 1} ของ {character.get('name')} ไม่สำเร็จ — ข้ามท่านั้น", "warning")
    # เรียงตามลำดับท่าเสมอ (pose0..n) เพื่อให้สลับท่าตรงตำแหน่ง
    return sorted(paths)


# ท่าเดินสำหรับสลับเฟรมเป็นอนิเมชันก้าวขา (แบบข้อ 1: เดิน+พูดพร้อมกันได้ในฉาก talk)
# ลำดับ 0..5: ยืนก้าวขาซ้าย -> กลาง -> ยืนก้าวขาขวา -> กลางซ้ำ (วนเป็นวงจรเดินต่อเนื่อง)
WALK_ACTIONS = ("standing, left leg stepping forward, arms swinging naturally",
                "mid-stride, both feet off the ground slightly, arms swinging",
                "standing, right leg stepping forward, arms swinging naturally",
                "mid-stride, both feet off the ground slightly, arms swinging")


async def ensure_character_walk(project_id: str, character: dict, engine: str = "flux",
                                shape: str = "portrait", log=None) -> list[str]:
    """สร้างภาพวงจรเดินของตัวละคร เก็บที่ characters/<id>_walk<n>.png (หน้าตา/ชุดคงที่ prompt+seed เดิม)
    คืน list path เรียงตามลำดับก้าว — ใช้สลับเฟรมเป็นอนิเมชันเดินในฉาก (talking_head โหมด walk)"""
    from scripts.ai_images import generate_images, is_available
    if not character or not is_available():
        return []
    out_dir = os.path.join("projects", project_id, "characters")
    os.makedirs(out_dir, exist_ok=True)
    todo, paths = [], []
    for i, act in enumerate(WALK_ACTIONS):
        p = os.path.join(out_dir, f"{character['id']}_walk{i}.png")
        if os.path.exists(p):
            paths.append(p)
        else:
            todo.append((i, act, p))
    if todo:
        if log:
            log(f"สร้างภาพท่าเดินของ {character.get('name')} ({len(todo)} เฟรม)...")
        prompts = [character_prompt(character, act + ", full body, side profile facing right, neutral background")
                   for _, act, _ in todo]
        made = await generate_images(prompts, engine, shape)
        import shutil
        for (i, act, dst), src in zip(todo, made):
            if src and os.path.exists(src):
                shutil.copy2(src, dst)
                paths.append(dst)
            elif log:
                log(f"สร้างเฟรมเดินที่ {i + 1} ไม่สำเร็จ — ข้ามเฟรมนั้น", "warning")
    return sorted(paths)


def talk_overlay_box(width: int, height: int) -> tuple[int, int, int, int]:
    """กล่องปากบนภาพตัวละคร (สัดส่วนมาตรฐานของภาพยืนเต็มตัวที่สร้างด้วย prompt เดียวกัน)
    คืน (x, y, w, h) เป็นพิกเซล — ใช้ซ้อนชั้นปากขยับในขั้นเรนเดอร์ (scripts/talking_head.py)"""
    # ใบหน้าอยู่ช่วงบน ~18-30% ของความสูง สำหรับภาพยืนเต็มตัว; ปากอยู่ล่างของใบหน้า
    cx, cy = width // 2, int(height * 0.24)
    w, h = max(24, width // 10), max(10, height // 45)
    return max(0, cx - w // 2), max(0, cy - h // 2), w, h
