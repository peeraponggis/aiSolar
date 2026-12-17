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
settings_ui.py - หน้าต่าง "ตั้งค่าลุงพี" แบบลอยค้าง (สไตล์เดียวกับ text_input.py)
เปิดจากเมนูถาดระบบ เปลี่ยนค่าแล้วกดบันทึกจึงเขียนลง settings.json ผ่าน settings.save()
ค่าที่เคยต้องแก้ไฟล์ JSON เอง (เสียงพูด/ความเร็ว) และค่าที่มองไม่เห็น (ข้อมูลที่จำไว้)
รวมมาอยู่หน้าต่างนี้ รวมถึงไมค์ (เลือกหูฟังบลูทูธได้), โหมด OC และสวิตช์สรุปโค้ด/ลิงก์ตอนพูด
"""
import logging
import tkinter as tk
from tkinter import ttk

from ollama_client import hub_models
from tts_engine import TTS_RATES, TTS_VOICES
from voice_input import list_input_devices

log = logging.getLogger(__name__)

DEFAULT_MIC_LABEL = "ค่าเริ่มต้นของ Windows"
LOCAL_MODEL_LABEL = "ในเครื่อง (Ollama)"


class SettingsPopup:
    def __init__(self, root, st, on_save, on_test_speak=None, on_apply=None):
        # st: dict ตั้งค่ากลางของ agent.py (แก้ค่าในนี้แล้ว on_save(st) บันทึกลงไฟล์)
        # on_test_speak(voice, rate): ทดลองพูดด้วยเสียง/ความเร็วที่เลือกในหน้าต่าง
        # on_apply(st): ให้ agent.py นำค่าไปใช้ทันทีหลังบันทึก (ไมค์, โมเดล)
        self.root = root
        self.st = st
        self.on_save = on_save
        self.on_test_speak = on_test_speak
        self.on_apply = on_apply

        self.win = tk.Toplevel(root)
        self.win.title("ตั้งค่าลุงพี")
        self.win.attributes("-topmost", True)
        self.win.resizable(False, False)
        self.win.minsize(500, 680)
        self.win.protocol("WM_DELETE_WINDOW", self.hide)
        self.win.withdraw()  # เปิดตอนกดเมนู "ตั้งค่า..." ในถาดระบบเท่านั้น

        body = ttk.Frame(self.win, padding=14)
        body.pack(fill="both", expand=True)
        body.columnconfigure(1, weight=1)

        self.voice_var = tk.StringVar()
        self.rate_var = tk.StringVar()
        self.mic_var = tk.StringVar()
        self.model_var = tk.StringVar()
        self.oc_var = tk.BooleanVar()
        self.summarize_var = tk.BooleanVar()
        self.status_var = tk.StringVar(value="")

        row = 0

        def section(title):
            nonlocal row
            ttk.Label(body, text=title, font=("Segoe UI", 11, "bold")).grid(row=row, column=0, columnspan=3, sticky="w", pady=(10, 2))
            row += 1

        def field(label, widget):
            nonlocal row
            ttk.Label(body, text=label).grid(row=row, column=0, sticky="w", pady=2)
            widget.grid(row=row, column=1, columnspan=2, sticky="ew", pady=2)
            row += 1
            return widget

        section("เสียงพูด")
        self.voice_combo = field("เสียง", ttk.Combobox(body, textvariable=self.voice_var, values=list(TTS_VOICES), state="readonly", width=42))
        self.rate_combo = field("ความเร็ว", ttk.Combobox(body, textvariable=self.rate_var, values=list(TTS_RATES), state="readonly", width=20))
        ttk.Button(body, text="ทดลองพูด", command=self._test).grid(row=row, column=1, sticky="w", pady=2)
        row += 1

        section("ไมค์")
        self.mic_combo = field("ไมค์", ttk.Combobox(body, textvariable=self.mic_var, state="readonly", width=42))
        ttk.Button(body, text="รีเฟรชรายชื่อไมค์", command=self._refresh_mics).grid(row=row, column=1, sticky="w", pady=2)
        row += 1

        section("โมเดลและโหมดทำงาน")
        self.model_combo = field("โมเดล", ttk.Combobox(body, textvariable=self.model_var, state="readonly", width=42))
        field("", ttk.Checkbutton(body, text="โหมด OC เต็มรูปแบบ (วางแผน → กดอนุมัติ → ลงมือแก้โค้ด)", variable=self.oc_var))
        field("", ttk.Checkbutton(body, text="สรุปโค้ด/ลิงก์ยาวแทนการอ่านออกเสียง", variable=self.summarize_var))

        section("ข้อมูลที่จำไว้ (สั่ง “จำไว้ว่า…” ด้วยเสียง)")
        self.notes_box = tk.Text(body, width=58, height=3, wrap="word", font=("Segoe UI", 10))
        self.notes_box.grid(row=row, column=0, columnspan=3, sticky="ew", pady=2)
        row += 1
        ttk.Button(body, text="ล้างข้อมูลที่จำ", command=self._clear_notes).grid(row=row, column=1, sticky="w", pady=2)
        row += 1

        ttk.Label(body, textvariable=self.status_var, foreground="#116611").grid(row=row, column=0, columnspan=3, sticky="w", pady=(8, 0))
        row += 1
        btns = ttk.Frame(body)
        btns.grid(row=row, column=0, columnspan=3, sticky="e", pady=(4, 0))
        ttk.Button(btns, text="บันทึก", command=self._save).pack(side="left", padx=(0, 8))
        ttk.Button(btns, text="ปิด", command=self.hide).pack(side="left")

        self._model_options = []  # [(mid, label)] โหลดใหม่ทุกครั้งที่เปิดหน้าต่าง (โมเดลออนไลน์เปลี่ยนได้)
        self._mic_options = []    # [(device_name, label)] "" = ค่าเริ่มต้นของ Windows
        self._position()

    # ---------- ค่าในหน้าต่าง <-> st ----------
    def _refresh_mics(self):
        names = list_input_devices()
        self._mic_options = [("", DEFAULT_MIC_LABEL)] + [(n, n) for n in names]
        current = self.st.get("mic_device") or ""
        labels = [lbl for _, lbl in self._mic_options]
        if current and current not in [v for v, _ in self._mic_options]:
            self._mic_options.append((current, current + " (ไม่พบในเครื่องตอนนี้)"))
            labels.append(self._mic_options[-1][1])
        self.mic_combo["values"] = labels
        self.mic_var.set(next((lbl for v, lbl in self._mic_options if v == current), DEFAULT_MIC_LABEL))

    def refresh(self):
        self.voice_var.set(self.st.get("voice") if self.st.get("voice") in TTS_VOICES else next(iter(TTS_VOICES), ""))
        self.rate_var.set(self.st.get("rate") if self.st.get("rate") in TTS_RATES else "ปกติ")
        self._refresh_mics()
        try:
            self._model_options = [("", LOCAL_MODEL_LABEL)] + hub_models()
        except Exception:
            log.warning("โหลดรายชื่อโมเดลออนไลน์สำหรับหน้าตั้งค่าไม่สำเร็จ", exc_info=True)
            self._model_options = [("", LOCAL_MODEL_LABEL)]
        self.model_combo["values"] = [lbl for _, lbl in self._model_options]
        current_mid = self.st.get("online_model") or ""
        self.model_var.set(next((lbl for mid, lbl in self._model_options if mid == current_mid), LOCAL_MODEL_LABEL))
        self.oc_var.set(bool(self.st.get("oc_mode")))
        self.summarize_var.set(bool(self.st.get("tts_summarize", True)))
        self.notes_box.configure(state="normal")
        self.notes_box.delete("1.0", "end")
        self.notes_box.insert("1.0", self.st.get("notes") or "(ไม่มีข้อมูลที่จำไว้)")
        self.notes_box.configure(state="disabled")
        self.status_var.set("")

    def _save(self):
        self.st["voice"] = self.voice_var.get()
        self.st["rate"] = self.rate_var.get()
        self.st["mic_device"] = next((v for v, lbl in self._mic_options if lbl == self.mic_var.get()), "")
        self.st["online_model"] = next((mid for mid, lbl in self._model_options if lbl == self.model_var.get()), "")
        self.st["oc_mode"] = bool(self.oc_var.get())
        self.st["tts_summarize"] = bool(self.summarize_var.get())
        self.on_save(self.st)
        if self.on_apply:
            self.on_apply(self.st)
        self.status_var.set("บันทึกตั้งค่าแล้วครับ — มีผลทันที ไม่ต้องปิดโปรแกรม")
        log.info("บันทึกตั้งค่าผ่านหน้าตั้งค่า: voice=%s rate=%s mic=%s online_model=%s oc=%s summarize=%s",
                 self.st["voice"], self.st["rate"], self.st["mic_device"] or "(Windows default)",
                 self.st["online_model"] or "(local)", self.st["oc_mode"], self.st["tts_summarize"])

    def _clear_notes(self):
        self.st["notes"] = ""
        self.on_save(self.st)
        if self.on_apply:
            self.on_apply(self.st)
        self.notes_box.configure(state="normal")
        self.notes_box.delete("1.0", "end")
        self.notes_box.insert("1.0", "(ไม่มีข้อมูลที่จำไว้)")
        self.notes_box.configure(state="disabled")
        self.status_var.set("ล้างข้อมูลที่จำแล้วครับ")

    def _test(self):
        if self.on_test_speak:
            self.on_test_speak(self.voice_var.get(), self.rate_var.get(), "สวัสดีครับ ผมคือลุงพี เสียงนี้ใช้ได้ดีไหมครับ")

    # ---------- แสดง/ซ่อน (แพทเทิร์นเดียวกับ TextInputPopup) ----------
    def _position(self):
        self.win.update_idletasks()
        sw, sh = self.root.winfo_screenwidth(), self.root.winfo_screenheight()
        self.win.geometry(f"500x680+{max(0, sw - 524)}+{max(0, sh - 704)}")

    def show(self, hint=None):
        self.refresh()
        self._position()
        self.win.deiconify()
        self.win.lift()

    def hide(self):
        self.win.withdraw()
