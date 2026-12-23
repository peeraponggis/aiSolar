# LungGraph — สเปก Phase 0

เวอร์ชันสเปก: 0.1.0 (23 ธ.ค. 2569) · สถานะ: prototype ใช้งานได้ (ดูผลทดสอบจริงใน `PHASE0-RESULTS.md`)

## 1. เป้าหมาย / ขอบเขต

**LungGraph** คือเครื่องมือ CLI ที่ทำ *code knowledge graph* ของโปรเจกต์ในเครื่อง เพื่อให้ผู้ช่วย AI (และคน) ตอบคำถามเชิงโครงสร้างได้โดยไม่ต้องเปิดไฟล์ทีละไฟล์ ซึ่งลด token และลดการเดา:

| คำถาม | คำสั่ง |
|---|---|
| "ฟังก์ชัน/คลาสที่เกี่ยวกับ X อยู่ไหน และใครเรียก" | `explore`, `node` |
| "ใครเรียก / เรียกอะไร" | `callers`, `callees` |
| "แก้ตรงนี้กระทบอะไร" | `impact` |
| "แก้ไฟล์นี้ต้องรัน test ไหน" | `affected` |
| "มี dependency วนกันไหม" | `cycles` |

**ขอบเขต P0:** CLI + index SQLite ในเครื่อง, ภาษา JS/TS/MJS/CJS/JSX/TSX, Python, และ `<script>` ใน HTML; ทดสอบกับ `F:\enterprise\picode\pi-system`

**Non-goals ของ P0:** MCP server · auto-sync daemon/file watcher · vector embedding/semantic search · type-checking/type inference · ภาษาอื่น (SQL, CSS ฯลฯ) · การแก้โค้ดให้อัตโนมัติ · ติดตาม dynamic dispatch / `eval` / `obj[key]()`

## 2. แนวคิดกราฟ

- **Node:** ไฟล์ (file) และ symbol (function, class, method, object ที่มี method, variable ที่ export)
- **Edge:**
  - `import` ระดับไฟล์ (A import B) — จาก `import`/`require`/`export … from`/`import()`/`<script src>`/Python `import`
  - `call` ระดับ symbol (caller → callee) พร้อม `confidence` 0..1 และ `reason`
- **Caller ระดับ module:** การเรียกที่อยู่นอกฟังก์ชัน (เช่น test เรียก `round2()` บนสุดของไฟล์) บันทึก `src_symbol_id = NULL` แสดงเป็น `<module>`
- **impact:** BFS ย้อนตาม call edge (ผู้เรียกตรง/ทางอ้อมถึง depth N) หรือถ้าเป้าหมายเป็นไฟล์ → ไฟล์ที่พึ่งพามัน
- **affected tests:** ไล่ dependents แบบ transitive บนกราฟไฟล์ (import edge + call edge ข้ามไฟล์ที่ resolve ได้) แล้วกรองไฟล์ test
- **cycles:** Tarjan SCC (ขนาดกลุ่ม > 1) บนกราฟ import ระดับไฟล์ (default) หรือกราฟ call ระดับ symbol (`--level symbol`)

## 3. สถาปัตยกรรม

```
F:\LocalAI\lunggraph
  src\cli.mjs         parse arg + dispatch (Node ESM, ไม่มี dependency runtime)
  src\commands.mjs    คำสั่งทั้งหมด -> {text,json,exitCode}
  src\db.mjs          schema + เปิด/สร้าง SQLite (node:sqlite) + FTS5
  src\scan.mjs        สแกนไฟล์ (ignore dir/secret/.gitignore/ขนาด > 1MB)
  src\extract-js.mjs  TypeScript Compiler API (parse-only) + extractor <script> ใน HTML
  src\extract-py.mjs  เรียก py\extract_py.py แบบ batch (ast stdlib -> JSON)
  src\resolve.mjs     จับคู่ import->ไฟล์, call->symbol (heuristic + confidence)
  src\sync.mjs        init/sync/status/stale: hash+mtime incremental
  src\query.mjs       search (FTS5), callers/callees, impact, affected, cycles
```

