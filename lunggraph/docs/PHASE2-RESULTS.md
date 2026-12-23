# LungGraph Phase 2 — ผลจริง (T-003)

เวอร์ชันโปรแกรม 1.2.0 (bump หลัง Verifier ผ่าน) · **schema 2 → 3** (DB เก่าต้อง `init` ใหม่) · test 48/48 ผ่าน (35 เดิม + 13 ใหม่ใน `test/p2.test.mjs` + assertion เพิ่มใน `mcp.test.mjs`)

## 1. ทำอะไรไปบ้าง
| หมวด | สิ่งที่ทำ |
|---|---|
| ชนิดตัวแปร JS/TS | JSDoc `@param/@type/@returns/@typedef`, TS annotation, `const x = new X()`, return-type (รวมฟังก์ชันที่ `return new X` ทุกทาง / `return v` ที่ `v = new X` ตัวเดียว) → resolve `x.method()` เป็นเมธอดของคลาสนั้น conf 0.75–0.85 (union 0.6 ไม่นับใน impact default) |
| Python | annotation พารามิเตอร์/ตัวแปร, `x = Cls()`, return annotation |
| SQL | `extract-sql.mjs` (table/view/function/trigger/policy/index) + edge `ref` (FK, view-from, body, policy-on, index-on, trigger, dml, alter) — ไฟล์ซ้ำสำเนา = edge `-ambiguous` conf 0.5 |
| package.json | exports/imports/workspaces, self-reference, `dist/build/lib/out → src`; `package.json/tsconfig/jsconfig` ถูก index เป็น `cfg` เพื่อ re-resolve เมื่อแก้ |
| export / diff | CLI `export --format mermaid\|graphml\|json`, `diff --old --new` (exit 1 ถ้าต่าง), MCP `lunggraph_export` (tool ที่ 10) |
| ความทนทาน | Tarjan แบบ iterative (โซ่ 200,000 โหนดผ่าน), ปิด DB ใน `finally` ทุกคำสั่ง, `.py` ที่ไม่มี Python ถูกลองใหม่รอบ sync ถัดไป (`filesPyPending`), `callUnknown` แยกสาเหตุใน `status` |
| perf | `scan.mjs` คอมไพล์ ignore-glob ล่วงหน้า: auto-sync check 3,080 ไฟล์ 270–300 → 154–167 ms |

## 2. ตัวเลขจริง (รันเอง ไม่ประมาณ)
**pi-system** (147 ไฟล์: js 90, html 10, py 3, sql 42, cfg 2): symbol 1,389 · edge 6,359 · init 1.17 s · resolveAll 128–138 ms
- call edge: same-file 3283, import 2166, local-new 84, return-type 70, this-method 44, heuristic-method 32 (P1 = 144 → ลด), new-instance-method 1
- เทียบกับ P1 (`cmp`): call edge เดิมหาย **0**, เพิ่ม 42, reason เปลี่ยน 112 (heuristic → local-new 43, → return-type 69)
- SQL ref resolved 504, external 0
- call ที่ไม่มี edge 10,416: common-method 3682 · external-package 2734 · unknown-receiver 1849 · unknown-bare 1048 · local 624 · typed-non-project 296 · new-method-missing 88 · imported-non-class 76 · ambiguous-receiver 19
- MCP latency (`docs/PHASE2-bench-latency.json`, 7 รอบ): median สูงสุด 23.1 ms, max สูงสุด 31.1 ms, first สูงสุด 31.9 ms (< 1 s); แก้ 1 ไฟล์แล้วเรียกครั้งแรก 167.9 ms (check 4 + sync 144)

**design-auto** (อ่านอย่างเดียว, 3,080 ไฟล์): symbol 23,040 · edge 155,204 · init 21 s · sync ไม่เปลี่ยน 321 ms · explore wall ~790 ms · callers ~330 ms
- edge ใหม่: py-annotation 457, local-new 307, ts-type 31, py-new 16, return-type 15 · heuristic-method 979 · jsdoc-type 0 (โปรเจกต์นี้ไม่มี JSDoc type)
- resolveAll ~3.0 s (call ดิบ 445k) → แก้ 1 ไฟล์แล้ว query แรกช้า ≈ 3 s

**synthetic 10,000 ไฟล์**: init 10.4 s · check 288–349 ms · แก้ 1 ไฟล์แล้ว auto-sync = check 295 + sync 1,906 ms · query 291 ms

