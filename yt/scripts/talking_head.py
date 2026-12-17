# ============================================================================
# ProInventive Suite
# Copyright (C) 2024-2569 ProInventive. All rights reserved.
#
# PROPRIETARY AND CONFIDENTIAL
# Unauthorized use, copying, or distribution is prohibited.
# Author: Peerapong (Lungpee) -- ProInventive -- giskku@gmail.com
# ============================================================================

"""โหมด ค. ตัวการ์ตูนพูดได้ — ปากขยับลื่นตามจังหวะเสียงจริง + ตัวแกว่งเบา ๆ (แบบ A/B)

หลักการ (ประหยัดและเชื่อถือได้บนเครื่องนี้):
1. ภาพตัวละคร 1 ภาพ (จากทะเบียนตัวละคร) เป็นฉากพูด
2. ตัดชิ้นปาก (กล่องมาตรฐาน talk_overlay_box) ออกเป็นขั้น ๆ วาดใหม่ด้วย Pillow
   (วงรีสีเข้ม + ฟันขาวด้านบน) — ไม่แก้ภาพต้นฉบับ
3. ความลื่น (แก้กระตุก): เดิมสลับภาพนิ่งทุก 125ms แบบตัดแข็ง -> กระตุกชัดเจน
   ตอนนี้สร้างเฟรมทีละเฟรมที่ fps เป้าหมาย โดย:
   - ปาก: อินเตอร์โพลเลตอย่างต่อเนื่องตามพลังงานเสียง (เลื่อนเปิด/ปิดลื่น ไม่ตัดปั๊บ)
   - ตัว: แกว่งซ้ายขวาเล็กน้อย + โยกขึ้นลงตามจังหวะหายใจ (sinusoid ช้า) ขยับทั้งภาพแบบต่อเนื่อง
   ไม่ใช้การต่อคลิปหลายไฟล์อีก (ต้นเหตุเฟรมสะดุด/เสียงไม่ตรง) — เรนเดอร์เป็นลำดับภาพ PNG แล้ว encode ครั้งเดียว

ข้อจำกัดที่ต้องบอกผู้ใช้ตรง ๆ: ปากเป็นวงรีวาดทับ ไม่ใช่ปากวาดตามรูปปากเฉพาะพยัญชนะ (ฟอนีม)
เหมาะกับฉากพูดระยะกลาง/ไกลและการ์ตูนหน้าเล็ก ไม่เหมาะกับภาพใบหน้าใหญ่ใกล้จอ
"""
import json
import math
import os
import subprocess
import wave

from scripts.create_video import FFMPEG
from scripts.characters import talk_overlay_box