### 3.1 Pipeline
1. **scan:** เดินโฟลเดอร์ ข้าม `node_modules .git .lunggraph .cache dist build coverage __pycache__ venv …`, ข้ามไฟล์เสี่ยง secret ตามกติกาละเอียดใน §6 (`.env*`, `*.pem`, `*.key`, และชื่อไฟล์ที่มีคำว่า `secret`/`credentials` ขึ้นต้นหรือคั่นด้วย `. _ -`), ข้ามไฟล์ > 1 MB, เคารพ `.gitignore`/`.lunggraphignore` แบบง่าย (ไม่รองรับ `!`)
2. **change detection:** เทียบ `size`+`mtime` กับ DB; ถ้าต่างจึงคำนวณ SHA-1 — hash เท่าเดิม = ไม่เปลี่ยน (แค่อัปเดต mtime)
3. **extract:** JS/TS ด้วย `ts.createSourceFile` (parse-only, ไม่ type-check, ไม่รันโค้ด); Python ด้วย `ast.parse` (ไม่ import ไม่ execute); HTML ดึง `<script>` inline มา parse (คงเลขบรรทัดเดิม) และ `<script src>` เป็น import
4. **store:** เขียน `files / symbols / imports / exports / calls` ต่อไฟล์ (ลบของเดิมก่อน)
5. **resolve:** ถ้ามีไฟล์เปลี่ยน/เพิ่ม/ลบ คำนวณ `edges` ทั้งกราฟใหม่ในหน่วยความจำ (ถูกพอสำหรับโปรเจกต์ระดับพันไฟล์; ไม่เปลี่ยน = ข้าม)

### 3.2 สิ่งที่ extractor จับ
- **JS/TS:** `function`, `class` (+`extends`), method/getter/setter/constructor, `const f = () => …`/`function(){}`, object literal ที่มี method (`api.foo`), `X.prototype.m = fn`, `window.f = fn`, `module.exports = {…}`/`exports.x = …`, `export default`, `export {a as b}`, `export … from`, `import` ทุกแบบ, `require()` (รวม destructuring), `import()`, call/`new`/JSX component; IIFE ถือว่าอยู่ระดับเดียวกับ module (สคริปต์ browser)
- **Python:** `def`/`async def`/`class`/method, `import`, `from … import` (รวม relative), call (`f()`, `a.b()`, `self.m()`, `Class().m()`)
- ฟังก์ชันซ้อนใน function ไม่เป็น symbol แยก (calls ถูกนับให้ตัวหุ้ม)

### 3.3 Resolver (ลำดับการจับคู่ call)
| ลำดับ | กรณี | reason | confidence |
|---|---|---|---|
| 1 | เรียกชื่อเปล่า มี symbol top-level ชื่อเดียวกันในไฟล์เดียวกัน | `same-file` | 0.95 |
| 2 | ชื่อมาจาก import ที่ resolve ไฟล์ได้ (ตาม re-export ได้ ≤ 6 ชั้น) | `import` | 0.95 (× conf ของ export) |
| 3 | `ns.fn()` โดย `ns` เป็น namespace import / `import mod` | `namespace` | 0.95 |
| 4 | `this/self/cls.m()`, `super.m()` (เดินตาม `extends`) | `this-method` / `super-method` | 0.9 |
| 5 | `new X().m()` / `X().m()` / `Class.m()` / instance ของ class ที่ import | `new-instance-method` ฯลฯ | 0.6–0.9 |
| 6 | ชื่อเปล่า ไม่มีใน scope แต่ชื่อ function/class ไม่ซ้ำ **ใน "สคริปต์ browser แบบ global"** (ดูเงื่อนไขด้านล่าง) | `global-unique` | 0.5 |
| 7 | member call ชื่อ method ไม่ซ้ำทั้ง repo **ภายในภาษาตระกูลเดียวกัน** (js/html ไม่ข้ามไป py) และไม่ใช่ชื่อทั่วไปอย่าง `get/map/push` | `heuristic-method` | 0.4 |
| – | ชื่อเปล่าซ้ำหลายที่ (ในบริบทข้อ 6) / import แล้วหา export ไม่เจอ | บันทึก **unresolved** (`ambiguous` / `import-target-missing`) | 0 |
| – | อย่างอื่น (built-in, package ภายนอก, **ตัวแปร/พารามิเตอร์/ฟังก์ชันซ้อนภายใน**) | ไม่บันทึกเป็น edge (นับใน `calls` ดิบ) | – |

