# LungGraph Phase 1 — ผลทดสอบจริง

วันที่รัน: 23 ธ.ค. 2569 · laptop (Windows 11) · Node v26.5.0 · Python 3.14.5 · schema index = 2
ทุกตัวเลขคัดมาจากการรันจริงในรอบนี้ · ข้อมูลทดสอบ: `F:\enterprise\picode\pi-system` ผ่าน `--db F:\LocalAI\lunggraph\.cache\p1-pi.db` (ไม่มี `.lunggraph` ใน pi-system; `git status --porcelain` ของ pi-system = 0 รายการ)

## 1. สิ่งที่ส่งมอบ P1
| หัวข้อ | สถานะ | ที่อยู่ |
|---|---|---|
| MCP server stdio (JSON-RPC 2.0, 9 tools) | ✅ | `src\mcp.mjs`, `lunggraph mcp` ใน `src\cli.mjs` |
| Auto-sync ก่อน query (MCP + CLI `--auto-sync`) | ✅ | `src\commands.mjs` (`autoSyncIfStale`, `runCommand`) |
| วัด precision ของ edge จากการตรวจมือ + ปรับ resolver | ✅ | `scripts\precision-sample.mjs`, `docs\PHASE1-PRECISION-EVIDENCE.json` |
| วัด context เทียบ grep+อ่านไฟล์ | ✅ | `scripts\bench-context.mjs` |
| วัด latency (MCP/CLI/auto-sync) | ✅ | `scripts\bench-latency.mjs` |
| เอกสาร + config OpenCode snippet | ✅ | `docs\PHASE1-MCP.md`, `docs\PHASE1-MCP-TRANSCRIPT.md`, README |
| Test เพิ่ม | ✅ | `test\mcp.test.mjs` (6 ข้อ), `test\p1.test.mjs` (3 ข้อ) |
| Nice-to-have: `package.json` exports/imports/workspace, SQL, CSS-in-HTML | ❌ ไม่ได้ทำ | – (ดู §8) |

## 2. Test
`node --test ./test/*.test.mjs` → **35 ข้อ ผ่านทั้งหมด** (P0 22 + MCP 10 + P1 3), fail 0
MCP tests ครอบคลุม: ยังไม่ init → isError ไทย · initialize/ping/tools/list · ทุก tool ผ่าน stdio child process · stdout ไม่มีบรรทัดที่ไม่ใช่ JSON · tool ไม่รู้จัก (-32602) · args ผิด (ขาด/ผิดชนิด/เกินช่วง/พารามิเตอร์แปลก/array ว่าง) · method ไม่รองรับ (-32601) · JSON เสีย (-32700) · batch · auto-sync เห็นไฟล์ที่แก้ทันทีและไม่ sync ซ้ำเมื่อไม่เปลี่ยน · `--no-auto-sync` · CLI `--auto-sync` · หา DB จาก `LUNGGRAPH_ROOT`/cwd · heuristic ต้อง "เข้าถึงได้ทาง import" · precision script (seed ซ้ำได้, สรุป Wilson) · ลบ temp dir หลังจบ

## 3. เกณฑ์ผ่าน (1): ผู้ช่วยตอบคำถามโครงสร้างผ่าน MCP โดยไม่เปิดไฟล์เต็ม
จำลองผู้ช่วยด้วย MCP stdio client เรียก `explore → impact → affected → node` กับคำถาม "แก้ `pickWonQuote` กระทบอะไร" บน pi-system — บันทึกคำขอ/ผลจริงทั้งหมดใน `docs\PHASE1-MCP-TRANSCRIPT.md` (ผล: ตัวฟังก์ชัน `crm.js:741-746`, ผู้เรียก 11 ราย, 8 symbol กระทบที่ depth ≤ 2, test 6 ไฟล์ — 4 คำขอใช้เวลา 32 + 16 + 13 + 14 = 75 ms และได้ข้อความรวม 787 + 824 + 195 + 648 = 2,454 ตัวอักษร) · ผลชุด 9 คำถามใน §6 ก็ตอบโดยไม่ต้องเปิดไฟล์เต็ม (LungGraph ให้ข้อมูลหลักครบตามตรวจ key facts ทุกข้อ — ดู §6)

