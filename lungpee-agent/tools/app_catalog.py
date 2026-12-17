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
tools/app_catalog.py - รู้จักโปรแกรมที่ติดตั้งในเครื่องนี้จริงจากหลายแหล่ง:
Start Menu (.lnk) + Desktop (.lnk) + โปรแกรมถอนการติดตั้งใน registry + App Paths + exe บน PATH + แอป UWP
แคชลง %APPDATA%\\lungpee-agent\\app_catalog.json (สร้างใหม่เมื่ออายุเกิน 24 ชม. หรือยังไม่มีไฟล์)
ใช้ให้ launch_app หาโปรแกรมได้กว้างกว่าเดิม และมีเครื่องมือ list_apps ให้โมเดล "เห็น" ว่าเครื่องนี้มีอะไรบ้าง
ลำดับแหล่งที่มาก่อนชนะเมื่อชื่อซ้ำ (Start Menu เปิดได้ชัวร์สุดด้วย os.startfile)
"""
import glob
import json
import logging
import os
import subprocess
import time

try:
    import winreg
except ImportError:   # pragma: no cover - Windows only
    winreg = None

log = logging.getLogger(__name__)
_CACHE_DIR = os.path.join(os.environ.get("APPDATA", os.path.expanduser("~")), "lungpee-agent")
_CACHE_FILE = os.path.join(_CACHE_DIR, "app_catalog.json")
_MAX_AGE = 24 * 3600
_cache = None
_SKIP_WORDS = ("uninstall", "ถอนการติดตั้ง", "documentation", "manual", "readme", "help", "website", "license")


def _lnk_target(lnk):
    """แกะปลายทางของทางลัด .lnk ด้วย WScript.Shell ถ้ามี pywin32 — ไม่มีก็คืน None (เปิดผ่าน .lnk ตรง ๆ ได้อยู่ดี)"""
    try:
        import win32com.client
        sh = win32com.client.Dispatch("WScript.Shell")
        return sh.CreateShortcut(lnk).Targetpath or None
    except Exception:
        return None


def _shortcut_apps():
    dirs = [
        os.path.join(os.environ.get("APPDATA", ""), r"Microsoft\Windows\Start Menu\Programs"),
        os.path.join(os.environ.get("ProgramData", ""), r"Microsoft\Windows\Start Menu\Programs"),
        os.path.join(os.path.expanduser("~"), "Desktop"),
        os.path.join(os.environ.get("PUBLIC", r"C:\Users\Public"), "Desktop"),
    ]
    out = []
    for d in dirs:
        for lnk in glob.glob(os.path.join(d, "**", "*.lnk"), recursive=True):
            name = os.path.splitext(os.path.basename(lnk))[0]
            if any(w in name.lower() for w in _SKIP_WORDS):
                continue
            out.append({"name": name, "path": lnk, "target": _lnk_target(lnk), "source": "start-menu"})
    return out


def _registry_apps():
    if winreg is None:
        return []
    out = []
    keys = [
        (winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall"),
        (winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall"),
        (winreg.HKEY_CURRENT_USER, r"Software\Microsoft\Windows\CurrentVersion\Uninstall"),
    ]
    for hive, sub in keys:
        try:
            k = winreg.OpenKey(hive, sub)
        except OSError:
            continue
        with k:
            i = 0
            while True:
                try:
                    subname = winreg.EnumKey(k, i)
                except OSError:
                    break
                i += 1
                try:
                    with winreg.OpenKey(k, subname) as sk:
                        disp, _ = winreg.QueryValueEx(sk, "DisplayName")
                except Exception:
                    continue
                if not disp or any(w in str(disp).lower() for w in _SKIP_WORDS):
                    continue
                target = None
                for val in ("DisplayIcon", "InstallLocation"):
                    try:
                        v, _ = winreg.QueryValueEx(sk, val)
                        v = os.path.expandvars(str(v)).split(",")[0].strip().strip('"')
                        if v.lower().endswith(".exe") and os.path.isfile(v):
                            target = v
                            break
                    except Exception:
                        pass
                out.append({"name": str(disp), "path": target or "", "target": target, "source": "registry"})
    return out


def _app_paths():
    if winreg is None:
        return []
    out = []
    try:
        k = winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths")
    except OSError:
        return out
    with k:
        i = 0
        while True:
            try:
                exe = winreg.EnumKey(k, i)
            except OSError:
                break
            i += 1
            try:
                with winreg.OpenKey(k, exe) as sk:
                    path, _ = winreg.QueryValueEx(sk, "")
                out.append({"name": exe, "path": str(path), "target": str(path), "source": "app-paths"})
            except Exception:
                continue
    return out


def _path_exes():
    out = []
    for d in os.environ.get("PATH", "").split(os.pathsep):
        if not d or not os.path.isdir(d):
            continue
        try:
            names = os.listdir(d)
        except OSError:
            continue
        for n in names:
            if n.lower().endswith(".exe"):
                full = os.path.join(d, n)
                out.append({"name": os.path.splitext(n)[0], "path": full, "target": full, "source": "path"})
    return out


def _uwp_apps():
    try:
        r = subprocess.run(["powershell", "-NoProfile", "-Command",
                            "Get-AppxPackage | Select-Object -ExpandProperty Name"],
                           capture_output=True, text=True, timeout=60, encoding="utf-8", errors="replace")
        return [{"name": n.strip(), "path": "", "target": None, "source": "uwp"}
                for n in (r.stdout or "").splitlines() if n.strip()]
    except Exception:
        return []


def build(force=False):
    """คืนแค็ตตาล็อกโปรแกรมทั้งหมด (ใช้แคชในหน่วยความจำ/ไฟล์ก่อน สร้างใหม่เมื่อจำเป็น)"""
    global _cache
    if _cache is not None and not force:
        return _cache
    if not force:
        try:
            if os.path.isfile(_CACHE_FILE) and time.time() - os.path.getmtime(_CACHE_FILE) < _MAX_AGE:
                with open(_CACHE_FILE, encoding="utf-8") as f:
                    _cache = json.load(f)
                return _cache
        except Exception:
            pass
    items, seen = [], set()
    for src in (_shortcut_apps, _registry_apps, _app_paths, _path_exes, _uwp_apps):
        try:
            rows = src()
        except Exception:
            log.warning("สร้างแค็ตตาล็อกส่วน %s ไม่สำเร็จ", src.__name__, exc_info=True)
            rows = []
        for r in rows:
            key = (r.get("name") or "").lower()
            if not key or key in seen:
                continue
            seen.add(key)
            items.append(r)
    _cache = items
    try:
        os.makedirs(_CACHE_DIR, exist_ok=True)
        with open(_CACHE_FILE, "w", encoding="utf-8") as f:
            json.dump(items, f, ensure_ascii=False)
    except Exception:
        pass
    log.info("แค็ตตาล็อกโปรแกรม: %d รายการ", len(items))
    return items


def find_apps(query, limit=5):
    """ค้นโปรแกรมจากชื่อแบบให้คะแนน: ตรงเป๊ะ > ขึ้นต้นด้วยคำค้น/คำค้นขึ้นต้นด้วยชื่อ > มีคำค้นในชื่อ"""
    q = (query or "").strip().lower()
    if not q:
        return []
    scored = []
    for a in build():
        name = (a.get("name") or "").lower()
        if name == q:
            s = 5
        elif name.startswith(q) or q.startswith(name):
            s = 4
        elif q in name:
            s = 3
        elif name in q:
            s = 2
        else:
            continue
        scored.append((s, a))
    scored.sort(key=lambda x: -x[0])
    return [a for _, a in scored[:limit]]


def list_apps(query=None, limit=100):
    """เครื่องมือให้โมเดล: ไม่ระบุคำค้น = รายการทั้งหมด (ตัดที่ limit) · ระบุ = ค้นตามชื่อ"""
    all_items = build()
    rows = find_apps(query, limit=limit) if query else all_items[:limit]
    return {"ok": True, "count": len(rows), "total": len(all_items),
            "apps": [{"name": a.get("name"), "source": a.get("source")} for a in rows]}