**Local binding (แก้หลัง Verifier รอบ 1):** extractor เก็บชื่อ binding ภายในของแต่ละ scope — พารามิเตอร์, `const/let/var` (รวม destructuring), ฟังก์ชัน/คลาสที่ประกาศซ้อนในฟังก์ชัน, `catch (e)`, ชื่อ named function expression; ระดับ module/IIFE นับเฉพาะตัวแปรที่ไม่ใช่ function/class/object-with-methods (เพราะเหล่านั้นเป็น symbol) · Python: พารามิเตอร์, ชื่อที่ถูก assign/for/with/def/class/except ภายในฟังก์ชัน (ไม่นับ `import` ซึ่งเป็น binding ระดับไฟล์) · call ที่ชื่อ (หรือหัว qualifier เช่น `row.x()`) เป็น local จะถูกทำเครื่องหมาย `calls.is_local=1` และ resolver **ข้ามทุกขั้น** (ไม่จับ same-file/import/global กับ symbol ชื่อเดียวกันที่อื่น; `this/self/super` ไม่ถือเป็น local)

**เงื่อนไขของ `global-unique`:** ใช้ได้เมื่อ (ก) ผู้เรียกเป็นไฟล์ HTML หรือ JS ที่ถูกโหลดด้วย `<script src>` และ**ไม่มี import/require เลย** (สคริปต์ global ไม่ใช่ module) และ (ข) เป้าหมายเป็น HTML หรือ JS ที่ถูกโหลดด้วย `<script src>` เช่นกัน — โค้ดแบบ module (มี import) และ Python ต้องอ้างผ่าน import ชัดเจนเท่านั้น

**หลักการ: ห้ามเดามั่ว** — ถ้าก้ำกึ่งให้เป็น unresolved; ผลที่ confidence < 0.8 แสดงเครื่องหมาย `~0.xx`

**การใช้ confidence ในการวิเคราะห์ (`--min-conf`):** `callers`/`callees` แสดงทุก edge (default `--min-conf 0` พร้อมแท็ก `~`) แต่ **`impact`, `affected` และส่วนสรุป impact/test ใน `explore` ใช้ default `--min-conf 0.8`** — กราฟ dependency ระดับไฟล์ = import edge (นับเสมอ) + call edge ข้ามไฟล์ที่ confidence ≥ ค่านี้ (ไม่นับ `global-unique` 0.5 / `heuristic-method` 0.4 จึงไม่ทำให้ `affected` คืน test เกิน); ใส่ `--min-conf 0.4` เพื่อรวม edge heuristic ทั้งหมด · `cycles` ใช้เฉพาะ import edge

**การ resolve import:** relative (`./x`, `../x`, ลองนามสกุล + `index.*` + แปลง `.js`→`.ts`), `tsconfig/jsconfig` (`baseUrl`, `paths`), `<script src>` (relative/root), Python (relative level, absolute จาก root / โฟลเดอร์ไฟล์ / `src`, `from pkg import submodule`) · package ภายนอก = external (ไม่ทำ edge) · **ยังไม่รองรับ** `package.json` `exports/imports`, workspace alias

## 4. SQLite schema (เวอร์ชัน 1)

`meta(key,value)` · `files(id,path,lang,hash,mtime_ms,size,parse_errors,is_test,error)` ·
`symbols(id,file_id,name,qname,kind,line,end_line,exported,parent_id,extends_name)` ·
`imports(id,file_id,spec,local_name,imported_name,kind,line,resolved_file_id)` · `exports(id,file_id,exported_name,local_name)` ·
`calls(id,file_id,caller_id,name,qualifier,line,is_local)` (ข้อมูลดิบ; `is_local`=1 เมื่อชื่อ/หัว qualifier เป็น binding ภายใน) ·
`edges(id,kind,src_file_id,src_symbol_id,dst_file_id,dst_symbol_id,name,line,confidence,resolved,reason)` (ผล resolve) ·
`symbols_fts` (FTS5: `name_tokens`, `qname`, `path`; ชื่อ camelCase/snake_case ถูกแตกคำให้ค้นเจอ)

