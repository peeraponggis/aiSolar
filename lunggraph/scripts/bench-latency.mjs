#!/usr/bin/env node
// วัด latency จริงของ MCP tools (stdio client -> server) + CLI ต่อโปรเซส + auto-sync หลังไฟล์เปลี่ยน
// ใช้: node scripts/bench-latency.mjs --db <index.db> --root <โปรเจกต์ที่ index ไว้> [--runs 7] [--change-bench]
// --change-bench: คัดลอกซอร์สโปรเจกต์ไป .cache\bench-copy (ไม่แตะต้นฉบับ) แก้ 1 ไฟล์ แล้ววัดเวลา auto-sync; ลบสำเนาเมื่อจบ
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
const MCP = path.join(ROOT, 'src', 'mcp.mjs');
const CLI = path.join(ROOT, 'src', 'cli.mjs');
const args = process.argv.slice(2);
const get = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const DB = path.resolve(get('--db', path.join(ROOT, '.cache', 'p1-pi.db')));
const PROJECT = get('--root', 'F:\\enterprise\\picode\\pi-system');
const RUNS = Number(get('--runs', 7));

class Client {
  constructor(a) {
    this.p = spawn(process.execPath, [MCP, ...a], { stdio: ['pipe', 'pipe', 'pipe'] });
    this.buf = ''; this.pending = new Map(); this.id = 1;
    this.p.stdout.setEncoding('utf8');
    this.p.stdout.on('data', (d) => {
      this.buf += d; let i;
      while ((i = this.buf.indexOf('\n')) >= 0) { const l = this.buf.slice(0, i); this.buf = this.buf.slice(i + 1); if (l.trim()) { const m = JSON.parse(l); this.pending.get(m.id)?.(m); } }
    });
    this.p.stderr.resume();
  }
  req(method, params) {
    const id = this.id++;
    return new Promise((res) => { this.pending.set(id, res); this.p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); });
  }
  async call(name, a) { const t0 = performance.now(); const r = await this.req('tools/call', { name, arguments: a }); return { ms: performance.now() - t0, r }; }
  async close() { const c = new Promise((r) => this.p.on('close', r)); this.p.stdin.end(); await c; }
}

const CASES = [
  ['status', 'lunggraph_status', {}, ['status']],
  ['explore "round2 formula"', 'lunggraph_explore', { query: 'round2 formula' }, ['explore', 'round2 formula']],
  ['explore "pick won quote"', 'lunggraph_explore', { query: 'pick won quote' }, ['explore', 'pick won quote']],
  ['node computeRow', 'lunggraph_node', { target: 'computeRow' }, ['node', 'computeRow']],
  ['callers round2', 'lunggraph_callers', { symbol: 'pi_boq_app/web/js/formula.js:round2' }, ['callers', 'pi_boq_app/web/js/formula.js:round2']],
  ['callees getClient', 'lunggraph_callees', { symbol: 'pi_crm_erp/web/js/pi-core.js:getClient' }, ['callees', 'pi_crm_erp/web/js/pi-core.js:getClient']],
  ['impact formula.js (file)', 'lunggraph_impact', { target: 'pi_boq_app/web/js/formula.js' }, ['impact', 'pi_boq_app/web/js/formula.js']],
  ['impact round2 (symbol)', 'lunggraph_impact', { target: 'pi_boq_app/web/js/formula.js:round2' }, ['impact', 'pi_boq_app/web/js/formula.js:round2']],
  ['affected formula.js', 'lunggraph_affected', { files: ['pi_boq_app/web/js/formula.js'] }, ['affected', 'pi_boq_app/web/js/formula.js']],
  ['cycles', 'lunggraph_cycles', {}, ['cycles']],
];
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const f1 = (x) => Math.round(x * 10) / 10;

const out = { db: DB, runs: RUNS, node: process.version, mcp: [], cli: [] };

