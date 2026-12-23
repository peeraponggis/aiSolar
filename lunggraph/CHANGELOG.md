# Change Log — lunggraph

## [1.0.0] - 2026-12-23 — โดย ลุงพี

- Phase 0: Code Knowledge Graph CLI สำหรับทีมลุงพี — คำสั่ง `init`, `sync`, `status`, `explore`, `node`, `callers`, `callees`, `impact`, `affected`, `cycles`
- Extractors: JS/TS/JSX/TSX (TypeScript Compiler API parse-only), Python (`ast` ผ่าน `py -I`), `<script>` ใน HTML
- Storage: SQLite `node:sqlite` + FTS5, schema 2, incremental sync ตาม hash/mtime
- Resolver แบบมี confidence 0.4–0.95; local binding/parameter ไม่ถูกโยงข้ามไฟล์/ข้ามภาษา; `affected`/`impact` ใช้ import + call conf ≥ 0.8 โดย default (`--min-conf` override ได้)
- Privacy: index local เท่านั้น, ไม่ execute โค้ดเป้าหมาย, ข้ามไฟล์ secret, ไม่มี telemetry
- ตรวจรับ: test 22/22 ผ่าน · รันจริงบน `F:\enterprise\picode\pi-system` 103 ไฟล์ / 1,077 symbol / 5,822 edge · Verifier แยก session ผ่าน 2 รอบ
- เอกสาร: `README.md`, `docs\PHASE0-SPEC.md`, `docs\PHASE0-RESULTS.md`