## 4. เกณฑ์ผ่าน (2): latency < 1 วินาที
`node scripts\bench-latency.mjs --db .cache\p1-pi.db --runs 7 --change-bench --out ...` (pi-system: 103 ไฟล์) — แต่ละคำสั่งรันซ้ำ 7 ครั้งหลังเรียกครั้งแรก (first = ครั้งแรกของ server โปรเซส)

**MCP (server ค้างอยู่, auto-sync เปิด, ไฟล์ไม่เปลี่ยน; เวลา round-trip รวม auto-sync check):**
| คำสั่ง | first ms | median ms | max ms | auto-sync check (median ms) | output (bytes) |
|---|---|---|---|---|---|
| status | 43.7 | 24.9 | 29.6 | 11 | 519 |
| explore "round2 formula" | 40.9 | 36.2 | 42.0 | 9 | 3296 |
| explore "pick won quote" | 34.0 | 32.1 | 35.9 | 10 | 2912 |
| node computeRow | 16.5 | 13.0 | 14.6 | 9 | 1898 |
| callers round2 | 12.8 | 13.1 | 15.6 | 9 | 1497 |
| callees getClient | 15.2 | 13.8 | 17.6 | 11 | 159 |
| impact formula.js (ไฟล์) | 12.3 | 18.9 | 22.8 | 13 | 1040 |
| impact round2 (symbol) | 30.5 | 18.0 | 24.7 | 10 | 3200 |
| affected formula.js | 12.4 | 12.4 | 13.8 | 8 | 429 |
| cycles | 12.0 | 11.6 | 14.5 | 8 | 28 |

**CLI ต่อโปรเซส (`--auto-sync`, รวม node startup ~0.2–0.3 วินาที; 4 รอบ):** median 213.6–367.6 ms, max 492 ms (ตัวเลขแกว่งตามภาระเครื่อง) — ทุกคำสั่ง < 1 วินาที

**Auto-sync หลังไฟล์เปลี่ยน** (วัดบนสำเนา pi-system ที่ `.cache\bench-copy` ลบทิ้งหลังจบ — ไม่แตะต้นฉบับ): เรียก explore ปกติ 41.3 ms → แก้ `formula.js` 1 ไฟล์ → คำเรียกแรกหลังแก้ **185.5 ms** (เช็ก 11 ms + sync 161 ms) เจอ symbol ใหม่ทันที → คำเรียกถัดไป 19.4 ms ไม่ sync ซ้ำ · แก้ซ้ำอีก 5 รอบ: sync 85–114 ms ต่อรอบ
**ผล: ทุกกรณีที่วัดต่ำกว่า 1 วินาทีอย่างมาก** · ข้อควรระวัง: การเช็กสแกน size/mtime ทั้งโปรเจกต์ใช้เวลาเพิ่มตามจำนวนไฟล์ (103 ไฟล์ = ~8–13 ms; โปรเจกต์ที่ใหญ่กว่ามาก ๆ ไม่ได้ทดสอบ — ปิดด้วย `--no-auto-sync` ได้)

## 5. Precision ของ edge (ตรวจมือ)
วิธี: `scripts\precision-sample.mjs` สุ่มตัวอย่างแบบมี seed (20261223) ต่อ `reason` จาก DB → พิมพ์บรรทัดโค้ดที่เรียก + ปลายทาง → **ผมเปิดโค้ดตรวจ receiver** (เช่น `state.sync` สร้างจาก `new SyncEngine(...)` ที่ app.js:156, `client = new PiClient()` ที่ server.mjs:37, `s` ใน test = `new SyncEngine`/`engine()`/`offlineEngine()`) แล้วบันทึก verdict ใน `docs\PHASE1-PRECISION-EVIDENCE.json` (ทุกตัวอย่าง + เหตุผลที่ผิด) · precision = ok/(ok+wrong), ช่วงเชื่อมั่น Wilson 95%

