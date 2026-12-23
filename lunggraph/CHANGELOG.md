# Change Log — lunggraph

## [1.3.0] - 2026-12-23 — โดย ลุงพี

- MCP ใช้กับหลายโปรเจกต์ได้ทันทีโดยไม่ต้องแก้ `opencode.json`: ทุก tool ที่ทำงานกับ index รับพารามิเตอร์ `project` = ชื่อที่ลงทะเบียน หรือ absolute path ของโฟลเดอร์โปรเจกต์ · ไม่ระบุ = โปรเจกต์เริ่มต้นตาม `LUNGGRAPH_DB` (พฤติกรรมเดิม)
- auto-init: ส่ง `project` เป็น path ที่ยังไม่มี index → สร้าง index ให้อัตโนมัติ เก็บ DB กลางที่ `<lunggraph>\.cache\<slug>-<hash8>.db` (ไม่เขียน `.lunggraph` ลงโปรเจกต์ปลายทาง) แล้วลงทะเบียนชื่อใน `.cache\projects.json` (gitignored, machine-local; override ด้วย `LUNGGRAPH_REGISTRY`/`LUNGGRAPH_CACHE_DIR`) · auto-sync ทำงานกับทุกโปรเจกต์เหมือนเดิม · `_meta.project` = `{ name, root, db, autoInit }`
- tool ใหม่: `lunggraph_projects` (รายการโปรเจกต์ + สถานะ index + วิธีใช้) และ `lunggraph_init` (`path`*, `name`, `full` — สร้าง index หรือ sync ถ้ามีอยู่แล้ว แล้วลงทะเบียน) → รวม **12 tools** · CLI เพิ่ม `projects` · `src\projects.mjs`
- เอกสาร: `docs\PHASE1-MCP.md` (ส่วนหลายโปรเจกต์ + ตาราง tools 12), `README.md`
- ตรวจรับ: test **54/54** ผ่าน (48 เดิม + `test\projects.test.mjs` 6 tests: default/auto-init/registry/cache/init/sync/full/ชื่อชน/โฟลเดอร์หาย/CLI projects) · ทดสอบสดกับ `pi-system` (147 ไฟล์ · schema 3) · ไม่มี schema change (schema 3) — **restart OpenCode 1 ครั้ง** เพื่อโหลด tool ชุดใหม่

## [1.2.0] - 2026-12-23 — โดย ลุงพี

- Phase 2: เพิ่มความแม่นยำชนิดตัวแปร/ตัวรับ — JSDoc `@param/@type/@returns/@typedef`, TypeScript annotation, Python annotation, `new`/return-type (conf 0.75–0.85, union 0.6) → resolve `x.method()` เป็นเมธอดของคลาสนั้นได้; `heuristic-method` บน pi-system ลดจาก 144 เหลือ 32 edge
- รองรับ `.sql` เบื้องต้น (table/view/function/trigger/policy/index + FK/view-from/body/policy-on/index-on/trigger/dml/alter → ref edge) · pi-system 147 ไฟล์ (sql 42) / 1,389 symbol / 6,359 edge (call edge เดิมหาย 0 เพิ่ม 42, SQL ref 504)
- รองรับ `package.json` `exports`/`imports`/`workspaces` + self-reference + `dist/build/lib/out → src`; `package.json`/`tsconfig`/`jsconfig` ถูก index เป็น `cfg`
- คำสั่งใหม่: `export` (mermaid/graphml/json, `--out`), `diff --old <db> --new <db>` (exit 1 เมื่อต่าง) · MCP tool ที่ 10 `lunggraph_export`
- ความทนทาน: Tarjan iterative (โซ่ 200,000 โหนด), ปิด DB ใน `finally` ทุกคำสั่ง/MCP, retry `.py` เมื่อไม่มี Python (`filesPyPending`), `callUnknown` แยกสาเหตุใน `status` (ไม่ทิ้งเงียบ), ไม่ทิ้ง `-shm`/`-wal` จากสคริปต์ bench/precision
- Performance: คอมไพล์ ignore-glob ล่วงหน้า → auto-sync check 3,080 ไฟล์ 270–300 → 154–167 ms · design-auto 3,080 ไฟล์ init ~18–21 s · synthetic 10,000 ไฟล์ init ~7–10 s
- ตรวจรับ: test 48/48 ผ่าน · precision ตรวจมือ 495 ตัวอย่าง (pi-system 308, design-auto 187) 0 wrong (ขอบล่าง Wilson ระบุใน RESULTS §3; 0 wrong ≠ 100%) · Verifier แยก session ตรวจ 1 รอบ → ผ่านแบบมีเงื่อนไข (แก้เอกสาร + สคริปต์แล้ว) · **schema 2 → 3: DB เก่าต้อง `init` ใหม่ / restart OpenCode**
- เอกสาร: `docs\PHASE2-RESULTS.md`, `docs\PHASE2-PRECISION-EVIDENCE.json`, `docs\PHASE2-bench-latency.json`

