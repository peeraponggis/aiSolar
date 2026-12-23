# LungGraph Phase 0 — ผลทดสอบจริง (แก้ไขหลัง Verifier รอบ 1)

วันที่รัน: 23 ธ.ค. 2569 · laptop (Windows 11) · Node v26.5.0 · Python 3.14.5 (`py`) · TypeScript 5.9.3 · schema index = 2
ทุกตัวเลข/ผลด้านล่างคัดมาจากการรันจริงในรอบแก้ไขนี้ (ไม่แต่ง) · DB: `F:\LocalAI\lunggraph\.cache\pi-system.db` (สร้างใหม่ด้วย `--db`) — ไม่มี `.lunggraph` ใน pi-system, `git status --porcelain` ของ pi-system = 0 รายการ ก่อน/หลัง (ตรวจแล้ว)

## 0. สิ่งที่แก้ตามข้อตรวจพบของ Verifier
| # | ปัญหา | แก้ที่ | ยืนยันด้วย |
|---|---|---|---|
| 1 | edge `global-unique` ผิด (ตัวแปร/พารามิเตอร์/ฟังก์ชันซ้อนโยงข้ามไฟล์/ข้ามภาษา) + `affected`/`impact` ใช้ทุก edge ไม่กรอง conf | extractor เก็บ local binding (`calls.is_local`, schema v2); `global-unique` จำกัดเฉพาะสคริปต์ browser (html/`<script src>` ที่ไม่มี import) ภาษาเดียวกัน; heuristic ไม่ข้ามภาษา; `fileDeps`/`affected`/`impact` ใช้ import + call conf ≥ 0.8 (`--min-conf` override) | test 2 ข้อใหม่ + ผล pi-system ด้านล่าง |
| 2 | `init --db` ลบ/เขียนทับไฟล์ใดก็ได้ | `assertReplaceableDb`: ต้องเป็น SQLite ของ LungGraph (meta/files/symbols/edges + schema_version) ไม่งั้น error ไทย exit 2 ไม่แตะไฟล์ | test: ไฟล์ข้อความ / SQLite อื่น / โฟลเดอร์ |
| 3 | `explore` นับ truncated ผิด + fence ไม่ปิด | เขียนลำดับการใส่ block ใหม่ + `capOutput` | test ตรวจ (หัวข้อที่แสดง + "ไม่ได้แสดงอีก N") = จำนวนผลทั้งหมด, fence คู่, ≤ max-lines |
| 4 | `node --max-lines` ไม่จำกัดทั้ง output | cap ทั้ง output + ปรับงบ snippet (แก้โค้ดให้ตรงสเปก) | test max-lines 8/15/25 และไฟล์ 10 |
| 5 | secret filter แคบกว่าสเปก | regex ใหม่ `(^|[._-])(secrets?|credentials?)([._-]|$)` (+สเปกระบุชัด; `secretary.js` ยังเข้า) | test 6 ชื่อไฟล์ |
| 6 | `affected` exit 0 แม้ไม่พบ seed | ไม่พบ seed เลย → exit 1 (พบบางตัว/พบแต่ไม่มี test = exit 0 เดิม) | test 3 กรณี |

## 1. Unit/Integration test
คำสั่ง: `cd F:\LocalAI\lunggraph; node --test ./test/*.test.mjs` (เดิม 15 → ตอนนี้ 22 ข้อ)

