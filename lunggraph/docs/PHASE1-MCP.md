# LungGraph MCP server (Phase 1) — วิธีต่อใช้งาน

เซิร์ฟเวอร์ MCP แบบ stdio (JSON-RPC 2.0 บรรทัดละข้อความ) ไม่มี dependency ภายนอก · เรียก logic เดียวกับ CLI แบบ in-process · stdout ใช้เฉพาะ JSON-RPC (log ไป stderr)

## เปิดเซิร์ฟเวอร์
```powershell
node F:\LocalAI\lunggraph\src\mcp.mjs [--db <path>] [--root <dir>] [--no-auto-sync]
# หรือ
node F:\LocalAI\lunggraph\src\cli.mjs mcp --db <path>
```
ลำดับหา index: `--db` → env `LUNGGRAPH_DB` → (`--root` | env `LUNGGRAPH_ROOT` | cwd) + `\.lunggraph\lunggraph.db`
ยังไม่เคย `init` → ทุก tool ตอบ `isError: true` พร้อมข้อความไทย "ยังไม่ได้สร้าง index … รัน lunggraph init" (initialize/ping/tools/list ยังทำงานปกติ)

สร้าง index ก่อนใช้ครั้งแรก (ไม่แตะซอร์ส ถ้าใช้ `--db` ชี้ไปที่อื่น):
```powershell
node F:\LocalAI\lunggraph\src\cli.mjs init F:\enterprise\picode\pi-system --db F:\LocalAI\lunggraph\.cache\pi-system.db
```

## ตัวอย่าง config สำหรับ OpenCode (**ต่อเข้า `opencode.json` แล้วเมื่อ 23 ธ.ค. 2569** — บล็อก `"lunggraph"` ใต้ `"mcp"` → `"servers"`)
รูปแบบเดียวกับ `ascs-control` ใน `C:\Users\Lenovo\.config\opencode\opencode.json` (บล็อก `"type": "local"`):

วางเป็นสมาชิกใหม่ใต้ `"mcp"` → `"servers"` (ระดับเดียวกับ `"ascs-control"`, `"blender"` — ไฟล์ปัจจุบันมี `"mcp": { "servers": { ... } }` ที่บรรทัด ~1248) JSON ล้วน ไม่มีคอมเมนต์:

```json
"lunggraph": {
  "type": "local",
  "command": ["node", "F:\\LocalAI\\lunggraph\\src\\mcp.mjs"],
  "environment": {
    "LUNGGRAPH_DB": "F:\\LocalAI\\lunggraph\\.cache\\pi-system.db"
  },
  "protocol": "legacy"
}
```
ค่า `LUNGGRAPH_DB` เปลี่ยนเป็น `LUNGGRAPH_ROOT` (root โปรเจกต์ที่ `init` ไว้ใน `.lunggraph`) ได้
- **ใช้กับหลายโปรเจกต์ได้โดยไม่ต้องแก้ config (ตั้งแต่ 1.3.0):** ทุก tool (ยกเว้น `lunggraph_projects`/`lunggraph_init`) รับพารามิเตอร์ `project` = ชื่อที่ลงทะเบียน หรือ absolute path ของโฟลเดอร์โปรเจกต์ เช่น `{"query":"round2","project":"F:\\LocalAI\\aiSolar\\design-auto"}` · ถ้ายังไม่มี index ของ path นั้นจะ **auto-init** (สร้าง DB ใน `<lunggraph>\.cache\<ชื่อ>-<hash8>.db` ไม่เขียน `.lunggraph` ลงโปรเจกต์ปลายทาง) แล้วลงทะเบียนชื่อให้ · ไม่ระบุ `project` = โปรเจกต์เริ่มต้นตาม `LUNGGRAPH_DB`
- registry ของโปรเจกต์เก็บที่ `<lunggraph>\.cache\projects.json` (gitignored, machine-local — override ด้วย env `LUNGGRAPH_REGISTRY` / `LUNGGRAPH_CACHE_DIR`) · ดูรายการด้วย `lunggraph_projects` (MCP) หรือ `lunggraph projects` (CLI)
- ทางเลือกเดิม: ตั้ง `LUNGGRAPH_ROOT` เป็น root โปรเจกต์ (ใช้ `<root>\.lunggraph\lunggraph.db`; ใส่ `.lunggraph/` ใน `.gitignore` ของโปรเจกต์นั้น) หรือสั่ง `cwd` ของเซิร์ฟเวอร์เป็น root โปรเจกต์
- home server ใช้ `C:\LocalAI\lunggraph\src\mcp.mjs` (ห้ามฝังไดรฟ์ตายตัวใน config ที่ซิงก์ข้ามเครื่อง)
- ปิด auto-sync ด้วย `"command": ["node", "...\\mcp.mjs", "--no-auto-sync"]`
- ค่า `protocol` ให้ตรงกับที่เซิร์ฟเวอร์อื่นใน config ใช้ (`legacy` ตามบล็อก ascs-control)

