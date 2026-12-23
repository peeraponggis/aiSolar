# LungGraph (Phase 0 CLI + Phase 1 MCP/auto-sync)

เครื่องมือ CLI สร้าง **code knowledge graph** ในเครื่อง (SQLite) ให้ผู้ช่วย AI/คน ถามเชิงโครงสร้างได้ — symbol, ใครเรียกใคร, แก้แล้วกระทบอะไร, ต้องรัน test ไหน, dependency วนไหม
สเปกเต็ม: [`docs/PHASE0-SPEC.md`](docs/PHASE0-SPEC.md) · ผลทดสอบจริง: [`docs/PHASE0-RESULTS.md`](docs/PHASE0-RESULTS.md)

## ติดตั้ง
ต้องมี Node.js ≥ 22.5 (ทดสอบกับ v26.5.0) และ Python (`py`) ถ้าจะ index ไฟล์ `.py`

```powershell
cd F:\LocalAI\lunggraph
npm install        # ติดตั้ง typescript (ใช้ parse-only)
node --test ./test/*.test.mjs
```

## ใช้งาน
```powershell
# alias เพื่อความสั้น:  function lg { node F:\LocalAI\lunggraph\src\cli.mjs @args }
node src\cli.mjs init "F:\path\โปรเจกต์"                 # index ทั้งหมด -> <โปรเจกต์>\.lunggraph\lunggraph.db
node src\cli.mjs init "F:\path\โปรเจกต์" --db F:\x\my.db  # เก็บ index ที่อื่น (ไม่แตะโปรเจกต์)
node src\cli.mjs sync   --db F:\x\my.db                  # incremental (ไม่เปลี่ยน = changed 0)
node src\cli.mjs status --db F:\x\my.db
node src\cli.mjs explore "คำนวณ ภาษี" --db F:\x\my.db    # ค้น symbol + snippet + callers/callees + impact
node src\cli.mjs node round2 --db F:\x\my.db             # source ของ symbol (หรือ path ไฟล์ -> แสดงบรรทัด)
node src\cli.mjs node src/util.js --lines 10-40
node src\cli.mjs callers helper        # หรือ  src/util.js:helper  เมื่อชื่อซ้ำ
node src\cli.mjs callees main
node src\cli.mjs impact helper --depth 3
node src\cli.mjs affected src/util.js src/app.js        # รายชื่อไฟล์ test ที่ได้รับผลกระทบ
git diff --name-only | node src\cli.mjs affected --stdin --filter "**/*.test.mjs"
node src\cli.mjs cycles                 # พบ cycle -> exit code 1
```
ทุกคำสั่งรองรับ `--json`; ตำแหน่ง index ใช้ `--db <path>` หรือ env `LUNGGRAPH_DB` (default `.lunggraph/lunggraph.db` ใน root). ถ้ายังไม่ `init` จะมีข้อความภาษาไทยบอกและ exit code 2.

ตัวเลือกที่ใช้บ่อย: `--limit N` · `--max-lines N` (explore/node: เพดานบรรทัดรวมของ output ทั้งหมด) · `--min-conf X` · `--no-check` (ข้ามเช็ค stale) · `--level symbol` (cycles) · `--depth N`

**`--min-conf`:** `impact` / `affected` (และสรุป impact ใน `explore`) ใช้ default **0.8** = นับเฉพาะ import edge + call edge ที่มั่นใจสูง (ไม่นับ edge ที่เป็น heuristic) เพื่อไม่ให้ `affected` คืน test เกินจริง; ใส่ `--min-conf 0.4` ถ้าอยากรวม heuristic ด้วย · `callers`/`callees` แสดงทุก edge (default 0) พร้อมแท็ก `~0.xx`

**ความปลอดภัย:** `init --db <ไฟล์>` จะไม่ลบ/เขียนทับไฟล์ที่ไม่ใช่ฐานข้อมูล LungGraph (error ไทย exit 2) · `affected` ที่ไม่พบไฟล์ที่ระบุเลย exit 1

## MCP server (Phase 1)
```powershell
node F:\LocalAI\lunggraph\src\mcp.mjs --db F:\x\my.db        # หรือ: node src\cli.mjs mcp --db F:\x\my.db
node src\cli.mjs explore "round2" --auto-sync --db F:\x\my.db  # CLI เช็กไฟล์เปลี่ยนแล้ว sync ก่อนตอบ
```
JSON-RPC 2.0 ผ่าน stdio ไม่มี dependency เพิ่ม · tools (12): `lunggraph_status/explore/node/callers/callees/impact/affected/cycles/export/sync/projects/init` · auto-sync เปิดโดย default (ปิดด้วย `--no-auto-sync`) · หา DB: `--db` → `LUNGGRAPH_DB` → (`--root` | `LUNGGRAPH_ROOT` | cwd)`\.lunggraph\lunggraph.db`
**หลายโปรเจกต์ (1.3.0):** ทุก tool รับ `project` = ชื่อที่ลงทะเบียน หรือ absolute path ของโฟลเดอร์โปรเจกต์ — ครั้งแรก auto-init + ลงทะเบียนให้เอง (DB เก็บใน `<lunggraph>\.cache\<ชื่อ>-<hash8>.db` ไม่แตะโฟลเดอร์โปรเจกต์) เช่น `{"query":"round2","project":"F:\\LocalAI\\aiSolar\\design-auto"}` · ดูรายการด้วย `lunggraph_projects` หรือ `node src\cli.mjs projects` · ไม่ต้องแก้ `opencode.json` เมื่อเปลี่ยนโปรเจกต์
รายละเอียด + ตัวอย่าง config OpenCode (`"type": "local"`): [`docs/PHASE1-MCP.md`](docs/PHASE1-MCP.md) · ผลทดสอบ/latency/precision/context: [`docs/PHASE1-RESULTS.md`](docs/PHASE1-RESULTS.md) · ตัวช่วยวัด: `scripts/bench-latency.mjs`, `scripts/bench-context.mjs`, `scripts/precision-sample.mjs`