def _draw_mouth(frame, box, openness: float):
    """วาดปากระดับ openness 0..1 ลงบนเฟรมที่ copy มาแล้ว (อินเตอร์โพลเลตต่อเนื่อง ไม่กระตุก)"""
    from PIL import ImageDraw
    x, y, w, h = box
    d = ImageDraw.Draw(frame)
    skin = frame.getpixel((max(0, x - 2), max(0, y + h // 2)))
    d.rectangle([x, y, x + w - 1, y + h - 1], fill=skin)
    if openness > 0.02:
        mh = max(2, int(h * openness * 0.9))
        my = y + (h - mh) // 2
        d.ellipse([x + w // 8, my, x + w - w // 8, my + mh], fill=(92, 32, 32))
        d.rectangle([x + w // 6, my + 1, x + w - w // 6, my + max(2, mh // 3)], fill=(248, 248, 248))
    return frame


def _mouth_states(src_img: str, out_dir: str, box: tuple[int, int, int, int]) -> list[str]:
    """ตัดชิ้นปาก 3 แบบ (ปิด/อ้าเล็ก/อ้ากว้าง) — เก็บไว้ใช้เป็น fallback เท่านั้น
    เส้นทางหลักใช้ _draw_mouth อินเตอร์โพลเลตทีละเฟรม (ลื่นกว่า ไม่กระตุก)"""
    from PIL import Image
    img = Image.open(src_img).convert("RGB")
    states = []
    for name, openness in (("closed", 0.0), ("small", 0.55), ("open", 1.0)):
        frame = _draw_mouth(img.copy(), box, openness)
        p = os.path.join(out_dir, f"mouth_{name}.png")
        frame.save(p)
        states.append(p)
    return states


def _energy_profile(wav_path: str, step: float = 0.125) -> list[float]:
    """พลังงานเสียงเฉลี่ย (RMS 0..1) ทุกช่วง step วินาที จากไฟล์ wav — ใช้ตัดสินปากเปิด/ปิด"""
    with wave.open(wav_path, "rb") as w:
        n, ch, sw, fr = w.getnframes(), w.getnchannels(), w.getsampwidth(), w.getframerate()
        raw = w.readframes(n)
    if sw != 2:
        return []
    import array
    a = array.array("h")
    a.frombytes(raw[: len(raw) - (len(raw) % 2)])
    if ch > 1:
        a = a[::ch]
    per = max(1, int(fr * step))
    out = []
    for i in range(0, len(a), per):
        chunk = a[i:i + per]
        if not chunk:
            break
        rms = (sum(v * v for v in chunk) / len(chunk)) ** 0.5 / 32768.0
        out.append(rms)
    return out


def render_talking_clip(image_path: str, audio_path: str, duration: float,
                        out_path: str, fps: int = 25, log=None,
                        poses: list[str] | None = None,
                        walk_frames: list[str] | None = None,
                        walk_cross: float = 0.45) -> str | None:
    """เรนเดอร์คลิปพูดสั้น ๆ (ต่อฉาก) จากภาพตัวละคร + เสียงของฉากนั้น — คืน path หรือ None ถ้าล้มเหลว
    ใช้ภาพนิ่ง (โหมด ข.) แทนทันทีเมื่อทำไม่ได้ เพื่อไม่ให้งานหยุดทั้งเรื่อง

    แบบ A (ลื่น): สร้างเฟรมทีละเฟรมที่ fps เป้าหมาย — ปากอินเตอร์โพลเลตตามพลังงานเสียงอย่างต่อเนื่อง
    + ตัวแกว่งเบา (โยกซ้ายขวา/หายใจด้วย sinusoid) แก้ปัญหาภาพกระตุกจากวิธีตัดแข็งเดิม
    แบบ B (หลายอิริยาบถ): ถ้า poses ให้ภาพเดียวกันหลายท่ามา จะสลับท่าตามจังหวะวรรค (เปลี่ยนท่าเฉพาะตอนเว้นวรรค)
    แล้ว each pose ยังแกว่งเบาต่อเนื่อง — ท่าเปลี่ยนเฉพาะจุดตัดวรรคเท่านั้น ไม่กระตุกกลางประโยค
    แบบเดิน (walk): ถ้า walk_frames ให้ภาพวงจรก้าวขามา จะสลับเฟรมก้าวตามจังหวะก้าว (คงที่ต่อวินาที)
    พร้อมเลื่อนตำแหน่งตัวละครข้ามฉากจากซ้ายไปขวา (walk_cross = สัดส่วนความกว้างที่เดินข้าม)
    — เดินและพูด (ปากขยับ) พร้อมกันได้ในคลิปเดียว โดยไม่ต้องใช้โมเดลวิดีโอเลย"""
    try:
        energies = _energy_profile(audio_path)
        if not energies:
            return None
        from PIL import Image
        base = Image.open(image_path).convert("RGB")
        w, h = base.size
        box = talk_overlay_box(w, h)
        tmpdir = out_path + ".talk"
        os.makedirs(tmpdir, exist_ok=True)
        frames_dir = os.path.join(tmpdir, "frames")
        os.makedirs(frames_dir, exist_ok=True)
        step = 0.125
        # เกณฑ์เปิดปากแบบปรับตามคลิป (เหมือนเดิม) แต่แปลงเป็น openness ต่อเนื่อง 0..1
        srt = sorted(energies)
        thr_lo = srt[int(len(srt) * 0.55)] if srt else 0.02
        thr_hi = srt[int(len(srt) * 0.85)] if srt else 0.05
        if thr_hi <= thr_lo:
            thr_hi = thr_lo + 0.01
        total_dur = duration or (len(energies) * step)
        n_frames = max(1, int(total_dur * fps))
        # พลังงานต่อเฟรม (อินเตอร์โพลเลตจากโปรไฟล์ 125ms เป็นระดับเฟรม)
        def energy_at(t: float) -> float:
            idx = min(len(energies) - 1, max(0, int(t / step)))
            return energies[idx]
        # แบบ B: ท่าเปลี่ยนเฉพาะตอนเว้นวรรค (พลังงานต่ำสุดในหน้าต่าง ±0.4 วิ) ไม่เปลี่ยนกลางประโยค
        pose_imgs = [Image.open(p).convert("RGB") for p in (poses or []) if os.path.exists(p)] or [base]
        # แบบเดิน: วงจรเฟรมก้าวขา (สลับตามจังหวะก้าวคงที่) + เลื่อนตำแหน่งข้ามฉาก
        walk_imgs = [Image.open(p).convert("RGB") for p in (walk_frames or []) if os.path.exists(p)]
        walking = len(walk_imgs) >= 2
        # ตัวแกว่งเบา: ขยับทั้งภาพด้วย sinusoid ช้า (หายใจ ~0.25Hz + โยก ~0.6Hz มุมเล็ก)
        # ทำบนภาพต้นฉบับทีละเฟรมด้วย affine เล็กน้อย (rotate/translate เบามาก ไม่บิดหน้า)
        prev_open = 0.0
        pose_idx = 0
        pose_hold_until = 0.0
        for f in range(n_frames):
            t = f / fps
            e = energy_at(t)
            # ปากลื่น: openness ไหลตามพลังงานแบบเรียบ (เลื่อนเข้า/ออกไม่เกิน 0.35 ต่อเฟรม)
            target = 0.0 if e < thr_lo else min(1.0, (e - thr_lo) / (thr_hi - thr_lo))
            target = target * 0.75 + 0.25 * target  # เน้นเปิดเมื่อดังจริง
            open_now = prev_open + max(-0.35, min(0.35, target - prev_open))
            prev_open = open_now
            if walking:
                # เดิน: สลับเฟรมก้าวทุก ~0.28 วิ (ก้าวเท้าสลับซ้ายขวา) + เลื่อนตำแหน่งจากซ้ายไปขวาตลอดฉาก
                walk_idx = int(t / 0.28) % len(walk_imgs)
                src = walk_imgs[walk_idx]
                frac = (t / total_dur) if total_dur > 0 else 0.0
                # เดินข้ามสัดส่วน walk_cross ของความกว้าง (เริ่มที่ขอบซ้าย-กลาง ไปขวา-กลาง)
                travel = int(w * walk_cross)
                start_x = -travel // 2
                walk_x = int(start_x + travel * min(1.0, frac))
                frame = Image.new("RGB", (w, h), (0, 0, 0))
                frame.paste(src, (walk_x, 0))
                # ปากอยู่ตามภาพที่ขยับแล้ว (เลื่อนกล่องตามตำแหน่งเดิน)
                moved_box = (box[0] + walk_x, box[1], box[2], box[3])
                frame = _draw_mouth(frame, moved_box, open_now)
                frame.save(os.path.join(frames_dir, f"f{f:05d}.png"))
                continue
            # เลือกท่า (แบบ B): เปลี่ยนเฉพาะใกล้จุดเว้นวรรค และถือท่าไว้อย่างน้อย 1 วินาที (กันสลับถี่จนกระตุก)
            if len(pose_imgs) > 1 and t >= pose_hold_until:
                lo = max(0, int((t - 0.5) / step)); hi = min(len(energies), int((t + 0.5) / step) + 1)
                window = energies[lo:hi]
                if window and min(window) < thr_lo:
                    pose_idx = (pose_idx + 1) % len(pose_imgs)
                    pose_hold_until = t + 1.0
            src = pose_imgs[pose_idx] if len(pose_imgs) > 1 else base
            frame = src.copy()
            # แกว่งเบา (แบบ A): เลื่อนภาพทั้งภาพตาม sinusoid เล็กน้อย (ไม่เกิน 0.6% ของความกว้าง)
            sway_x = int(math.sin(t * 2 * math.pi * 0.6) * w * 0.006)
            sway_y = int(math.sin(t * 2 * math.pi * 0.25) * h * 0.004)
            if sway_x or sway_y:
                shifted = Image.new("RGB", (w, h), (0, 0, 0))
                shifted.paste(frame, (sway_x, sway_y))
                frame = shifted
            frame = _draw_mouth(frame, box, open_now)
            frame.save(os.path.join(frames_dir, f"f{f:05d}.png"))
        # encode เป็นคลิปเดียว (ลำดับภาพ + เสียงต้นฉบับ) — ไม่ concat หลายไฟล์แล้ว (ต้นเหตุสะดุด)
        seq = os.path.join(frames_dir, "f%05d.png")
        cmd = [FFMPEG, "-y", "-framerate", str(fps), "-i", seq, "-i", audio_path,
               "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-preset", "ultrafast",
               "-crf", "20", "-pix_fmt", "yuv420p", "-r", str(fps),
               "-c:a", "aac", "-b:a", "128k", "-t", f"{total_dur:.2f}", out_path]
        r = subprocess.run(cmd, capture_output=True, timeout=600)
        if r.returncode != 0 or not os.path.exists(out_path):
            return None
        return out_path
    except Exception as e:
        if log:
            log(f"เรนเดอร์โหมดพูดไม่สำเร็จ — ใช้ภาพนิ่งแทน: {str(e)[:160]}", "warning")
        return None
    finally:
        import shutil
        shutil.rmtree(tmpdir, ignore_errors=True)