## Tools
| tool | ใช้ทำอะไร | พารามิเตอร์ (default) |
|---|---|---|
| `lunggraph_status` | สถานะ index / stale | – |
| `lunggraph_explore` | ค้น symbol + snippet + callers/callees + สรุป impact | `query`*, `limit` (5), `maxLines` (80), `snippetLines` (12) |
| `lunggraph_node` | source ของ symbol/ไฟล์ + ความสัมพันธ์ | `target`*, `lines` (a-b), `maxLines` (60), `limit` (10) |
| `lunggraph_callers` / `lunggraph_callees` | ใครเรียก / เรียกอะไร | `symbol`*, `limit` (30), `minConf` (0) |
| `lunggraph_impact` | ผลกระทบถ้าแก้ symbol/ไฟล์ | `target`*, `depth` (3), `limit` (40), `minConf` (**0.8**) |
| `lunggraph_affected` | test ที่ได้รับผลกระทบจากไฟล์ที่แก้ | `files`*[], `filter`, `depth`, `minConf` (**0.8**), `limit` (**100**, สูงสุด 2000; แจ้งจำนวนที่ถูกตัด) |
| `lunggraph_cycles` | วงจร dependency | `level` (file\|symbol), `limit` (**20** กลุ่ม; สมาชิกต่อกลุ่มแสดง ≤ 30; แจ้งจำนวนที่ถูกตัด) |
| `lunggraph_sync` | อัปเดต index เอง (ปกติไม่ต้องเรียก — auto-sync ทำให้) | `full` (false) |
| `lunggraph_projects` | รายการโปรเจกต์: default + ที่ลงทะเบียนไว้ (root, DB, มี index หรือยัง) + วิธีใช้โปรเจกต์อื่น | – |
| `lunggraph_init` | สร้าง/อัปเดต index ของโปรเจกต์อื่นแล้วลงทะเบียน (`path`*; มี index แล้ว → sync, `full` (false) = สร้างใหม่ทั้งหมด) | `path`*, `name`, `full` |

(\* = จำเป็น) · **ทุก tool ที่ทำงานกับ index รับ `project` เพิ่มได้** (ชื่อที่ลงทะเบียน หรือ absolute path ของโฟลเดอร์โปรเจกต์ — ดูหัวข้อหลายโปรเจกต์ด้านบน) · อาร์กิวเมนต์ผิดชนิด/ขาด/เกินช่วง → `isError: true` + ข้อความไทยบอกชื่อพารามิเตอร์ · tool ไม่รู้จัก → JSON-RPC error `-32602` · method ไม่รองรับ → `-32601` · JSON เสีย → `-32700` (id null)
ผลลัพธ์ `_meta`: `{ exitCode, ms, autoSync: { checked, checkMs, synced, changed, added, removed, syncMs }, project?: { name, root, db, autoInit } }` (`project` มีเมื่อระบุ `project`)

## DB ถูกล็อกโดยโปรเซสอื่น
ทุก connection ตั้ง `PRAGMA busy_timeout=5000` (override ด้วย env `LUNGGRAPH_BUSY_TIMEOUT_MS`) · ถ้า auto-sync ชนล็อกเกินเวลา → **ข้าม sync** ตอบจาก index เดิม พร้อมเตือน stale (stderr / บรรทัด log ของ MCP, `_meta.autoSync.skipped = "locked"`) ไม่ใช่ error · query อ่านอย่างเดียวไม่ถูกล็อกขวาง (WAL) · คำสั่งที่ต้องเขียนจริง (`sync`/`init`/`lunggraph_sync`) ตอบข้อความไทย (CLI exit 2, MCP `isError`) ไม่มี stack trace

## Auto-sync
ก่อนตอบทุก tool (ยกเว้น `lunggraph_sync`) เซิร์ฟเวอร์เช็ก size/mtime ของไฟล์ทั้งโปรเจกต์ (ไม่อ่านเนื้อไฟล์): ไม่มีอะไรเปลี่ยน → ตอบทันที (ใช้เวลา ~8–13 ms บน pi-system 103 ไฟล์ตอน P1 · หลัง P2 เป็น 147 ไฟล์ ~4–10 ms); มีไฟล์เปลี่ยน/ใหม่/ลบ → incremental sync เฉพาะไฟล์นั้น (+ resolve ใหม่) แล้วค่อยตอบ และขึ้นบรรทัด `🔄 auto-sync: …` นำหน้าผล · CLI ใช้ `--auto-sync` ให้พฤติกรรมเดียวกัน

## เพิ่มใน P2: `lunggraph_export`
args: `target` (ไฟล์/symbol, ว่าง=ทั้งกราฟ), `format` = mermaid|graphml|json, `level` (file|symbol), `depth`, `limit` (default 40), `minConf` (ไม่ใช่ `min_conf` — schema ใช้ `additionalProperties: false`). format ผิด → isError ภาษาไทย. CLI: `export [target] --format --level --depth --limit --out --min-conf` (`--out` เฉพาะ CLI) และ `diff --old <db> --new <db> [--limit]` (exit 1 เมื่อต่าง). `status` เพิ่ม callUnknown / typedReceiverEdges / refEdges* / filesPyPending.
