"""
รายงานการใช้งานโมเดลต่อ session จริงจาก opencode.db (SQLite, read-only)
ใช้โดยทีมลุงพีตอนสรุปงาน — ดึง tokens/cost จริง + คำนวณมูลค่าประมาณการจากตารางราคาอ้างอิง

Usage: python agent-usage-report.py <sessionID1> [sessionID2 ...]
ไม่ใส่ sessionID = ใช้ $OPENCODE_SESSION_ID (session ปัจจุบัน)
"""
import sqlite3
import json
import os
import sys

sys.stdout.reconfigure(encoding="utf-8")


def find_db_path():
    profile = os.environ.get("USERPROFILE") or os.environ.get("HOME")
    candidates = [
        os.path.join(profile or "", ".local", "share", "opencode", "opencode.db"),
    ]
    for c in candidates:
        if os.path.exists(c):
            return c
    raise FileNotFoundError("ไม่พบ opencode.db — ตรวจ USERPROFILE: " + str(profile))


def find_pricing_path():
    for drive in ("F:", "C:"):
        p = os.path.join(drive + "\\", "LocalAI", "skills", "lungpee", "model-pricing-reference.json")
        if os.path.exists(p):
            return p
    raise FileNotFoundError("ไม่พบ model-pricing-reference.json บน F: หรือ C:")


def load_pricing():
    with open(find_pricing_path(), "r", encoding="utf-8") as f:
        return json.load(f)


def match_pricing(model_json_str, pricing):
    try:
        model_obj = json.loads(model_json_str) if model_json_str else {}
        model_id = model_obj.get("id", "") if isinstance(model_obj, dict) else str(model_obj)
        provider_id = model_obj.get("providerID", "") if isinstance(model_obj, dict) else ""
    except (json.JSONDecodeError, TypeError):
        model_id = str(model_json_str)
        provider_id = ""

    models = pricing["models"]
    key = f"{provider_id}/{model_id}" if provider_id else model_id
    if key in models:
        return models[key], key
    for k, v in models.items():
        if model_id and model_id in k:
            return v, k
    if provider_id == "claude-agent":
        return models.get("claude-agent/claude-sonnet-5", models["_default_unknown"]), "claude-agent/claude-sonnet-5"
    return models["_default_unknown"], "_default_unknown"


def main():
    session_ids = sys.argv[1:] or [os.environ.get("OPENCODE_SESSION_ID", "")]
    session_ids = [s for s in session_ids if s]
    if not session_ids:
        print("ไม่มี sessionID ให้ตรวจ — ใส่เป็น argument หรือรันใน OpenCode shell")
        return

    pricing = load_pricing()
    fx = pricing["exchange_rate_usd_to_thb"]
    bench = pricing.get("value_benchmark") or {}
    bench_in = bench.get("input_usd_per_1m")
    bench_out = bench.get("output_usd_per_1m")
    bench_model = bench.get("model", "meta/muse-ember-1.1")

    con = sqlite3.connect(f"file:{find_db_path()}?mode=ro", uri=True)
    cur = con.cursor()

    rows = []
    for sid in session_ids:
        cur.execute(
            """SELECT id, title, agent, model, cost, tokens_input, tokens_output,
                      tokens_reasoning, time_created, time_updated
               FROM session_v2 WHERE id = ?""",
            (sid,),
        )
        r = cur.fetchone()
        if not r:
            print(f"⚠️ ไม่พบ session {sid} ใน DB")
            continue
        (sid_, title, agent, model_raw, cost_db, tin, tout, treason, tc, tu) = r
        price, matched_key = match_pricing(model_raw, pricing)
        est_usd = None
        if bench_in is not None and bench_out is not None:
            # มูลค่าประมาณการ = คิดทุกโมเดลที่ราคา Muse Ember 1.1 (reasoning นับเป็น output)
            est_usd = (tin / 1_000_000 * bench_in) + (
                (tout + (treason or 0)) / 1_000_000 * bench_out
            )
        est_thb = round(est_usd * fx, 4) if est_usd is not None else None
        rows.append(
            {
                "session_id": sid_,
                "agent": agent,
                "model_matched": matched_key,
                "tokens_input": tin,
                "tokens_output": tout,
                "tokens_reasoning": treason,
                "cost_real_usd": cost_db,
                "benchmark_model": bench_model,
                "est_cost_usd": round(est_usd, 6) if est_usd is not None else None,
                "est_cost_thb": est_thb,
                "confidence": "มูลค่าประมาณการคิดเทียบราคา Muse Ember 1.1 (🌐)",
            }
        )

    print(json.dumps(rows, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