```
✔ คำสั่งก่อน init: error ภาษาไทย exit 2 (303.3013ms)
✔ init สร้าง index (ไฟล์/symbol/edge) (459.9921ms)
✔ status: จำนวนและไม่ stale (295.7488ms)
✔ sync ซ้ำ: changed 0 (317.8132ms)
✔ callers/callees ข้ามไฟล์ + this-method + namespace (914.6016ms)
✔ new X().method() / class inheritance / CJS require / Python self & module (1807.5163ms)
✔ HTML: inline script เรียกฟังก์ชันจาก <script src> (334.0576ms)
✔ impact + affected (1371.5931ms)
✔ cycles: พบ cycle -> exit 1 (289.7553ms)
✔ explore: คืน snippet + callers/callees และจำกัดขนาดด้วย --max-lines (627.0281ms)
✔ node: symbol และไฟล์ (มีเลขบรรทัด) (970.3079ms)
✔ sync เมื่อแก้ไฟล์: changed 1 แล้ว resolve ใหม่; ไฟล์ใหม่/ลบ (2015.51ms)
✔ env LUNGGRAPH_DB override (327.4442ms)
✔ ไม่เก็บไฟล์ secrets (.env) และข้าม node_modules (956.1435ms)
✔ argument มีช่องว่างใน path (616.4083ms)
✔ local variable/parameter/ฟังก์ชันซ้อน ไม่ถูกโยงไปฟังก์ชันชื่อเดียวกันในไฟล์/ภาษาอื่น (global-unique ผิด) (3218.2338ms)
✔ global-unique ใช้ได้เฉพาะสคริปต์ browser (html/<script src>) และ impact/affected ตัด edge conf < 0.8 โดยดีฟอลต์ + --min-conf (2583.7062ms)
✔ init --db ชี้ไฟล์ที่ไม่ใช่ LungGraph: error ไทย exit 2 และไฟล์ต้องไม่ถูกแตะ (1407.4915ms)
✔ explore: นับ truncated ถูกต้อง, ไม่เกิน --max-lines, ปิด code fence (1638.6903ms)
✔ node --max-lines จำกัดทั้ง output (รวมรายชื่อ symbol/callers) และปิด fence (1248.3509ms)
✔ secret filter ตรงสเปก: secret_*/credentials_* /my-secrets.js ไม่ถูก index แต่ secretary.js ยังเข้า (956.7071ms)
✔ affected: ไม่พบ seed เลย -> exit 1; พบบางตัว -> exit 0; พบแต่ไม่มี test -> exit 0 (1207.4664ms)
ℹ tests 22
ℹ pass 22
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ duration_ms 23976.9679
```

## 2. รันกับ F:\enterprise\picode\pi-system (เฉพาะอ่าน)
- ไฟล์ทั้งหมดใน repo (ไม่นับ `.git`/`node_modules`): 263 · ถูก index 103 ไฟล์ (js 90, html 10, py 3) · ที่ไม่ถูก index (.js/.html 45 ไฟล์) อยู่ใต้ `dist_pages/` ซึ่งอยู่ใน `.gitignore` ของ pi-system (ตรวจรอบก่อนแล้ว; ไม่ได้เปลี่ยน)
- **ผลหลังแก้** (init ล่าสุด): ไฟล์ 103 · symbol 1077 · edge 5822 (import 175, call 5647 resolved / **0 unresolved**) · call ดิบ 16096 · ไฟล์ parse มีปัญหา 0
- **เทียบก่อนแก้ (รอบแรก):** edge 6002 (call 5742 resolved / 85 unresolved) — ส่วนต่าง 180 edge (resolved ลด 95, unresolved ลด 85) (เดิม `global-unique` 95 edge + `ambiguous` 85 รายการ [`q` 77, `ok` 8] → ตอนนี้ทั้งสองชนิด = 0 เพราะ call ชื่อ local ถูกข้าม และโค้ด module ไม่ใช้ global-unique; ไม่ได้ไล่ตรวจรายตัวว่า 95+85 เดิมผิดทั้งหมดหรือไม่)
- องค์ประกอบ call edge ที่ resolve (query ตาราง edges): same-file 3283 · import 2166 · heuristic-method 153 (conf 0.4) · this-method 44 · new-instance-method 1 · **global-unique 0** · call edge ข้ามภาษา (py↔js) **0**
- เวลา: `init` 1136 ms (wall 1494 ms) · `sync` ซ้ำ 26 ms → changed 0 · query แต่ละคำสั่ง wall ≈ 0.3–0.4 วินาที · DB 1,716,224 bytes
- **ตัวอย่างที่ Verifier ชี้ว่าผิด — ผลหลังแก้:**
  - `affected pi_boq_app/test/migrate.test.mjs` → คืนเฉพาะตัวมันเอง (เป็น test ที่ไม่มีใคร import) ไม่ใช่ test เกิน
  - `affected pi_boq_app/scripts/build_seed.py` → ว่าง exit 0 (ไม่มี test ใด import สคริปต์นี้); `callers build_seed.py:build` → 1 ราย `main` ในไฟล์เดียวกัน (เดิมมีตัวเรียกจาก server.mjs ที่เป็นพารามิเตอร์ local)
  - `affected formula.js` → 13 ไฟล์ test (เดิม 14: `crm.test.mjs` หายไปเพราะมาจาก edge `global-unique` ที่ผิดถูกตัดออก — ใส่ `--min-conf 0` ก็ยังได้ 13)