**ก่อนปรับ resolver** (population ตามตารางข้อมูล init เดิม):
| reason | population | sample | ok | wrong | precision | Wilson 95% |
|---|---|---|---|---|---|---|
| heuristic-method (0.4) | 153 | 40 | 35 | **5** | **87.5%** | 73.9–94.5% |
| this-method (0.9) | 44 | 15 | 15 | 0 | 100% | 79.6–100% |
| import (0.95) | 2166 | 15 | 15 | 0 | 100% | 79.6–100% |
| same-file (0.95) | 3283 | 15 | 15 | 0 | 100% | 79.6–100% |
| new-instance-method (0.85) | 1 | 1 | 1 | 0 | 100% | (n เล็กเกินสรุป) |

ตัวอย่างขนาดเล็ก (15) ของ reason ที่ระบุจาก binding จึงสรุปได้เพียงว่า "ไม่พบความผิดในตัวอย่าง" ไม่ใช่ "ถูก 100%" — ช่วง Wilson ด้านล่างคือ ~80%

**ที่ผิดของ heuristic-method (5 จาก 40):** `sb.from(..).upsert` / `this.sb.from(..).upsert` (supabase-js query builder ถูกโยงไป `PiClient.upsert` ของ pi-control), `sb.schema(..)` (→ `client.schema` ของ harness), `apis.listProjects` ×2 (→ `SyncEngine.listProjects`; ที่จริงเป็น REAL_APIS ของ pi_crm_erp) — **เป็นรูปแบบเดียวกัน: receiver เป็นวัตถุของ library/โมดูลอื่นที่ชื่อ method บังเอิญตรงกับ class ในโปรเจกต์**

**การปรับ:** `heuristic-method` ใช้ได้เฉพาะเมื่อ method อยู่ใน "ไฟล์เดียวกับผู้เรียก หรือไฟล์ที่ผู้เรียกเข้าถึงได้ผ่าน import (transitive)" (ภาษาตระกูลเดียวกันอยู่แล้ว) — จัดการด้วย `reachableFrom()` ใน `src\resolve.mjs`
**หลังปรับ** (init ใหม่ — population 153 → 144; edge ทั้งหมด 5822 → 5813):
| reason | population | sample | ok | wrong | precision | Wilson 95% |
|---|---|---|---|---|---|---|
| heuristic-method (0.4) | 144 | 60 | 60 | 0 | 100% | 94.0–100% |

- ผลการเทียบ edge heuristic ก่อน/หลัง: ถูกตัด 16 edge, เพิ่ม 7 edge (เพราะความไม่ซ้ำคิดหลังกรองการเข้าถึงได้) · ตัดที่ตรวจโดยตรง 5 ตัว (ผิดจริง) + อีก 11 ตัวจัดกลุ่มตามรูปแบบ receiver เดียวกัน (`sb.*`/`api(s).*` ผิด 8 ตัว; `sync.saveProject/pendingCount/flush` ใน `migrate.js` 3 ตัว **น่าจะถูกแต่หายไป** เพราะ migrate.js ไม่ได้ import sync.js — เป็นการเสีย recall ที่ยอมรับ) — **ไม่ได้เปิดโค้ดทีละตัวของ 11 ตัวนี้** จึงระบุว่าเป็นการจัดกลุ่ม ไม่ใช่การตรวจครบ
- ข้อสังเกตความลำเอียง: ตัวอย่าง "หลังปรับ" 60 ตัวเป็นการเรียกผ่าน 2 class เป็นหลัก (`SyncEngine` และ `PiClient`) — ไม่ครอบคลุมรูปแบบอื่นที่อาจเกิดในโปรเจกต์อื่น; ผลนี้ใช้กับ pi-system เท่านั้น
- ผลต่อผู้ใช้: edge heuristic ไม่ถูกนับใน `affected`/`impact` โดย default อยู่แล้ว (minConf 0.8) จึงไม่กระทบรายการ test; ยังแสดงใน `callers/callees` พร้อมแท็ก `~0.40`

