#!/usr/bin/env node
// วัด precision ของ call edge: สุ่มตัวอย่างแบบมี seed ต่อ reason -> พิมพ์หลักฐาน (บรรทัดโค้ดที่เรียก + ปลายทาง) ให้ตรวจมือ
// แล้วรับไฟล์ verdicts (JSON {"<id>":"ok"|"wrong"|"unsure"}) มาคำนวณ precision + ช่วงความเชื่อมั่น Wilson 95%
//   (P2) รองรับ reason ของ ref edge (sql-*) และแสดงบรรทัดประกาศตัวแปร receiver (decl) / หัว qualifier + recv_type เพื่อให้ตรวจชนิดด้วยมือได้
//   ขั้น 1 (สุ่ม):   node scripts/precision-sample.mjs --db <db> --n heuristic-method=40,this-method=15,import=15,same-file=15 --seed 20261223 --out samples.json
//   ขั้น 2 (สรุป):   node scripts/precision-sample.mjs --samples samples.json --verdicts verdicts.json
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const get = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };

function mulberry32(a) { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function wilson(k, n, z = 1.96) {
  if (!n) return [0, 0];
  const p = k / n; const d = 1 + z * z / n;
  const c = (p + z * z / (2 * n)) / d; const h = (z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))) / d;
  return [Math.max(0, c - h), Math.min(1, c + h)];
}

if (get('--samples') && get('--verdicts')) {
  const samples = JSON.parse(fs.readFileSync(get('--samples'), 'utf8'));
  const verdicts = JSON.parse(fs.readFileSync(get('--verdicts'), 'utf8'));
  const by = {};
  for (const s of samples.samples) {
    const v = verdicts[String(s.id)];
    if (!v) throw new Error(`ไม่มี verdict ของ #${s.id}`);
    const b = (by[s.reason] ??= { sample: 0, ok: 0, wrong: 0, unsure: 0, population: samples.population[s.reason] });
    b.sample++; b[v]++;
  }
  const rows = Object.entries(by).map(([reason, b]) => {
    const decided = b.ok + b.wrong; const [lo, hi] = wilson(b.ok, decided);
    return { reason, population: b.population, sample: b.sample, ok: b.ok, wrong: b.wrong, unsure: b.unsure,
      precision: decided ? +(b.ok / decided).toFixed(3) : null, wilson95: [+lo.toFixed(3), +hi.toFixed(3)],
      worstCasePrecision: +(b.ok / b.sample).toFixed(3) };
  });
  console.log(JSON.stringify(rows, null, 2));
  process.exit(0);
}

const db = new DatabaseSync(path.resolve(get('--db'))); // เปิดอ่าน-เขียน (ไม่เขียนข้อมูล) เพื่อให้ db.close() checkpoint/ลบ -shm/-wal ได้
const root = db.prepare("SELECT value FROM meta WHERE key='root'").get().value;
const seed = Number(get('--seed', 1));
const want = Object.fromEntries(get('--n', 'heuristic-method=40').split(',').map((x) => x.split('=')).map(([k, v]) => [k, Number(v)]));
const rnd = mulberry32(seed);
const cache = new Map();
const lineOf = (rel, n) => {
  if (!cache.has(rel)) { try { cache.set(rel, fs.readFileSync(path.join(root, rel), 'utf8').split(/\r?\n/)); } catch { cache.set(rel, []); } }
  return (cache.get(rel)[n - 1] ?? '').trim();
};
// หาบรรทัดประกาศตัวแปรของ receiver (const/let/var/พารามิเตอร์/def) ที่ใกล้ที่สุดก่อนบรรทัดที่เรียก — ใช้ตรวจชนิดด้วยมือ
function declOf(rel, line, name) {
  if (!name) return null;
  lineOf(rel, 1);
  const L = cache.get(rel) ?? []; const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\const samples = []; const population = {}; let id = 1;');
  const re = new RegExp(`(?:\\b(?:const|let|var)\\s+${esc}\\b|\\b${esc}\\s*=[^=]|[(,]\\s*${esc}\\s*[:,)=]|\\b${esc}\\s*:\\s*\\w)`);
  for (let i = line - 1; i >= Math.max(0, line - 400); i--) if (re.test(L[i] ?? '')) return `L${i + 1}: ${(L[i] ?? '').trim().slice(0, 170)}`;
  return null;
}
const samples = []; const population = {}; let id = 1;
for (const [reason, n] of Object.entries(want)) {
  const rows = db.prepare(`SELECT e.id eid, e.line, e.confidence, e.name, f.path src, s.qname caller, s.line caller_line, d.qname dst, d.kind dkind, d.line dline, d.end_line dend, df.path dstp
    FROM edges e JOIN files f ON f.id=e.src_file_id LEFT JOIN symbols s ON s.id=e.src_symbol_id JOIN symbols d ON d.id=e.dst_symbol_id JOIN files df ON df.id=d.file_id
    WHERE e.kind IN ('call','ref') AND e.resolved=1 AND e.reason=? ORDER BY e.id`).all(reason);
  population[reason] = rows.length;
  const idx = rows.map((_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  for (const i of idx.slice(0, n)) {
    const r = rows[i];
    const call = db.prepare('SELECT qualifier,recv_type,recv_src FROM calls WHERE file_id=(SELECT id FROM files WHERE path=?) AND line=? AND name=? LIMIT 1').get(r.src, r.line, r.name);
    samples.push({ id: id++, reason, conf: r.confidence, src: `${r.src}:${r.line}`, caller: r.caller ?? '<module>', code: lineOf(r.src, r.line).slice(0, 160),
      recv: call?.qualifier ?? null, recvType: call?.recv_type ?? null, recvSrc: call?.recv_src ?? null, decl: call ? declOf(r.src, r.line, (call.qualifier ?? '').split('.')[0]) : null,
      dst: `${r.dstp}:${r.dline}-${r.dend}`, dstQname: r.dst, dstKind: r.dkind });
  }
}
const result = { db: path.resolve(get('--db')), seed, population, samples };
if (get('--out')) fs.writeFileSync(get('--out'), JSON.stringify(result, null, 2));
for (const s of samples) console.log(`#${s.id} [${s.reason} ${s.conf}] ${s.src} (${s.caller})\n    code: ${s.code}${s.recv ? `\n    recv: ${s.recv}  type=${s.recvType ?? '-'} (${s.recvSrc ?? '-'})  decl: ${s.decl ?? '-'}` : ''}\n    -> ${s.dstKind} ${s.dstQname}  @ ${s.dst}`);
console.error(`population: ${JSON.stringify(population)}`);
db.close();