เก็บ path เป็น posix สัมพัทธ์ root เสมอ · `meta.root` เก็บ root เพื่อให้ query ด้วย `--db` ได้จากทุกโฟลเดอร์ · `schema_version` ปัจจุบัน = **2** (v1 ไม่มี `calls.is_local`) ไม่ตรง → สั่งให้ `init` ใหม่

## 5. CLI contract

ที่ตั้ง index: `--db <path>` > env `LUNGGRAPH_DB` > `<root>/.lunggraph/lunggraph.db` · ตัวเลือกร่วม: `--json`, `--limit N`, `--max-lines N`, `--min-conf X`, `--no-check` (ไม่ตรวจ stale)

| คำสั่ง | พฤติกรรม | `--json` |
|---|---|---|
| `init [โฟลเดอร์]` | ลบ index เดิม + index ทั้งหมด; ถ้า DB อยู่ใน `.lunggraph/` เขียน `.lunggraph/.gitignore` = `*`; **ป้องกันการเขียนทับ:** ถ้า `--db` ชี้ไฟล์ที่มีอยู่แล้วและไม่ใช่ SQLite ของ LungGraph (ต้องมีตาราง meta/files/symbols/edges + `schema_version`) หรือชี้โฟลเดอร์ → error ไทย exit 2 โดยไม่แตะไฟล์ (ไฟล์เปล่า 0 byte และ DB ของ LungGraph เวอร์ชันเก่าถูกแทนที่ได้) | ✅ (ใช้ได้ทุกคำสั่ง) |
| `sync [--full]` | incremental ตาม hash/mtime; ไม่เปลี่ยน = `changed 0` | ✅ |
| `status` | path DB, root, เวอร์ชัน, จำนวน files/symbols/edges (resolved/unresolved), ไฟล์ parse มีปัญหา, **stale/ล่าสุด** | ✅ |
| `explore "<q>" [--limit 5] [--max-lines 120] [--snippet-lines 15]` | FTS5 + exact name → top symbols + snippet(`file:line`) + callers/callees 1 hop + สรุป impact (ตรง/อ้อม/ไฟล์/test) | ✅ |
| `node <symbol\|file>` | symbol: source + callers/callees/unresolved; ไฟล์: ข้อความมีเลขบรรทัด (`--lines a-b`) + รายการ symbol; ชื่อซ้ำ → แสดงทุกตัว, เจาะจงด้วย `file:name` | ✅ |
| `callers <symbol>` / `callees <symbol>` | รายการ `file:line` + ตัวเรียก/ตัวถูกเรียก + confidence | ✅ |
| `impact <symbol\|file> [--depth 3] [--min-conf 0.8]` | symbol: ผู้เรียกทางตรง/อ้อม + ไฟล์ + test ที่เกี่ยวข้อง; ไฟล์: dependents ตาม depth; นับเฉพาะ call edge ที่ conf ≥ `--min-conf` (default 0.8) | ✅ |
| `affected <ไฟล์...> [--stdin] [--filter <glob>] [--depth N] [--min-conf 0.8]` | พิมพ์ path ละบรรทัด (pipe ต่อได้); default = ไฟล์ test (`*.test.*`, `*.spec.*`, `test/ tests/ __tests__/ spec/`, `test_*.py`, `*_test.py`); `--filter` แทนเกณฑ์ test ด้วย glob; ผลรวมตัว seed เองถ้าเข้าเกณฑ์; **exit 1 เมื่อไม่พบไฟล์ seed ที่ระบุเลยสักไฟล์** (พบบางไฟล์ = exit 0 พร้อมเตือน stderr; พบแต่ไม่มี test = exit 0 ผลว่าง) | ✅ |
| `cycles [--level file\|symbol]` | วงจร dependency | ✅ |