## 6. การประหยัด context (วัดจริง)
คำสั่ง: `node scripts\bench-context.mjs --db .cache\p1-pi.db --out ...` (ใช้ค่า default ของ MCP tool จริงผ่าน `createServer().callTool`)
นิยาม baseline (อยู่ในสคริปต์ทั้งหมด): **grep** = ค้นคำแบบ word-match ทุกไฟล์ที่อยู่ใน index (ไม่รวม `dist_pages` จึงเป็นคุณต่อ baseline) · **low** = ผล grep + เนื้อหาไฟล์ที่นิยาม symbol ทั้งไฟล์ (agent ที่เปิดน้อยที่สุด) · **high** = ผล grep + เนื้อหาทุกไฟล์ที่มี hit · Q3 ใช้ grep ไล่ importer เป็นชั้น ๆ ≤ 4 ชั้นแทนการค้นชื่อ
**หน่วย = ตัวอักษรของข้อความที่ต้องส่งเข้า context** (ประมาณ token = ตัวอักษร/4 — สมมติฐานหยาบ ภาษาไทย/โค้ดจริงต่างกัน **ไม่ใช่ token ที่เรียกเก็บจริง** ใช้ดูอัตราส่วนเท่านั้น)

| # | คำถาม | LungGraph (chars) | grep (บรรทัด/ไฟล์ hit) | baseline low (chars) | baseline high (chars) | low ÷ LG | high ÷ LG | LG มี key facts |
|---|---|---|---|---|---|---|---|---|
| Q1 | round2 อยู่ที่ไหน ใครเรียก (`explore`) | 1,990 | 132 / 17 | 48,263 | 275,792 | 24.3× | 138.6× | ✓ |
| Q2 | computeRow ทำอะไร เรียกอะไรต่อ (`node`) | 1,588 | 19 / 5 | 6,909 | 125,499 | 4.4× | 79.0× | ✓ |
| Q3 | แก้ formula.js ต้องรัน test ไหน (`affected`) | 429 | 67 / 36 | 6,252 | 741,980 | 14.6× | 1,729.6× | ✓ |
| Q4 | แก้ pickWonQuote กระทบอะไร (`impact`) | 993 | 17 / 5 | 43,511 | 277,595 | 43.8× | 279.6× | ✓ |
| Q5 | getClient เรียกอะไรบ้าง (`callees`) | 125 | 99 / 13 | 31,120 | 383,685 | 249.0× | 3,069.5× | ✓ |
| Q6 | hMoveOpportunity เรียกอะไรบ้าง (`node`) | 3,401 | 2 / 1 | 53,551 | 53,551 | 15.7× | 15.7× | ✓ |
| Q7 | esc ถูกเรียกจากไหนบ้าง (`callers --limit 30`) | 1,406 | 367 / 9 | 40,036 | 848,199 | 28.5× | 603.3× | ✓ |
| Q8 | SyncEngine.flush ใครเรียก (`callers`) | 303 | 14 / 4 | 18,977 | 130,659 | 62.6× | 431.2× | ✓ |
| Q9 | มี import cycle ไหม (`cycles`) | 18 | grep ตอบตรง ๆ ไม่ได้ | – | – | – | – | ✓ |
| **รวม Q1–Q8 (มี Q7)** | | **10,235** | | **248,619** | **2,836,960** | **24.3×** | **277.2×** | |
| **รวม Q1–Q6+Q8 (ไม่มี Q7)** | | **8,829** | | **208,583** | **1,988,761** | **23.6×** | **225.3×** | |

