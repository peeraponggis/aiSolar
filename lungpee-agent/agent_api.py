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
agent_api.py - HTTP ให้โปรแกรมอื่นในชุดเดียวกันสั่งงานลุงพี (127.0.0.1:11438)
  POST /ask {"text": "..."} -> {"ok": true, "answer": "...", "model": "..."}
  GET  /health            -> {"ok": true, "service": "lungpee-agent", "model": "..."}

คำสั่งวิ่งเข้า handle_command ตัวเดียวกับปุ่มพูด/พิมพ์ (มี TTS + avatar + ด่าน safety เหมือนเดิมทุกอย่าง)
รันทีละคำสั่ง (lock) เพราะ history ใช้ร่วมกันในโปรแกรมเดียวกัน
Multi Tools ใช้ /health เช็คสถานะในหน้าแรก (launchers: agent) และโปรแกรมอื่นเรียก /ask ได้เลย
"""
import json
import logging
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

log = logging.getLogger(__name__)
PORT = 11438
_lock = threading.Lock()


def start(handle_command, get_model):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, fmt, *args):  # เก็บลง log ของแอปแทน stderr
            log.info("api: " + (fmt % args))

        def _json(self, code, obj):
            data = json.dumps(obj, ensure_ascii=False).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self):
            if self.path in ("/", "/health"):
                self._json(200, {"ok": True, "service": "lungpee-agent", "model": get_model()})
            else:
                self._json(404, {"ok": False, "error": "not found"})

        def do_POST(self):
            if self.path != "/ask":
                self._json(404, {"ok": False, "error": "not found"})
                return
            try:
                n = int(self.headers.get("Content-Length") or 0)
                body = json.loads(self.rfile.read(n).decode("utf-8") or "{}")
            except Exception:
                self._json(400, {"ok": False, "error": "JSON ไม่ถูกต้อง"})
                return
            text = str(body.get("text") or "").strip()
            if not text:
                self._json(400, {"ok": False, "error": "ไม่มี text"})
                return
            with _lock:
                try:
                    answer = handle_command(text)
                except Exception:
                    log.exception("api /ask พลาด")
                    answer = None
            self._json(200, {"ok": answer is not None, "answer": answer or "", "model": get_model()})

    srv = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    log.info("HTTP API สำหรับสั่งงานลุงพีเริ่มที่ http://127.0.0.1:%d", PORT)
    return srv