// ---- MCP (server เดียวต่อเนื่อง, auto-sync เปิด, ไฟล์ไม่เปลี่ยน)
const c = new Client(['--db', DB, '--root', PROJECT]);
await c.req('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'bench', version: '0' } });
for (const [label, tool, a] of CASES) {
  const times = []; let first = null; let bytes = 0; let check = [];
  for (let i = 0; i <= RUNS; i++) {
    const { ms, r } = await c.call(tool, a);
    if (i === 0) first = ms; else times.push(ms);
    bytes = Buffer.byteLength(r.result.content[0].text, 'utf8');
    if (r.result._meta?.autoSync) check.push(r.result._meta.autoSync.checkMs);
    if (r.result.isError) throw new Error(`${label}: ${r.result.content[0].text}`);
  }
  out.mcp.push({ label, firstMs: f1(first), medianMs: f1(med(times)), maxMs: f1(Math.max(...times)), autoSyncCheckMedianMs: check.length ? f1(med(check)) : null, outputBytes: bytes });
}
await c.close();

// ---- CLI ต่อโปรเจส (รวม node startup) พร้อม --auto-sync
for (const [label, , , cli] of CASES) {
  const times = [];
  for (let i = 0; i < 4; i++) {
    const t0 = performance.now();
    const r = spawnSync(process.execPath, [CLI, ...cli, '--db', DB, '--auto-sync'], { encoding: 'utf8' });
    times.push(performance.now() - t0);
    if (r.status > 1) throw new Error(`${label}: exit ${r.status} ${r.stderr}`);
  }
  out.cli.push({ label, medianMs: f1(med(times)), maxMs: f1(Math.max(...times)) });
}

// ---- auto-sync หลังไฟล์เปลี่ยน (บนสำเนา)
if (args.includes('--change-bench')) {
  const copy = path.join(ROOT, '.cache', 'bench-copy');
  fs.rmSync(copy, { recursive: true, force: true });
  fs.cpSync(PROJECT, copy, { recursive: true, filter: (s) => !/[\\/](\.git|node_modules|dist_pages)([\\/]|$)/.test(s) });
  const cdb = path.join(ROOT, '.cache', 'bench-copy.db');
  spawnSync(process.execPath, [CLI, 'init', copy, '--db', cdb], { encoding: 'utf8' });
  const c2 = new Client(['--db', cdb]);
  await c2.req('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'bench', version: '0' } });
  const base = await c2.call('lunggraph_explore', { query: 'round2' });
  const target = path.join(copy, 'pi_boq_app', 'web', 'js', 'formula.js');
  fs.appendFileSync(target, '\nexport function benchAddedFn(x) { return round2(x); }\n');
  const after1 = await c2.call('lunggraph_explore', { query: 'benchAddedFn' });
  const after2 = await c2.call('lunggraph_explore', { query: 'benchAddedFn' });
  const many = [];
  for (let i = 0; i < 5; i++) { // แก้ไฟล์ทีละไฟล์ 5 ครั้ง วัด call แรกหลังแก้
    fs.appendFileSync(target, `\nexport function benchAdded${i}(x) { return round2(x); }\n`);
    many.push((await c2.call('lunggraph_status', {})).r.result._meta.autoSync);
  }
  out.changeBench = {
    unchangedMs: f1(base.ms),
    firstCallAfterEditMs: f1(after1.ms), autoSync: after1.r.result._meta.autoSync, foundNewSymbol: /benchAddedFn/.test(after1.r.result.content[0].text),
    nextCallMs: f1(after2.ms), nextCallSynced: after2.r.result._meta.autoSync.synced,
    editThenStatus: many.map((a) => ({ synced: a.synced, checkMs: a.checkMs, syncMs: a.syncMs })),
  };
  await c2.close();
  fs.rmSync(copy, { recursive: true, force: true });
  for (const s of ['', '-wal', '-shm']) fs.rmSync(cdb + s, { force: true });
}
const outFile = get('--out', null);
if (outFile) fs.writeFileSync(outFile, JSON.stringify(out, null, 2)); else console.log(JSON.stringify(out, null, 2));