**แก้หลัง Verifier รอบ 1:** รอบแรกไม่ตัดความยาวบรรทัด grep — Q7 (`esc`) มีบรรทัด HTML ยาวสุด 452,470 ตัวอักษร ทำให้ baseline low รวม 701,108 (68.5×) พองจาก Q7 ข้อเดียว (492,265 ตัวอักษร) ตอนนี้ baseline ตัดผล grep บรรทัดละ ≤ 240 ตัวอักษร (เหมือน `rg -M`/เครื่องมือค้นของ agent) และรายงานคู่ทั้งมี/ไม่มี Q7 · ค่าแบบ **ไม่ตัดบรรทัด** (ใน `docs\PHASE1-bench-context.json` ฟิลด์ `uncapped`): รวมทั้ง 8 ข้อ low 701,108 (68.5×) high 3,289,449 (321.4×); ไม่มี Q7 low 208,843 (23.7×) high 1,989,021 (225.3×) — **ตัวเลขที่ควรอ้างคือ ~24× (low) และ ~225–277× (high)** ไม่ใช่ 68×\n\n(กล้าสรุปได้เพียง "บนคำถามเชิงโครงสร้าง 8 ข้อนี้ บน pi-system") ข้อควรระวังที่ต้องบอกตรง ๆ:
- "key facts" ตรวจแบบอัตโนมัติ = output มีตัวระบุสำคัญ (เช่น ชื่อไฟล์/ฟังก์ชันที่คาดหวัง) ไม่ใช่การประเมินว่าตอบได้ครบเท่าอ่านไฟล์ — ถ้าต้องเข้าใจ logic ภายในฟังก์ชันยังต้องเปิดโค้ดเพิ่ม (LungGraph ให้ `file:line` ไปเปิดเฉพาะจุด)
- baseline "low" ค่อนข้างเอื้อ grep (agent ฉลาดสุด); "high" คือกรณีเปิดทุกไฟล์ที่เจอ — ของจริงอยู่ระหว่างสองค่า
- grep ไม่ resolve ชื่อซ้ำ/local variable ให้ (เช่น `esc`, `flush` มี hit ที่ไม่เกี่ยว) ส่วน LungGraph แยกให้แล้ว (แต่มีข้อจำกัดด้านล่าง)
- ตัวเลขมาจากจำนวนตัวอักษรจริงของข้อความ ไม่ได้วัดการเรียกเก็บ token ของผู้ให้บริการโมเดล

## 7. การทำงานของ P0 เดิมหลังแก้
- `init` pi-system ใหม่: ไฟล์ 103 · symbol 1077 · edge **5813** (import 175, call 5638 resolved / 0 unresolved) · call ดิบ 16,096 · องค์ประกอบ call edge: same-file 3283 · import 2166 · heuristic-method 144 · this-method 44 · new-instance-method 1
- ขนาด DB: 1,716,224 bytes

## 7.1 DB ถูกล็อก + เพดาน output (แก้หลัง Verifier รอบ 1)
- เพิ่ม `PRAGMA busy_timeout=5000` (env `LUNGGRAPH_BUSY_TIMEOUT_MS`) ใน `openDb` และ probe ของ `assertReplaceableDb` · auto-sync ที่ชนล็อก → ข้าม sync ตอบจาก index เดิม + เตือน stale (CLI stderr, MCP log stderr + `_meta.autoSync.skipped=locked`) exit 0 · `sync`/`init`/`lunggraph_sync` ชนล็อก → ข้อความไทย exit 2 / `isError` ไม่มี stack · regression test จำลองด้วยโปรเซสที่ถือ `BEGIN IMMEDIATE` (busy_timeout 300 ms ใน test) แล้วปลดล็อกเรียกซ้ำ sync ได้
- `affected` เพิ่ม `--limit` (CLI 500 / MCP 100) และ `cycles` เพิ่ม `--limit` (20 กลุ่ม, สมาชิก ≤ 30 ต่อกลุ่ม) พร้อมแจ้งจำนวนที่ถูกตัด; MCP schema + test ครอบคลุม
- `node --test ./test/*.test.mjs` = **35/35 ผ่าน** (เดิม 31 + regression 4)

