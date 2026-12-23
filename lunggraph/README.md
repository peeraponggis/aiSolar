# LungGraph (Phase 0 prototype)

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

## อ่านผลลัพธ์
- `file:line` ใช้กระโดดไปที่โค้ด · `~0.50` = เป็น heuristic ความมั่นใจต่ำกว่า 0.8 · `<module>` = เรียกจากนอกฟังก์ชัน (เช่น test ระดับบนสุด)
- `unresolved` = เจอการเรียกที่จับคู่ไม่ได้ชัด ๆ (ชื่อซ้ำหลายที่ ฯลฯ) — ไม่เดา

## ข้อจำกัด (P0)
- ภาษา: JS/TS/MJS/CJS/JSX/TSX, Python, และ `<script>` ใน HTML เท่านั้น (SQL/CSS ไม่ index)
- ตัวแปร/พารามิเตอร์/ฟังก์ชันซ้อนภายในฟังก์ชันไม่ถูกโยงไปหา symbol ชื่อเดียวกันที่อื่น; การจับคู่ "ชื่อไม่ซ้ำทั้ง repo" (`global-unique`) ใช้เฉพาะสคริปต์ browser ที่โหลดด้วย `<script src>` และไม่มี import (โค้ด module/Python ต้อง import ชัดเจน)
- ไม่ตามตัวแปรแบบ dynamic (`obj[key]()`, `eval`, callback ที่ส่งเป็นพารามิเตอร์) · ไม่ทำ type inference จึงเรียก method ผ่านตัวแปรที่ไม่ทราบ class จะไม่ resolve (เว้นชื่อ method ไม่ซ้ำทั้ง repo → confidence 0.4)
- ฟังก์ชันที่ซ้อนอยู่ในฟังก์ชันไม่ถูกนับเป็น symbol แยก
- ยังไม่อ่าน `package.json` exports/workspace alias; package ภายนอกถือเป็น external
- ยังไม่มี MCP, auto-sync, embedding (ไว้ P1/P2) — ต้องรัน `sync` เอง (คำสั่ง query จะเตือนเมื่อ index เก่า)
- resolve คำนวณทั้งกราฟใหม่ทุกครั้งที่มีไฟล์เปลี่ยน
- ไฟล์ > 1 MB ถูกข้าม; `.env*`/คีย์/secret ไม่ถูกเก็บ; ไม่ execute โค้ดเป้าหมาย