## 3. Precision (ตรวจมือ, seed 20261224)
หลักฐาน: `docs/PHASE2-PRECISION-EVIDENCE.json` (ตัวอย่าง + verdict ทั้งหมด) · คำนวณด้วย `scripts/precision-sample.mjs`
- pi-system: **308 ตัวอย่าง ok 308 / wrong 0** · design-auto: **187 ตัวอย่าง (ไม่ซ้ำ 178) ok 187 / wrong 0**
- ช่วงเชื่อมั่น Wilson 95% (ขอบล่าง) — pi-system: heuristic-method 0.893 (n=32 ครบทั้งประชากร), local-new 0.956 (n=84 ครบ), return-type 0.948 (n=70 ครบ), sql-fk 0.722 (10/86), sql-body 0.796 (15/111), sql-view-from 0.676 (8/32), this-method/import/same-file 0.796 (15 จาก 44/2166/3283) · design-auto: ts-type 0.890 (31 ครบ), py-new 0.806 (16 ครบ), return-type 0.796 (15 ครบ), py-annotation 0.921 (45/457), local-new 0.912 (40/307), heuristic-method 0.912 (40/979)
- วิธี: ใช้สคริปต์ช่วยหา declaration ของ receiver แล้วอ่านบรรทัดประกาศจริง (JS/TS/Py); SQL ตรวจบรรทัดโค้ด + ไฟล์ที่นิยามเป้าหมาย; edge `-ambiguous` นับ ok เมื่อเป้าหมายเป็นนิยามจริงหนึ่งในหลายสำเนา (ตั้งใจให้ conf 0.5)
- **ข้อจำกัดของตัวเลข:** 0 wrong ไม่ใช่ precision 100% จริง — ดูขอบล่าง Wilson; รอบแรกที่ตรวจพบข้อผิดพลาดจริง 2 เรื่อง (แก้แล้ว): เลขบรรทัด SQL body ผิด (ใช้ offset ของ statement), `boq.projects` หลุดไปผูก `public.projects` (แก้ให้ fallback เฉพาะนิยามที่ไม่ระบุ schema) · ตัวอย่างบางตัวเป็นบรรทัดเดียวกันซ้ำ

## 4. ข้อจำกัด / สิ่งที่ยังไม่ได้ทำ (ระบุตรง ๆ)
- **CSS-in-HTML ไม่ได้ทำ**
- typedef alias resolve เฉพาะในไฟล์เดียวกัน (ข้าม import ไม่ได้) · container (Array/Set/Map) ไม่แมปเป็น element method
- ไม่มี incremental resolve: ~3 s บน 3k ไฟล์, ~1.9 s บน 10k สังเคราะห์ หลังแก้ 1 ไฟล์
- JSDoc กู้ได้เฉพาะที่มี `@param` จริง: `migrate.js importLegacy(sync, …)` ใน pi-system ไม่มี `@param` → edge `SyncEngine.saveProject` จาก migrate.js **ไม่ถูกกู้** (พิสูจน์บน fixture ที่มี `@param` แล้ว)
- SQL เป็น regex: dynamic SQL, ชื่อตาราง/คอลัมน์ชนกันอาจพลาด; ไฟล์ติดตั้งซ้ำหลายสำเนาให้ edge conf 0.5 หลายเป้าหมาย
- **schema v3:** DB v2 (เช่น `.cache\p1-pi.db`) ใช้กับโค้ดใหม่ไม่ได้ ต้อง `init` ใหม่ · `.cache\pi-system.db` re-init แล้ว แต่ MCP โปรเซสเก่าที่ OpenCode เปิดค้างอยู่จะพัง จนกว่าจะ restart OpenCode
- `--out` ของ export ใช้ได้เฉพาะ CLI (MCP คืนข้อความเท่านั้น)
- ไม่ได้รัน `bench-context` ซ้ำใน P2
- **หมายเหตุจาก Verifier (รอบตรวจ P2):**
  - design-auto มี **2,344 จาก 3,080 ไฟล์ (76%) เป็นสำเนาใน `.claude/worktrees/*`** — ตัวเลข perf และตัวอย่าง precision ฝั่ง design-auto (119/187) จึงถูกโค้ดซ้ำครอบงำ; ควรข้าม `.claude/worktrees` โดยค่าเริ่มต้นหรือใช้ `.lunggraphignore` (計画 P2.1)
  - `ts-type` 31 ตัวอย่างมีหลายตัวอยู่บรรทัดเดียวกัน — นับเฉพาะคู่ (บรรทัดต้นทาง, เป้าหมาย) ที่ไม่ซ้ำเหลือ 22 → Wilson ขอบล่าง 0.851 (ไม่ใช่ 0.890)
  - `diff`: คีย์ symbol ชนกันได้ (1,389 symbol นับได้ 1,388), edge รวมตามคู่ from→to (ไม่เทียบทุก call site), ข้าม schema ไม่ได้
  - `scripts\precision-sample.mjs` เดิมเปิด DB แบบ readOnly ทำให้มี `-shm`/`-wal` ค้าง — แก้เป็นเปิดอ่าน-เขียน + `db.close()` แล้ว (เหมือน `bench-context.mjs`)
  - เอกสาร `PHASE1-MCP.md` แก้ `min_conf` → `minConf` และอัปเดตจำนวนไฟล์ pi-system เป็น 147