## อ่านผลลัพธ์
- `file:line` ใช้กระโดดไปที่โค้ด · `~0.50` = เป็น heuristic ความมั่นใจต่ำกว่า 0.8 · `<module>` = เรียกจากนอกฟังก์ชัน (เช่น test ระดับบนสุด)
- `unresolved` = เจอการเรียกที่จับคู่ไม่ได้ชัด ๆ (ชื่อซ้ำหลายที่ ฯลฯ) — ไม่เดา

## ข้อจำกัด (P0)
- ภาษา: JS/TS/MJS/CJS/JSX/TSX, Python, และ `<script>` ใน HTML เท่านั้น (SQL/CSS ไม่ index)
- ตัวแปร/พารามิเตอร์/ฟังก์ชันซ้อนภายในฟังก์ชันไม่ถูกโยงไปหา symbol ชื่อเดียวกันที่อื่น; การจับคู่ "ชื่อไม่ซ้ำทั้ง repo" (`global-unique`) ใช้เฉพาะสคริปต์ browser ที่โหลดด้วย `<script src>` และไม่มี import (โค้ด module/Python ต้อง import ชัดเจน)
- ไม่ตามตัวแปรแบบ dynamic (`obj[key]()`, `eval`, callback ที่ส่งเป็นพารามิเตอร์) · ไม่ทำ type inference จึงเรียก method ผ่านตัวแปรที่ไม่ทราบ class จะไม่ resolve (เว้นชื่อ method ไม่ซ้ำทั้ง repo → confidence 0.4)
- ฟังก์ชันที่ซ้อนอยู่ในฟังก์ชันไม่ถูกนับเป็น symbol แยก
- ยังไม่อ่าน `package.json` exports/workspace alias; package ภายนอกถือเป็น external
- ยังไม่มี embedding (ไว้ P2) · MCP + auto-sync มีแล้วใน P1 (ดูหัวข้อ MCP) — CLI ปกติยังไม่ sync เองถ้าไม่ใส่ `--auto-sync` (จะเตือนเมื่อ index เก่า)
- heuristic-method (conf 0.4) ใช้เฉพาะ method ที่ผู้เรียกเข้าถึงได้ทาง import และไม่ถูกนับใน impact/affected โดย default; precision วัดมือบน pi-system: ก่อนปรับ 87.5% (35/40) หลังปรับ 60/60 — ดู `docs/PHASE1-RESULTS.md`
- **recall ที่ยอมเสียใน P1:** `migrate.js:246 importLegacy(sync, …)` เรียก `.saveProject/.pendingCount/.flush` ผ่านพารามิเตอร์ `sync` ที่ไฟล์ไม่ได้ import → หลังปรับ heuristic จะไม่เห็นใน `callers SyncEngine.saveProject` (วางแผนใช้ JSDoc/type hint ใน P2)
- DB ถูกล็อกโดยโปรเซสอื่น: รอ `busy_timeout` 5 วินาที แล้ว auto-sync จะข้ามและตอบจาก index เดิมพร้อมเตือน (ไม่ crash)
- `affected`/`cycles` มี `--limit` (CLI default 500 ไฟล์ / 20 กลุ่ม; MCP default 100 / 20) และแจ้งจำนวนที่ถูกตัด
- ไม่รองรับ `package.json` exports/imports/workspace alias, SQL, CSS-in-HTML (ยังไม่ทำใน P1)
- resolve คำนวณทั้งกราฟใหม่ทุกครั้งที่มีไฟล์เปลี่ยน
- ไฟล์ > 1 MB ถูกข้าม; `.env*`/คีย์/secret ไม่ถูกเก็บ; ไม่ execute โค้ดเป้าหมาย

## Phase 2 (schema 3)
ชนิดตัวแปร JSDoc/TS/Python/new/return-type, SQL ref edge, package.json exports/workspaces, `export` (mermaid/graphml/json) และ `diff --old --new`, MCP tool ที่ 10 `lunggraph_export`. DB schema 2 ต้อง `init` ใหม่. รายละเอียด/ตัวเลข/ข้อจำกัด: `docs/PHASE2-RESULTS.md`

## หลายโปรเจกต์ (1.3.0)
MCP ใช้กับโปรเจกต์อื่นได้ทันทีผ่านพารามิเตอร์ `project` (ชื่อใน registry หรือ path โฟลเดอร์) — auto-init ครั้งแรก, เก็บ index ส่วนกลางใน `.cache/`, registry ที่ `.cache/projects.json` · tool ใหม่ `lunggraph_projects`, `lunggraph_init` (รวม 12 tools) · CLI `projects` · `test/projects.test.mjs` 6 tests (รวมทั้งหมด 54). ไม่มี schema change (ยัง schema 3) — restart OpenCode 1 ครั้งเพื่อโหลด tool ชุดใหม่