### แก้รอบ 2: busy_timeout รอจริง
- สาเหตุ: `tx()` ใช้ `BEGIN` แบบ deferred → SQLite ไม่เรียก busy handler ตอนยกระดับ read→write (เดิมล้มใน ~0.3 วินาทีทั้งที่ข้อความบอกรอ 5000 ms) · แก้เป็น `BEGIN IMMEDIATE`
- วัดจริง (สำเนา pi-system, อีกโปรเซสถือ `BEGIN IMMEDIATE`): ปล่อยล็อกที่ 1 วินาที → `sync --full` สำเร็จ exit 0 ใช้ 1,953 ms (รอ ~1 s + sync 1.6 s) ไม่มีคำเตือน · ล็อกค้าง 7 วินาที → `sync` ล้มที่ ~6.2 s (รอ 5 s จริง + node startup) exit 2 ข้อความไทยไม่มี stack · test ใหม่: ปล่อยล็อกที่ 1 วินาที (timeout 5000) `--auto-sync`/`sync`/`sync --full`/MCP `lunggraph_sync` ต้องรอ ≥ 0.9 s แล้วสำเร็จ ไม่ข้าม · test เดิม (timeout 300 ms, ล็อกค้าง) ยังยืนยัน fallback exit 0 + `skipped=locked`
- `--limit` ≤ 0 หรือไม่ใช่จำนวนเต็ม (`--limit=abc`, `--limit=1.5`) ของ `affected`/`cycles` บน CLI → ข้อความไทย exit 2 (เหมือน MCP); `bench-context.mjs` เปิด DB แบบอ่าน-เขียนและ `db.close()` แล้ว เพื่อให้ checkpoint/ลบ `-shm`/`-wal` ได้ (readOnly ลบไฟล์ไม่ได้)

## 8. ข้อจำกัด / ไม่ได้ทำ
- **ไม่ได้ทำ nice-to-have**: `package.json` `exports`/`imports`/workspace alias, SQL, CSS-in-HTML — pi-system ไม่ได้ใช้ (ไม่มี workspace/alias) จึงไม่มีโปรเจกต์จริงให้ทดสอบ; ยังไม่ทำเพื่อไม่ให้เสี่ยงกระทบ must-have
- ทดสอบกับ MCP client ของ OpenCode จริงแล้วหลังต่อ config: `lunggraph_status` ตอบ index `F:\LocalAI\lunggraph\.cache\pi-system.db` (103 ไฟล์ / 1,077 symbol / 5,822 edge) ผ่าน MCP ที่ OpenCode โหลด (23 ธ.ค. 2569, โปรแกรม 1.1.0)
- latency ของโปรเจกต์ที่ใหญ่กว่า pi-system (หลายพันไฟล์) ไม่ได้วัด; auto-sync สแกนทุกไฟล์ทุกครั้งที่ query
- recall: `migrate.js:246 importLegacy(sync, …)` เรียก `.saveProject/.pendingCount/.flush` ผ่านพารามิเตอร์ที่ไม่ได้ import → ไม่เห็นใน `callers SyncEngine.saveProject` (ยอมเสียใน P1, P2 วางแผน JSDoc/type hint)
- precision วัดบน pi-system เท่านั้น และ same-file/import/this-method ตัวอย่าง n=15 ต่อชนิด
- เวลา CLI ต่อโปรเซสแกว่ง (213–492 ms) ตามภาระเครื่อง — ใช้ MCP (server ค้าง) เพื่อ latency ต่ำสุด
- ตัวเลข token เป็นการประมาณ (chars/4) ไม่ใช่ค่าจริงของผู้ให้บริการ
