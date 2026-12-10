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
tool_registry.py - รายชื่อเครื่องมือ (tools) ที่ส่งให้โมเดลผ่าน Ollama /api/chat's "tools"
parameter + ตาราง dispatch เรียกฟังก์ชันจริงเมื่อโมเดลเลือกเรียกเครื่องมือนั้น

ตั้งใจให้จำนวนเครื่องมือน้อยและ schema ชัดเจน (ทีละคำสั่งต่อรอบ) ตามงานวิจัยที่สำรวจไว้ก่อน
เริ่ม Phase 2: โมเดลขนาดเล็ก (4B) แม่นยำน้อยลงถ้าต้องเลือกจากเครื่องมือเยอะ/คลุมเครือพร้อมกัน
"""
from tools import apps, files, shell, ui_automation
from tools import image as image_tool
from tools import translate as translate_tool

TOOLS = [
    {"type": "function", "function": {
        "name": "generate_image",
        "description": (
            "วาดรูป/สร้างภาพใหม่จากคำอธิบาย แล้วเปิดภาพให้ผู้ใช้ดู "
            "ใช้เมื่อผู้ใช้พูดว่า: วาดรูป, วาดภาพ, สร้างภาพ, สร้างรูป, ขอรูป, draw, generate image "
            "ใช้เวลาประมาณ 1-2 นาที"
        ),
        "parameters": {"type": "object", "properties": {
            "prompt": {"type": "string", "description": "คำอธิบายภาพตามที่ผู้ใช้พูด (ภาษาไทยได้) ไม่ต้องใส่คำว่าวาดรูป"},
            "shape": {"type": "string", "enum": ["auto", "square", "portrait", "landscape"],
                      "description": "ใช้ auto เสมอ ยกเว้นผู้ใช้พูดว่าแนวตั้ง (portrait) หรือแนวนอน (landscape)"},
        }, "required": ["prompt"]},
    }},
    {"type": "function", "function": {
        "name": "launch_app",
        "description": (
            "เปิดโปรแกรมใดก็ได้ที่ติดตั้งในเครื่อง "
            "ใช้เมื่อผู้ใช้พูดว่า: เปิด, เรียก, open, launch ตามด้วยชื่อโปรแกรม "
            "ตัวอย่างชื่อ: line, ไลน์, freecad, ฟรีแคด, notepad, โน้ตแพด, "
            "chrome, edge, calculator, เครื่องคิดเลข, code, vscode, excel, word "
            "ส่งชื่อตามที่ผู้ใช้พูดมาโดยตรง ห้ามเปลี่ยนเป็นชื่ออื่น"
        ),
        "parameters": {"type": "object", "properties": {
            "name": {"type": "string", "description": "ชื่อโปรแกรมตามที่ผู้ใช้พูดมาตรงๆ ห้ามเปลี่ยนเป็นโปรแกรมอื่น"},
        }, "required": ["name"]},
    }},
    {"type": "function", "function": {
        "name": "list_apps",
        "description": (
            "ดูรายชื่อโปรแกรมที่ติดตั้งจริงในเครื่องนี้ (จาก Start Menu, Desktop, ทะเบียน Windows และแอป UWP) "
            "ใช้เมื่อผู้ใช้ถามว่าเครื่องนี้มีโปรแกรมอะไรบ้าง หรือเมื่อไม่แน่ใจชื่อโปรแกรมที่จะเปิด — เรียกดูก่อน launch_app เสมอ "
            "ระบุคำค้นได้เพื่อกรองเฉพาะที่ตรงกัน"
        ),
        "parameters": {"type": "object", "properties": {
            "query": {"type": "string", "description": "คำค้นชื่อโปรแกรม (ไม่ระบุ = ดูทั้งหมด)"},
        }},
    }},
    {"type": "function", "function": {
        "name": "copy_file",
        "description": "คัดลอกไฟล์หรือโฟลเดอร์ทั้งต้นไม้ไปปลายทางที่ระบุ (ไฟล์ต้นฉบับยังอยู่เหมือนเดิม)",
        "parameters": {"type": "object", "properties": {
            "src": {"type": "string", "description": "path ต้นทาง"},
            "dst": {"type": "string", "description": "path ปลายทาง"},
        }, "required": ["src", "dst"]},
    }},
    {"type": "function", "function": {
        "name": "move_file",
        "description": "ย้ายไฟล์หรือโฟลเดอร์ไปปลายทางใหม่ (ที่เดิมจะไม่มีไฟล์นี้แล้ว) ต้องขออนุญาตผู้ใช้ก่อนเสมอ",
        "parameters": {"type": "object", "properties": {
            "src": {"type": "string", "description": "path ต้นทาง"},
            "dst": {"type": "string", "description": "path ปลายทาง"},
        }, "required": ["src", "dst"]},
    }},
    {"type": "function", "function": {
        "name": "run_shell",
        "description": (
            "รันคำสั่ง PowerShell หนึ่งคำสั่ง แล้วคืนผลลัพธ์ (stdout/stderr) "
            "ใช้เมื่อผู้ใช้ขอให้: รันสคริปต์, ดู IP, ping, ดูขนาดดิสก์, ตรวจ process, "
            "หรือทำสิ่งที่ไม่มีเครื่องมือเฉพาะรองรับ "
            "ห้ามใช้คำสั่งที่มี remove-item, del, rm, erase เพราะจะถูกบล็อกอัตโนมัติ "
            "ต้องขออนุญาตผู้ใช้ก่อนรันเสมอ"
        ),
        "parameters": {"type": "object", "properties": {
            "command": {"type": "string", "description": "คำสั่ง PowerShell ที่จะรัน"},
        }, "required": ["command"]},
    }},
    {"type": "function", "function": {
        "name": "list_dir",
        "description": "แสดงรายชื่อไฟล์/โฟลเดอร์ย่อยในโฟลเดอร์ที่ระบุ",
        "parameters": {"type": "object", "properties": {
            "path": {"type": "string", "description": "path ของโฟลเดอร์ที่จะดู"},
        }, "required": ["path"]},
    }},
    {"type": "function", "function": {
        "name": "find_file",
        "description": (
            "ค้นหาไฟล์หรือโฟลเดอร์ด้วยชื่อ (หรือบางส่วนของชื่อ) แบบค้นลึกทุกโฟลเดอร์ย่อยในครั้งเดียว "
            "ใช้เมื่อผู้ใช้พูดว่า: หาไฟล์, ค้นหาไฟล์, ไฟล์อยู่ที่ไหน, หาโฟลเดอร์, ไฟล์ชื่อ..., find, search for "
            "เรียกเครื่องมือนี้ทันทีโดยไม่ถามกลับ แม้ไม่รู้ว่าไฟล์อยู่โฟลเดอร์ไหน"
        ),
        "parameters": {"type": "object", "properties": {
            "name": {"type": "string", "description": "ชื่อไฟล์/โฟลเดอร์ที่จะค้นหา (หรือบางส่วนของชื่อ)"},
            "root": {"type": "string", "description": "โฟลเดอร์ที่จะเริ่มค้น (ไม่ระบุก็ได้ จะค้นจากโฟลเดอร์ผู้ใช้โดยอัตโนมัติ)"},
        }, "required": ["name"]},
    }},
    {"type": "function", "function": {
        "name": "read_file",
        "description": "อ่านเนื้อหาไฟล์ข้อความ (ตัดถ้ายาวเกิน 8000 ตัวอักษร)",
        "parameters": {"type": "object", "properties": {
            "path": {"type": "string", "description": "path ของไฟล์ที่จะอ่าน"},
        }, "required": ["path"]},
    }},
    {"type": "function", "function": {
        "name": "write_file",
        "description": "สร้างไฟล์ข้อความใหม่หรือเขียนทับไฟล์เดิมด้วยเนื้อหาที่ระบุ "
                       "ถ้าไฟล์มีอยู่แล้วจะขออนุญาตผู้ใช้ก่อนเขียนทับเสมอ",
        "parameters": {"type": "object", "properties": {
            "path": {"type": "string", "description": "path ของไฟล์ที่จะเขียน"},
            "content": {"type": "string", "description": "เนื้อหาที่จะเขียนลงไฟล์"},
        }, "required": ["path", "content"]},
    }},
    {"type": "function", "function": {
        "name": "delete_file",
        "description": "ลบไฟล์ — เครื่องมือนี้ถูกปิดใช้งานถาวร ห้ามเรียกในทุกกรณี แจ้งผู้ใช้ให้ลบเองแทน",
        "parameters": {"type": "object", "properties": {
            "path": {"type": "string", "description": "path ของไฟล์ที่จะลบ"},
        }, "required": ["path"]},
    }},
    {"type": "function", "function": {
        "name": "list_ui_controls",
        "description": "ดูรายชื่อปุ่ม/ช่องกรอก/ตัวควบคุมทั้งหมดในหน้าต่างโปรแกรมที่กำลังโฟกัสอยู่ตอนนี้ "
                       "เรียกก่อนเสมอเมื่อจะคลิกปุ่มหรือพิมพ์ลงช่องเฉพาะเจาะจงในโปรแกรมอื่น เพื่อดูชื่อจริงก่อนเลือก",
        "parameters": {"type": "object", "properties": {}},
    }},
    {"type": "function", "function": {
        "name": "click_control",
        "description": "คลิกปุ่มหรือตัวควบคุมที่ชื่อตรงกับที่ระบุ ในหน้าต่างโปรแกรมที่กำลังโฟกัสอยู่ "
                       "(ดูชื่อที่มีจริงจาก list_ui_controls ก่อนเรียกเครื่องมือนี้เสมอ)",
        "parameters": {"type": "object", "properties": {
            "name": {"type": "string", "description": "ชื่อปุ่ม/ตัวควบคุมที่จะคลิก (หรือบางส่วนของชื่อ)"},
        }, "required": ["name"]},
    }},
    {"type": "function", "function": {
        "name": "type_text",
        "description": "พิมพ์ข้อความลงช่องกรอกที่ระบุชื่อ ในหน้าต่างโปรแกรมที่กำลังโฟกัสอยู่ ถ้าไม่ระบุชื่อช่อง "
                       "จะพิมพ์ลงตำแหน่งที่กำลังโฟกัสอยู่ตอนนั้นแทน (ดูชื่อช่องที่มีจริงจาก list_ui_controls ก่อน)",
        "parameters": {"type": "object", "properties": {
            "text": {"type": "string", "description": "ข้อความที่จะพิมพ์"},
            "control_name": {"type": "string", "description": "ชื่อช่องกรอกที่จะพิมพ์ลงไป (ไม่ระบุก็ได้)"},
        }, "required": ["text"]},
    }},
    {"type": "function", "function": {
        "name": "translate_file",
        "description": "แปลไฟล์ข้อความเป็นภาษาไทยหรืออังกฤษ แล้วบันทึกเป็นไฟล์ใหม่ (ไม่ทับไฟล์ต้นฉบับ "
                       "เว้นแต่ระบุ output_path เป็นไฟล์เดิมเอง) ใช้แปลทีละไฟล์ - ถ้าต้องการแปลทั้งโฟลเดอร์ "
                       "ให้เรียก list_dir ดูรายชื่อไฟล์ก่อนแล้วค่อยเรียก translate_file ทีละไฟล์",
        "parameters": {"type": "object", "properties": {
            "path": {"type": "string", "description": "path ของไฟล์ต้นฉบับที่จะแปล"},
            "to": {"type": "string", "enum": ["th", "en"], "description": "แปลเป็นภาษาไทย (th) หรืออังกฤษ (en)"},
            "output_path": {"type": "string", "description": "path ของไฟล์ผลลัพธ์ (ไม่ระบุก็ได้ จะตั้งชื่อให้อัตโนมัติ)"},
        }, "required": ["path", "to"]},
    }},
]


def _launch_app(args, ctx):
    return apps.launch_app(args.get("name", ""))


def _generate_image(args, ctx):
    return image_tool.generate_image(args.get("prompt", ""), args.get("shape") or "auto")


def _run_shell(args, ctx):
    return shell.run_shell(args.get("command", ""))


def _list_dir(args, ctx):
    return files.list_dir(args.get("path", "."))


def _find_file(args, ctx):
    return files.find_file(args.get("name", ""), args.get("root"))


def _read_file(args, ctx):
    return files.read_file(args.get("path", ""))


def _write_file(args, ctx):
    return files.write_file(args.get("path", ""), args.get("content", ""))


def _list_apps(args, ctx):
    from tools import app_catalog
    return app_catalog.list_apps(args.get("query") or None)


def _copy_file(args, ctx):
    return files.copy_file(args.get("src", ""), args.get("dst", ""))


def _move_file(args, ctx):
    return files.move_file(args.get("src", ""), args.get("dst", ""))


def _delete_file(args, ctx):
    return files.delete_file(args.get("path", ""))


def _translate_file(args, ctx):
    return translate_tool.translate_file(args.get("path", ""), args.get("to", "th"),
                                         args.get("output_path"), model=ctx.get("model"))


def _list_ui_controls(args, ctx):
    return ui_automation.list_ui_controls()


def _click_control(args, ctx):
    return ui_automation.click_control(args.get("name", ""))


def _type_text(args, ctx):
    return ui_automation.type_text(args.get("text", ""), args.get("control_name"))


DISPATCH = {
    "generate_image": _generate_image,
    "launch_app": _launch_app,
    "run_shell": _run_shell,
    "list_dir": _list_dir,
    "find_file": _find_file,
    "read_file": _read_file,
    "write_file": _write_file,
    "list_apps": _list_apps,
    "copy_file": _copy_file,
    "move_file": _move_file,
    "delete_file": _delete_file,
    "translate_file": _translate_file,
    "list_ui_controls": _list_ui_controls,
    "click_control": _click_control,
    "type_text": _type_text,
}