**Exit code:** `0` สำเร็จ · `1` ไม่พบผล (`node`/`callers`/`callees`/`impact`/`explore` ไม่เจอเป้าหมาย, `affected` ไม่พบ seed เลย) หรือ `cycles` **พบ cycle** (ใช้เป็น CI gate ได้ เหมือน CodeGraph) · `2` ใช้ผิด / ยังไม่ `init` / schema ไม่ตรง · `3` ข้อผิดพลาดภายใน. ข้อความ error เป็นภาษาไทย เช่น `ยังไม่ได้สร้าง index — … รัน lunggraph init …`

**ขีดจำกัด output:** `--max-lines` คือ **เพดานบรรทัดรวมของ output ทั้งหมด** (รวมหัวข้อ, snippet, callers/callees, รายชื่อ symbol และบรรทัดแจ้งการตัด) · `explore` (default 120) ใส่ทีละ symbol ตามลำดับ ถ้าไม่พอจะแจ้ง "ไม่ได้แสดงอีก N symbol" (N = จำนวนที่ไม่ได้แสดงจริง) และถ้า symbol แรกยาวเกินจะแสดงบางส่วนพร้อมแจ้ง; `node` (default 80) ตัดผลรวมที่เพดานและแจ้ง; ทั้งสองคำสั่งปิด code fence (```) ที่ค้างให้เสมอ; snippet ต่อ symbol ≤ `--snippet-lines`; รายการ callers/callees ถูกตัดด้วย `--limit` และบอก "… อีก N รายการ" · `--json` ไม่ถูกตัดตาม `--max-lines`

**stale:** คำสั่ง query เทียบ size/mtime ของไฟล์จริงกับ DB แล้วเตือน `⚠ index อาจเก่า` (ไม่แก้ DB เอง)

## 6. Privacy / Security

- index เก็บในเครื่องเท่านั้น ไม่ส่งข้อมูลออกเครือข่าย ไม่มี telemetry
- `.lunggraph/` ถูก ignore เสมอ (สร้าง `.gitignore` ภายใน) และอยู่ใน `.gitignore` ของโปรเจกต์ LungGraph; โปรเจกต์เป้าหมายที่ต้องห้ามแตะให้ใช้ `--db` ชี้ไปที่อื่น
- ไม่ index `.env*`, `*.pem`, `*.key`, `*.pfx`, `*.p12`, `id_rsa` และไฟล์ที่ชื่อมีคำว่า `secret`/`secrets`/`credential`/`credentials` ขึ้นต้นหรือคั่นด้วย `. _ -` (เช่น `secret_config.js`, `credentials_prod.js`, `my-secrets.js`, `app.credentials.js`; `secretary.js` ยังถูก index) — ตรวจชื่อไฟล์ก่อนอ่าน
- `init --db` ไม่ลบ/เขียนทับไฟล์ที่ไม่ใช่ฐานข้อมูล LungGraph (ดู §5); ไฟล์ที่ index มีเฉพาะนามสกุลโค้ดที่รองรับ
- **ไม่ execute โค้ดเป้าหมาย:** TS = parse-only; Python = `ast.parse` ด้วย `py -I` (isolated mode); ไม่ import module ของโปรเจกต์
- snippet ที่แสดงมาจากการอ่านไฟล์สดตอน query ไม่ได้เก็บซอร์สซ้ำใน DB (DB เก็บชื่อ/บรรทัด/ความสัมพันธ์ เท่านั้น)
- หมายเหตุ: ถ้าซอร์สมี secret ฝังอยู่ในไฟล์โค้ดที่ index และอยู่ในช่วง snippet ก็จะแสดงออก output — ผู้ใช้ต้องระวังเมื่อส่งต่อให้บริการภายนอก

## 7. แผน P0 → P1 → P2 และเกณฑ์ผ่าน

**P0 (เอกสารนี้):** CLI ครบ 10 คำสั่ง · extractor JS/TS/Py/HTML · resolver heuristic · ทดสอบ fixture + pi-system
เกณฑ์ผ่าน: (1) `npm test` ผ่านทั้งหมด (2) `init` บน pi-system สำเร็จ ไม่สร้างไฟล์ใน repo เป้าหมาย (3) `sync` ซ้ำ `changed 0` (4) ทุกคำสั่งมีตัวอย่างผลจริงใน `PHASE0-RESULTS.md` (5) ไม่มี edge แบบเดา (ก้ำกึ่ง = unresolved)

**P1:** MCP server (เครื่องมือ `lunggraph_explore/node/impact/affected` ตามแบบ `ascs-control`) · auto-sync (watch หรือ hook ก่อน query) · `package.json` exports/workspace · ตัวชี้วัดคุณภาพ resolve (precision จากชุดตัวอย่างที่ตรวจมือ) · รองรับ SQL/CSS-in-HTML เบื้องต้น · วัด token ที่ประหยัดได้จริงเทียบเปิดไฟล์เอง
เกณฑ์ผ่าน: ผู้ช่วย AI ใช้ผ่าน MCP ตอบคำถามโครงสร้างบน pi-system ได้โดยไม่เปิดไฟล์เต็ม · latency query < 1 วินาที

> **สถานะ P1 (23 ธ.ค. 2569): ผ่าน Verifier 3 รอบ + ต่อ OpenCode แล้ว (โปรแกรม 1.1.0)** — ทำแล้ว: MCP server stdio + 9 tools (`docs/PHASE1-MCP.md`), auto-sync ก่อน query (MCP/CLI `--auto-sync`), busy_timeout + `BEGIN IMMEDIATE` กัน DB ล็อก, วัด precision ด้วยการตรวจมือ + ปรับ `heuristic-method` ให้ต้อง "เข้าถึงได้ทาง import", วัด context เทียบ grep, วัด latency (MCP median 11–36 ms · CLI 214–492 ms · auto-sync หลังแก้ไฟล์ ~185 ms บน pi-system), ต่อ config `"lunggraph"` ใน `opencode.json` แล้วและเรียก `lunggraph_status` ผ่าน OpenCode ได้จริง — ผลทั้งหมดใน `docs/PHASE1-RESULTS.md` · **ยังไม่ทำ:** `package.json` exports/workspace, SQL/CSS-in-HTML, วัดกับ repo หลายพันไฟล์

**P2:** semantic search (embedding) เป็นตัวเลือก · ภาษาเพิ่ม (ตามความจำเป็นของโปรเจกต์) · incremental resolve (ไม่ทำใหม่ทั้งกราฟ) · export กราฟ (GraphML/Mermaid) · เปรียบเทียบ graph ระหว่าง commit
เกณฑ์ผ่าน: ลุงพีอนุมัติหลังทบทวนผล P1

## 8. การตัดสินใจที่ทำใน P0 (บันทึกไว้)
- ใช้ `node:sqlite` (built-in) ไม่ใช้ better-sqlite3 เพื่อลด dependency; dependency เดียวคือ `typescript` (devDependency ในโปรเจกต์นี้ แต่ extractor ต้องใช้ตอนรันจริง → ต้อง `npm install` ก่อนใช้)
- ผลของ `affected` รวม call edge ข้ามไฟล์ด้วย (ไม่ใช่แค่ import) เพราะสคริปต์ HTML แบบ global เรียกข้ามไฟล์โดยไม่มี import
- `cycles` default ดูเฉพาะ import edge ระดับไฟล์ (นิยามมาตรฐาน); วงจร call ระดับ symbol ต้องขอด้วย `--level symbol` (รวม mutual recursion ซึ่งอาจเป็นเรื่องปกติ)
- resolve ทำทั้งกราฟทุกครั้งที่มีการเปลี่ยน (ง่ายและถูกต้อง) — ทำ incremental ใน P2 ถ้าจำเป็น

## สถานะ P2 (อัปเดต T-003)
ทำแล้ว: ชนิดตัวแปร JS/TS/Python, SQL, package exports/workspaces, export Mermaid/GraphML/JSON, diff ระหว่าง index, perf scan. ยังไม่ทำ: semantic search (embedding), incremental resolve, CSS-in-HTML. ดู `docs/PHASE2-RESULTS.md`
