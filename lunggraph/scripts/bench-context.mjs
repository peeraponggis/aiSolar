#!/usr/bin/env node
// วัดขนาด output/บริบท: LungGraph (ผ่าน MCP tool defaults จริง) เทียบกับวิธี grep + อ่านไฟล์แบบเดิม — นับ bytes/lines/chars จริง
// ใช้: node scripts/bench-context.mjs --db <index.db> [--out result.json]
//
// นิยาม baseline (ทำด้วยโค้ดในสคริปต์นี้ เปิดเผยทั้งหมด):
//   grep       = ค้นแบบ word-match (-w) ทุกไฟล์ที่อยู่ใน index (ไม่รวม dist_pages/node_modules => เป็นคุณต่อฝั่ง baseline) พิมพ์ "path:line:text"
//   low        = ผล grep + (ถ้าคำถามต้องดู body) เนื้อหาไฟล์ที่นิยาม symbol ทั้งไฟล์  (agent ที่ฉลาดและเปิดน้อยที่สุด)
//   high       = ผล grep + เนื้อหาเต็มของ "ทุกไฟล์ที่มี hit" (agent ที่เปิดทุกไฟล์ที่เจอ)
//   transitive = (คำถามแบบ affected) grep หาไฟล์ที่ import ไฟล์เป้าหมายซ้ำเป็นชั้น ๆ สูงสุด 4 ชั้น แล้วนับ grep + เนื้อหาไฟล์ที่เจอ
// token โดยประมาณ = ตัวอักษร / 4 (สมมติฐานหยาบ; ไม่ใช่ token ที่ถูกเรียกเก็บจริง ใช้เทียบอัตราส่วนเท่านั้น)
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { createServer } from '../src/mcp.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const get = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const DB = path.resolve(get('--db', path.join(HERE, '..', '.cache', 'p1-pi.db')));
const db = new DatabaseSync(DB); // เปิดแบบอ่าน-เขียน (ไม่เขียนข้อมูล) เพื่อให้ db.close() checkpoint/ลบ -shm/-wal ได้ (readOnly ลบไฟล์ไม่ได้)
const ROOT = db.prepare("SELECT value FROM meta WHERE key='root'").get().value;
const FILES = db.prepare('SELECT path FROM files ORDER BY path').all().map((r) => r.path);
const content = new Map(FILES.map((f) => [f, fs.readFileSync(path.join(ROOT, f), 'utf8')]));
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function grep(re) {
  const hits = [];
  for (const f of FILES) {
    const lines = content.get(f).split(/\r?\n/);
    lines.forEach((l, i) => { if (re.test(l)) hits.push({ f, line: i + 1, text: l }); });
  }
  return hits;
}
// เพดานความยาวต่อบรรทัดของผล grep (เหมือน rg -M / เครื่องมือค้นของ agent ที่ตัดบรรทัดยาว) — บรรทัด HTML/minified ยาวเป็นพัน ๆ ตัวอักษรทำให้ baseline พองเกินจริง
const LINE_CAP = 240;
const grepText = (hits, cap = Infinity) => hits.map((h) => `${h.f}:${h.line}:${h.text.length > cap ? h.text.slice(0, cap) + '…' : h.text}`).join('\n');
const fileText = (files) => [...new Set(files)].map((f) => content.get(f)).join('\n');
const defFiles = (name) => db.prepare('SELECT DISTINCT f.path p FROM symbols s JOIN files f ON f.id=s.file_id WHERE s.name=?').all(name).map((r) => r.p);

const server = createServer({ db: DB, autoSync: false, log: () => {} });
const lg = (tool, a) => { const r = server.callTool(tool, a).result; if (r.isError) throw new Error(r.content[0].text); return r.content[0].text; };