### คำสั่งที่รันจริงและผลจริง
```text
>>> node src\cli.mjs init F:\enterprise\picode\pi-system --db .cache\pi-system.db   [exit 0, wall 1267 ms]
✅ สร้าง index เสร็จ (923 ms)
root: F:\enterprise\picode\pi-system
db:   F:\LocalAI\lunggraph\.cache\pi-system.db
ไฟล์ 103 · symbol 1077 · edge 5822 (import 175, call 5647 resolved / 0 unresolved)

>>> node src\cli.mjs sync --db .cache\pi-system.db   [exit 0, wall 319 ms]
🔄 sync เสร็จ (29 ms): เพิ่ม 0 · เปลี่ยน 0 · ลบ 0 · ไม่เปลี่ยน 103
ไฟล์ 103 · symbol 1077 · edge 5822

>>> node src\cli.mjs status --db .cache\pi-system.db   [exit 0, wall 330 ms]
db:     F:\LocalAI\lunggraph\.cache\pi-system.db
root:   F:\enterprise\picode\pi-system
เวอร์ชัน: โปรแกรม 0.1.0 · index สร้างด้วย 0.1.0 · schema 2
sync ล่าสุด: 2026-12-23T06:49:30.091Z
ไฟล์ 103 (html:10 js:90 py:3) · symbol 1077 · edge 5822
  import resolved 175 · unresolved 0 · call resolved 5647 · unresolved 0 · call ดิบ 16096
ไฟล์ที่ parse มีปัญหา: 0
สถานะ: ✅ ล่าสุด (ไม่ stale)

>>> node src\cli.mjs explore round2 formula --max-lines 30 --db .cache\pi-system.db   [exit 0, wall 330 ms]
# explore "round2 formula" — พบ 5 symbol

## 1. pi_boq_app/web/js/formula.js:63-73  function round2  [match: fts-and]
```
   63| function round2(x) {
   64|   const n = Number(x);
   65|   if (!Number.isFinite(n)) return 0;
   66|   const sign = n < 0 ? -1 : 1;
   67|   let a = Math.abs(n);
   68|   a = parseFloat(a.toPrecision(15));
   69|   const shifted = Number(`${a}e+2`);
   70|   if (!Number.isFinite(shifted)) return sign * (Math.round(a * 100) / 100);  // เผื่อค่าที่เขียนเป็น 1e-7
   71|   const back = Number(`${Math.round(shifted)}e-2`);
   72|   return sign * (Number.isFinite(back) ? back : Math.round(shifted) / 100);
   73| }