## [1.1.0] - 2026-12-23 — โดย ลุงพี

- Phase 1: MCP server แบบ stdio JSON-RPC 2.0 (`lunggraph mcp` / `src\mcp.mjs`) — 9 tools: `lunggraph_status`, `lunggraph_explore`, `lunggraph_node`, `lunggraph_callers`, `lunggraph_callees`, `lunggraph_impact`, `lunggraph_affected`, `lunggraph_cycles`, `lunggraph_sync` (ไม่มี dependency ใหม่, log ไป stderr เท่านั้น)
- Auto-sync ก่อนตอบทุก tool: ตรวจ size/mtime → incremental sync เฉพาะเมื่อมีไฟล์เปลี่ยน (CLI `--auto-sync`, MCP ปิดได้ด้วย `--no-auto-sync`)
- DB lock: `PRAGMA busy_timeout=5000` (override `LUNGGRAPH_BUSY_TIMEOUT_MS`) + `tx()` ใช้ `BEGIN IMMEDIATE` ให้รอ write lock จริง; ถ้าชนล็อกเกินเวลา auto-sync ข้ามแล้วตอบจาก index เดิมพร้อมเตือน stale (ไม่ใช่ error)
- Resolver: heuristic-method จำกัดเฉพาะ method ที่เข้าถึงผ่าน import — วัด precision ก่อนปรับ 35/40, หลังปรับ 60/60 (ตัวอย่างสุ่มตรวจมือบน pi-system, บันทึกใน `docs\PHASE1-PRECISION-EVIDENCE.json`)
- เพดาน output: `affected` (`--limit`, CLI 500 / MCP 100) และ `cycles` (`--limit` 20 กลุ่ม × 30 สมาชิก) พร้อมแจ้งจำนวนที่ถูกตัด; `--limit` ต้องเป็นจำนวนเต็ม ≥ 1
- วัดผล: MCP median ~10–31 ms บน pi-system · context คำถามโครงสร้าง 8 ข้อ ~24× (low) / ~225–277× (high) เทียบ grep+อ่านไฟล์ (ไม่ตัดบรรทัด: 68.5×/321.4×; token เป็นการประมาณ chars/4)
- เอกสาร: `docs\PHASE1-RESULTS.md`, `docs\PHASE1-MCP.md`, `docs\PHASE1-MCP-TRANSCRIPT.md`, `docs\PHASE1-PRECISION-EVIDENCE.json`, `docs\PHASE1-bench-*.json`
- ตรวจรับ: test 35/35 ผ่าน · Verifier แยก session ตรวจ 3 รอบ → ผ่าน

## [1.0.0] - 2026-12-23 — โดย ลุงพี

- Phase 0: Code Knowledge Graph CLI สำหรับทีมลุงพี — คำสั่ง `init`, `sync`, `status`, `explore`, `node`, `callers`, `callees`, `impact`, `affected`, `cycles`
- Extractors: JS/TS/JSX/TSX (TypeScript Compiler API parse-only), Python (`ast` ผ่าน `py -I`), `<script>` ใน HTML
- Storage: SQLite `node:sqlite` + FTS5, schema 2, incremental sync ตาม hash/mtime
- Resolver แบบมี confidence 0.4–0.95; local binding/parameter ไม่ถูกโยงข้ามไฟล์/ข้ามภาษา; `affected`/`impact` ใช้ import + call conf ≥ 0.8 โดย default (`--min-conf` override ได้)
- Privacy: index local เท่านั้น, ไม่ execute โค้ดเป้าหมาย, ข้ามไฟล์ secret, ไม่มี telemetry
- ตรวจรับ: test 22/22 ผ่าน · รันจริงบน `F:\enterprise\picode\pi-system` 103 ไฟล์ / 1,077 symbol / 5,822 edge · Verifier แยก session ผ่าน 2 รอบ
- เอกสาร: `README.md`, `docs\PHASE0-SPEC.md`, `docs\PHASE0-RESULTS.md`