const wordRe = (w) => new RegExp(`\\b${esc(w)}\\b`);
function transitiveGrep(targetFile, levels = 4) {
  // หาไฟล์ที่อ้างถึงชื่อไฟล์ (ไม่รวมนามสกุล) เป็นชั้น ๆ — เหมือนที่คนทำมือด้วย grep "formula" แล้วไล่ต่อ
  const seen = new Set([targetFile]); let frontier = [targetFile]; const hits = []; const hitFiles = new Set();
  for (let lv = 0; lv < levels && frontier.length; lv++) {
    const next = [];
    for (const f of frontier) {
      const stem = path.posix.basename(f).replace(/\.[^.]+$/, '');
      const re = new RegExp(`(from|require\\(|import\\(|src=)\\s*['"][^'"]*\\b${esc(stem)}(\\.\\w+)?['"]`);
      for (const h of grep(re)) { hits.push(h); hitFiles.add(h.f); if (!seen.has(h.f)) { seen.add(h.f); next.push(h.f); } }
    }
    frontier = next;
  }
  return { hits, files: [...hitFiles] };
}

const Q = [];
function add(id, question, lgCalls, base, mustContain) { Q.push({ id, question, lgCalls, base, mustContain }); }

add('Q1', 'round2 อยู่ที่ไหน ใครเรียกบ้าง', [['lunggraph_explore', { query: 'round2' }]],
  () => { const h = grep(wordRe('round2')); return { hits: h, defs: defFiles('round2') }; }, ['formula.js', 'pi-core.js']);
add('Q2', 'computeRow ทำอะไร และเรียกฟังก์ชันอะไรต่อ', [['lunggraph_node', { target: 'computeRow' }]],
  () => ({ hits: grep(wordRe('computeRow')), defs: defFiles('computeRow') }), ['computeRow', 'callees']);
add('Q3', 'แก้ pi_boq_app/web/js/formula.js แล้วต้องรัน test ไหน', [['lunggraph_affected', { files: ['pi_boq_app/web/js/formula.js'] }]],
  () => { const t = transitiveGrep('pi_boq_app/web/js/formula.js'); return { hits: t.hits, defs: [], extraFiles: t.files }; }, ['pi_boq_app/test/formula.test.mjs']);
add('Q4', 'แก้ pickWonQuote กระทบอะไร (ผู้เรียกทางตรง/อ้อม + test)', [['lunggraph_impact', { target: 'pickWonQuote' }]],
  () => ({ hits: grep(wordRe('pickWonQuote')), defs: defFiles('pickWonQuote') }), ['crm.js']);
add('Q5', 'getClient ใน pi-core.js เรียกอะไรบ้าง', [['lunggraph_callees', { symbol: 'pi_crm_erp/web/js/pi-core.js:getClient' }]],
  () => ({ hits: grep(wordRe('getClient')), defs: ['pi_crm_erp/web/js/pi-core.js'] }), ['offlineClient']);
add('Q6', 'hMoveOpportunity (pi-control) เรียกอะไรบ้าง', [['lunggraph_node', { target: 'hMoveOpportunity' }]],
  () => ({ hits: grep(wordRe('hMoveOpportunity')), defs: defFiles('hMoveOpportunity') }), ['stageLabel']);
add('Q7', 'esc (pi-core.js) ถูกเรียกจากที่ไหนบ้าง', [['lunggraph_callers', { symbol: 'pi_crm_erp/web/js/pi-core.js:esc', limit: 30 }]],
  () => ({ hits: grep(wordRe('esc')), defs: [] }), ['callers', 'pi_crm_erp/web/js/app.js']);
add('Q8', 'SyncEngine.flush ใครเรียก', [['lunggraph_callers', { symbol: 'SyncEngine.flush' }]],
  () => ({ hits: grep(wordRe('flush')), defs: defFiles('flush') }), ['SyncEngine.saveProject']);
add('Q9', 'มี dependency วนกัน (import cycle) ไหม', [['lunggraph_cycles', {}]],
  () => ({ hits: [], defs: [], na: 'grep ตอบไม่ได้ตรง ๆ (ต้องสร้างกราฟเอง)' }), ['ไม่พบ cycle']);