```
callers (58):
  pi_boq_app/test/doc.test.mjs:68  <module>
  pi_boq_app/test/doc.test.mjs:123  <module>
  pi_boq_app/test/doc.test.mjs:124  <module>
  pi_boq_app/test/doc.test.mjs:139  <module>
  pi_boq_app/test/doc.test.mjs:141  <module>
  … อีก 53 รายการ (เพิ่ม --limit)
callees (0):
  -
impact: ผู้เรียกตรง 58 · ทางอ้อม(≤3) 43 symbol · 21 ไฟล์ · test ที่เกี่ยวข้อง 13
… ตัดผลตาม --max-lines 30: ไม่ได้แสดงอีก 4 symbol — ใช้ `node <ชื่อ>` หรือเพิ่ม --max-lines

>>> node src\cli.mjs node pi_boq_app/web/js/formula.js:round2 --max-lines 14 --db .cache\pi-system.db   [exit 0, wall 411 ms]
# pi_boq_app/web/js/formula.js:63-73  function round2
```
   63| function round2(x) {
   64|   const n = Number(x);
   65|   if (!Number.isFinite(n)) return 0;
      … ตัด (ใช้ --max-lines หรือ node ไฟล์ --lines)
```
callers (58):
  pi_boq_app/test/doc.test.mjs:68  <module>
  pi_boq_app/test/doc.test.mjs:123  <module>
  pi_boq_app/test/doc.test.mjs:124  <module>
  pi_boq_app/test/doc.test.mjs:139  <module>
… ตัดผลตาม --max-lines 14 (เหลืออีก 14 บรรทัด) — เพิ่ม --max-lines หรือใช้ --json

>>> node src\cli.mjs callers pi_boq_app/web/js/formula.js:round2 --limit 5 --db .cache\pi-system.db   [exit 0, wall 312 ms]
callers ของ pi_boq_app/web/js/formula.js:round2: 58
  pi_boq_app/test/doc.test.mjs:68  <module>
  pi_boq_app/test/doc.test.mjs:123  <module>
  pi_boq_app/test/doc.test.mjs:124  <module>
  pi_boq_app/test/doc.test.mjs:139  <module>
  pi_boq_app/test/doc.test.mjs:141  <module>
  … อีก 53 รายการ (เพิ่ม --limit)

>>> node src\cli.mjs callees pi_crm_erp/web/js/pi-core.js:getClient --db .cache\pi-system.db   [exit 0, wall 311 ms]
callees ของ pi_crm_erp/web/js/pi-core.js:getClient: 1
  pi_crm_erp/web/js/pi-core.js:164  offlineClient  (เรียกที่บรรทัด 210)

>>> node src\cli.mjs impact pi_boq_app/web/js/formula.js --depth 2 --limit 8 --db .cache\pi-system.db   [exit 0, wall 369 ms]
impact ของไฟล์ pi_boq_app/web/js/formula.js (depth ≤ 2): ไฟล์ที่ได้รับผลกระทบ 18 (test 9)
  d1  pi_boq_app/test/doc.test.mjs  [test]
  d1  pi_boq_app/test/formula.test.mjs  [test]
  d1  pi_boq_app/test/pricing.test.mjs  [test]
  d1  pi_boq_app/test/reuse.test.mjs  [test]
  d1  pi_boq_app/web/js/app.js
  d1  pi_boq_app/web/js/boq-import.js
  d1  pi_boq_app/web/js/doc.js
  d1  pi_boq_app/web/js/importer.js
  … อีก 10 รายการ (เพิ่ม --limit)

>>> node src\cli.mjs impact pi_boq_app/web/js/formula.js:round2 --depth 2 --limit 6 --db .cache\pi-system.db   [exit 0, wall 314 ms]
impact ของ pi_boq_app/web/js/formula.js:round2 (depth ≤ 2): symbol 24 · module-level 9 · 17 ไฟล์ · test ที่เกี่ยวข้อง 13
  d1  pi_boq_app/web/js/boq-import.js:195  nearOf
  d1  pi_boq_app/web/js/boq-import.js:206  analyzeBoq
  d1  pi_boq_app/web/js/doc.js:69  bahtText
  d1  pi_boq_app/web/js/doc.js:94  buildDoc
  d1  pi_boq_app/web/js/importer.js:107  analyze
  d1  pi_boq_app/web/js/pricing.js:29  computeRow
  … อีก 18 รายการ (เพิ่ม --limit)
เรียกจากระดับ module:
  d1  pi_boq_app/test/doc.test.mjs
  d1  pi_boq_app/test/formula.test.mjs
  d1  pi_boq_app/test/pricing.test.mjs
  d1  pi_boq_app/web/js/formula.js
  d2  pi_boq_app/test/boq-import.test.mjs
  d2  pi_boq_app/test/settings.test.mjs
  d2  pi_boq_app/test/importer.test.mjs
  d2  pi_boq_app/test/migrate.test.mjs
  d2  pi_crm_erp/test/erp.test.mjs
test (ผ่าน import):
  pi_boq_app/test/doc.test.mjs
  pi_boq_app/test/formula.test.mjs
  pi_boq_app/test/pricing.test.mjs
  pi_boq_app/test/reuse.test.mjs
  pi_boq_app/test/boq-import.test.mjs
  pi_boq_app/test/importer.test.mjs
  pi_boq_app/test/migrate.test.mjs
  pi_boq_app/test/settings.test.mjs
  pi_crm_erp/test/erp.test.mjs
  pi-control/test/server.test.mjs
  pi_boq_app/test/sync.test.mjs
  pi_crm_erp/test/assistant-write.test.mjs
  pi_crm_erp/test/assistant.test.mjs

>>> node src\cli.mjs affected pi_boq_app/web/js/formula.js --db .cache\pi-system.db   [exit 0, wall 336 ms]
pi_boq_app/test/doc.test.mjs
pi_boq_app/test/formula.test.mjs
pi_boq_app/test/pricing.test.mjs
pi_boq_app/test/reuse.test.mjs
pi_boq_app/test/boq-import.test.mjs
pi_boq_app/test/importer.test.mjs
pi_boq_app/test/migrate.test.mjs
pi_boq_app/test/settings.test.mjs
pi_crm_erp/test/erp.test.mjs
pi-control/test/server.test.mjs
pi_boq_app/test/sync.test.mjs
pi_crm_erp/test/assistant-write.test.mjs
pi_crm_erp/test/assistant.test.mjs

>>> node src\cli.mjs affected pi_boq_app/test/migrate.test.mjs --db .cache\pi-system.db   [exit 0, wall 314 ms]
pi_boq_app/test/migrate.test.mjs

>>> node src\cli.mjs affected pi_boq_app/scripts/build_seed.py --db .cache\pi-system.db   [exit 0, wall 320 ms]


>>> node src\cli.mjs callers pi_boq_app/scripts/build_seed.py:build --db .cache\pi-system.db   [exit 0, wall 298 ms]
callers ของ pi_boq_app/scripts/build_seed.py:build: 1
  pi_boq_app/scripts/build_seed.py:337  main

>>> node src\cli.mjs cycles --db .cache\pi-system.db   [exit 0, wall 307 ms]
ไม่พบ cycle [file]

>>> node src\cli.mjs cycles --level symbol --db .cache\pi-system.db   [exit 1, wall 370 ms]
พบวงจร (cycle) 6 กลุ่ม [symbol]:
  #1 (2 รายการ)
    - pi_boq_app/web/js/app.js:465 removeLine
    - pi_boq_app/web/js/app.js:470 renderBoq
  #2 (6 รายการ)
    - pi_boq_app/web/js/app.js:278 goto
    - pi_boq_app/web/js/app.js:399 renderMaster
    - pi_boq_app/web/js/app.js:439 addProductById
    - pi_boq_app/web/js/app.js:734 renderProjects
    - pi_boq_app/web/js/app.js:811 removeProject
    - pi_boq_app/web/js/app.js:845 openProject
  #3 (2 รายการ)
    - pi_crm_erp/projects_plan/Solar_Siteflow_Pro_V5.21.html:1596 renderCharts
    - pi_crm_erp/projects_plan/Solar_Siteflow_Pro_V5.21.html:2175 switchView
  #4 (4 รายการ)
    - pi_crm_erp/web/js/app.js:1614 spotlightStep
    - pi_crm_erp/web/js/app.js:1639 setupHelp
    - pi_crm_erp/web/js/app.js:1882 abortDemo
    - pi_crm_erp/web/js/app.js:293 show
  #5 (5 รายการ)
    - pi_crm_erp/web/js/app.js:1020 doMove
    - pi_crm_erp/web/js/app.js:1103 offerCreateProject
    - pi_crm_erp/web/js/app.js:330 loadOpps
    - pi_crm_erp/web/js/app.js:789 renderPipeline
    - pi_crm_erp/web/js/app.js:993 wireDragDrop
  #6 (2 รายการ)
    - pi_crm_erp/web/js/siteflow-app.js:1325 switchView
    - pi_crm_erp/web/js/siteflow-app.js:746 renderCharts

>>> node src\cli.mjs affected nope/missing.js --db .cache\pi-system.db   [exit 1, wall 364 ms]
node.exe : ⚠ ไม่พบในดัชนี: nope/missing.js
At line:2 char:55
+ ... { $t=Measure-Command { $script:o = & node src/cli.mjs @a 2>&1 | Out-S ...
+                                        ~~~~~~~~~~~~~~~~~~~~~~~~~~
    + CategoryInfo          : NotSpecified: (⚠ ไม่พบในดัชนี: nope/missing.js:String) [], RemoteException
    + FullyQualifiedErrorId : NativeCommandError
 
ไม่พบไฟล์ที่ระบุในดัชนีเลย — ตรวจ path หรือรัน `lunggraph sync`

>>> node src\cli.mjs node nothing_here_xyz --db .cache\pi-system.db   [exit 1, wall 322 ms]
ไม่พบ symbol หรือไฟล์ชื่อ "nothing_here_xyz" — ลอง `explore "nothing_here_xyz"`

>>> node src\cli.mjs status --db F:\LocalAI\lunggraph\.cache\missing.db   [exit 2, wall 308 ms]
node.exe : ยังไม่ได้สร้าง index — ไม่พบฐานข้อมูลที่ F:\LocalAI\lunggraph\.cache\missing.db
At line:2 char:55
+ ... { $t=Measure-Command { $script:o = & node src/cli.mjs @a 2>&1 | Out-S ...
+                                        ~~~~~~~~~~~~~~~~~~~~~~~~~~
    + CategoryInfo          : NotSpecified: (ยังไม่ได้สร้าง ...ache\missing.db:String) [], RemoteException
    + FullyQualifiedErrorId : NativeCommandError
 
รัน `lunggraph init [โฟลเดอร์โปรเจกต์]` ก่อน (หรือระบุ --db <path>)
```

## 3. ข้อสังเกต/ข้อจำกัดที่ยังเหลือ (ตรงไปตรงมา)
- ไม่ได้วัด precision ของ `heuristic-method` 153 edge (conf 0.4) — ตอนนี้ไม่ถูกนับใน `affected`/`impact` โดยดีฟอลต์ แต่ยังแสดงใน `callers`/`callees` พร้อมแท็ก `~0.40` (เก็บเป็นงาน P1)
- `global-unique` ผ่านการทดสอบเฉพาะ fixture/test ใหม่ (html + `<script src>`); pi-system ไม่มี edge ชนิดนี้เหลือ (หน้าเว็บของ pi-system ใช้ ES module + import) จึงยังไม่มีตัวอย่างจริงในโปรเจกต์
- local-binding ระดับ module เก็บเฉพาะตัวแปรที่ไม่ใช่ function/class/object; `var` ที่ hoist ข้าม block หรือ `with`/`eval` ไม่ได้จำลองเต็ม; Python ไม่จำลอง `global`/`nonlocal`
- ไม่ได้ทดสอบ TypeScript/tsconfig `paths` กับโปรเจกต์จริง (pi-system ไม่มี .ts/tsconfig — ตรวจแล้ว); Python ใน pi-system มีเพียง 3 ไฟล์
- ไม่ได้วัดการประหยัด token · ไม่ได้ทำ MCP/auto-sync/embedding

## 4. การจัดการไฟล์
- ลบไฟล์ชั่วคราวของรอบนี้แล้ว (`.cache\fresh.txt`, `testout.txt`, `q.mjs`, `compose.mjs`); test สร้างโฟลเดอร์ temp ของระบบและลบเองหลังจบ
- **เก็บ** `.cache\pi-system.db` เป็นหลักฐาน (ถูก ignore ด้วย `.gitignore`); สร้างใหม่ได้ด้วย `node src\cli.mjs init F:\enterprise\picode\pi-system --db F:\LocalAI\lunggraph\.cache\pi-system.db`
- การแก้ไฟล์ทำด้วยเครื่องมือ edit (UTF-8) — ตรวจแล้วไม่มีอักขระเพี้ยน (`U+FFFD`/mojibake) ในไฟล์ src/test/docs