const chars = (s) => s.length; const lines = (s) => (s ? s.split('\n').length : 0);
const rows = [];
for (const q of Q) {
  const lgOut = q.lgCalls.map(([t, a]) => lg(t, a)).join('\n');
  const b = q.base();
  const grepOut = grepText(b.hits, LINE_CAP); const grepRaw = grepText(b.hits);
  const hitFiles = [...new Set([...b.hits.map((h) => h.f), ...(b.extraFiles ?? [])])];
  const low = grepOut + '\n' + fileText(b.defs ?? []);
  const high = grepOut + '\n' + fileText(hitFiles);
  const lowRaw = grepRaw + '\n' + fileText(b.defs ?? []); const highRaw = grepRaw + '\n' + fileText(hitFiles);
  const ok = q.mustContain.every((m) => lgOut.includes(m));
  rows.push({
    id: q.id, question: q.question, lgCalls: q.lgCalls.map(([t, a]) => `${t} ${JSON.stringify(a)}`),
    lg: { chars: chars(lgOut), lines: lines(lgOut), estTokens: Math.ceil(chars(lgOut) / 4) },
    grepOnly: b.na ? null : { chars: chars(grepOut), lines: b.hits.length, hitFiles: hitFiles.length },
    baselineLow: b.na ? null : { chars: chars(low), lines: lines(low), estTokens: Math.ceil(chars(low) / 4) },
    baselineHigh: b.na ? null : { chars: chars(high), lines: lines(high), estTokens: Math.ceil(chars(high) / 4) },
    uncapped: b.na ? null : { grepChars: chars(grepRaw), lowChars: chars(lowRaw), highChars: chars(highRaw), longestGrepLine: b.hits.reduce((m, h) => Math.max(m, h.text.length), 0) },
    ratioVsLow: b.na ? null : +(chars(low) / chars(lgOut)).toFixed(1),
    ratioVsHigh: b.na ? null : +(chars(high) / chars(lgOut)).toFixed(1),
    lgContainsKeyFacts: ok, note: b.na ?? null,
  });
}
db.close();
const comparable = rows.filter((r) => r.baselineLow);
const agg = (rs) => {
  const lgChars = rs.reduce((a, r) => a + r.lg.chars, 0);
  const o = {
    questions: rs.length, lgChars,
    lowChars: rs.reduce((a, r) => a + r.baselineLow.chars, 0), highChars: rs.reduce((a, r) => a + r.baselineHigh.chars, 0),
    lowCharsUncapped: rs.reduce((a, r) => a + r.uncapped.lowChars, 0), highCharsUncapped: rs.reduce((a, r) => a + r.uncapped.highChars, 0),
  };
  o.ratioLow = +(o.lowChars / lgChars).toFixed(1); o.ratioHigh = +(o.highChars / lgChars).toFixed(1);
  o.ratioLowUncapped = +(o.lowCharsUncapped / lgChars).toFixed(1); o.ratioHighUncapped = +(o.highCharsUncapped / lgChars).toFixed(1);
  return o;
};
// รายงานทั้งแบบมี Q7 และไม่มี Q7 คู่กัน (Q7 = helper ที่ถูกเรียกมากและมีบรรทัด HTML ยาว) — ไม่ซ่อนข้อใด
const total = { lineCapChars: LINE_CAP, all: agg(comparable), withoutQ7: agg(comparable.filter((r) => r.id !== 'Q7')) };
const result = { db: DB, root: ROOT, indexedFiles: FILES.length, assumption: `estTokens = chars/4 (หยาบ ไม่ใช่ token ที่เรียกเก็บจริง); baseline ค้นเฉพาะไฟล์ที่ index (ไม่รวม dist_pages) จึงเป็นคุณต่อ baseline; ผล grep ตัดบรรทัดละไม่เกิน ${LINE_CAP} ตัวอักษร (ค่าไม่ตัดอยู่ใน uncapped/*Uncapped)`, rows, total };
if (get('--out')) fs.writeFileSync(get('--out'), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
