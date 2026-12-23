import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(HERE, '..', 'src', 'cli.mjs');
const MCP = path.join(HERE, '..', 'src', 'mcp.mjs');
const FIXTURE = path.join(HERE, 'fixtures', 'proj');

let tmp; let proj; let db;

/** MCP client แบบ stdio: ทุกบรรทัดของ stdout ต้องเป็น JSON-RPC (ถ้ามี log ปนจะ parse พัง -> test fail) */
class Client {
  constructor(args = [], env = {}, script = MCP) {
    this.proc = spawn(process.execPath, [script, ...args], { env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'pipe'] });
    this.buf = ''; this.pending = new Map(); this.nextId = 1; this.stderr = ''; this.badLines = []; this.all = [];
    this.proc.stdout.setEncoding('utf8'); this.proc.stderr.setEncoding('utf8');
    this.proc.stdout.on('data', (d) => {
      this.buf += d;
      let i;
      while ((i = this.buf.indexOf('\n')) >= 0) {
        const line = this.buf.slice(0, i); this.buf = this.buf.slice(i + 1);
        if (!line.trim()) continue;
        let m; try { m = JSON.parse(line); } catch { this.badLines.push(line); continue; }
        this.all.push(m);
        this.pending.get(m.id)?.(m);
      }
    });
    this.proc.stderr.on('data', (d) => { this.stderr += d; });
  }
  send(obj) { this.proc.stdin.write(JSON.stringify(obj) + '\n'); }
  request(method, params) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`timeout ${method}`)), 20000);
      this.pending.set(id, (m) => { clearTimeout(t); resolve(m); });
      this.send({ jsonrpc: '2.0', id, method, params });
    });
  }
  async tool(name, args) { return (await this.request('tools/call', { name, arguments: args })); }
  async init() {
    const r = await this.request('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
    this.send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    return r;
  }
  async close() { const p = new Promise((r) => this.proc.on('close', r)); this.proc.stdin.end(); await p; }
}
const text = (r) => r.result.content[0].text;

before(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lunggraph-mcp-'));
  proj = path.join(tmp, 'proj');
  fs.cpSync(FIXTURE, proj, { recursive: true });
  db = path.join(tmp, 'x.db');
});
after(() => { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });

test('MCP: ยังไม่ init -> tool คืน isError ภาษาไทย, initialize/ping/list ยังใช้ได้', async () => {
  const c = new Client(['--db', path.join(tmp, 'none.db')]);
  const init = await c.init();
  assert.equal(init.result.serverInfo.name, 'lunggraph');
  assert.equal(init.result.protocolVersion, '2025-03-26');
  assert.ok(init.result.capabilities.tools);
  assert.deepEqual((await c.request('ping')).result, {});
  const r = await c.tool('lunggraph_status', {});
  assert.equal(r.result.isError, true);
  assert.match(text(r), /ยังไม่ได้สร้าง index/);
  await c.close();
  assert.equal(c.badLines.length, 0);
});

test('MCP: ทุก tool ทำงานผ่าน stdio, stdout สะอาด, schema ครบ', async () => {
  assert.equal(spawnSync(process.execPath, [CLI, 'init', proj, '--db', db], { encoding: 'utf8' }).status, 0);
  const c = new Client(['--db', db]);
  await c.init();
  const list = (await c.request('tools/list')).result.tools;
  const names = list.map((t) => t.name);
  for (const n of ['lunggraph_explore', 'lunggraph_node', 'lunggraph_impact', 'lunggraph_affected', 'lunggraph_status', 'lunggraph_callers', 'lunggraph_callees', 'lunggraph_cycles', 'lunggraph_sync', 'lunggraph_export', 'lunggraph_projects', 'lunggraph_init']) assert.ok(names.includes(n), n);
  assert.equal(names.length, 12);
  for (const t of list) { assert.equal(t.inputSchema.type, 'object'); assert.ok(t.description.length > 20); }
  for (const t of list.filter((t) => !['lunggraph_projects', 'lunggraph_init'].includes(t.name))) assert.ok(t.inputSchema.properties.project, `project param in ${t.name}`);

  const exp = await c.tool('lunggraph_export', { target: 'src/util.js', format: 'mermaid', depth: 1, limit: 10 });
  assert.equal(exp.result.isError, false);
  assert.match(text(exp), /^graph LR/);
  assert.match(text(exp), /util\.js/);
  const expJson = JSON.parse(text(await c.tool('lunggraph_export', { target: 'main', format: 'json', limit: 5 })));
  assert.equal(expJson.level, 'symbol'); assert.ok(expJson.nodes.length <= 5 && expJson.nodes.length >= 2);
  assert.equal((await c.tool('lunggraph_export', { format: 'xml' })).result.isError, true); // enum ผิด -> error ไทย ไม่ crash
  assert.equal((await c.tool('lunggraph_export', { target: 'ไม่มีจริงเลย' })).result._meta.exitCode, 1);
  assert.match(text(await c.tool('lunggraph_status', {})), /ไฟล์ 15/);
  const ex = await c.tool('lunggraph_explore', { query: 'Service run', maxLines: 30 });
  assert.equal(ex.result.isError, false);
  assert.match(text(ex), /src\/app\.js:5/);
  assert.ok(text(ex).split('\n').length <= 30);
  assert.match(text(await c.tool('lunggraph_node', { target: 'main' })), /export function main/);
  assert.match(text(await c.tool('lunggraph_node', { target: 'src/util.js', lines: '1-3' })), /1\| export function helper/);
  assert.match(text(await c.tool('lunggraph_callers', { symbol: 'src/util.js:helper' })), /Service\.run/);
  assert.match(text(await c.tool('lunggraph_callees', { symbol: 'Service.run' })), /helper/);
  const imp = text(await c.tool('lunggraph_impact', { target: 'src/util.js:helper', depth: 3 }));
  assert.match(imp, /test\/app\.test\.js/);
  assert.match(text(await c.tool('lunggraph_affected', { files: ['src/util.js'] })), /test\/app\.test\.js/);
  const none = await c.tool('lunggraph_affected', { files: ['nope.js'] });
  assert.match(text(none), /ไม่พบไฟล์ที่ระบุในดัชนีเลย/);
  assert.equal(none.result._meta.exitCode, 1);
  assert.match(text(await c.tool('lunggraph_cycles', {})), /src\/a\.js/);
  assert.match(text(await c.tool('lunggraph_sync', {})), /ไม่เปลี่ยน/);
  await c.close();
  assert.equal(c.badLines.length, 0, `stdout มีบรรทัดที่ไม่ใช่ JSON: ${c.badLines.join('|')}`);
  assert.match(c.stderr, /index:/); // log ไป stderr เท่านั้น
});

test('MCP: error cases (tool ไม่รู้จัก, args ผิด, method ไม่รองรับ, JSON เสีย, batch)', async () => {
  const c = new Client(['--db', db]);
  await c.init();
  const unk = await c.tool('lunggraph_nope', {});
  assert.equal(unk.error.code, -32602);
  assert.match(unk.error.message, /ไม่รู้จักเครื่องมือ/);
  const bad1 = await c.tool('lunggraph_explore', {});
  assert.equal(bad1.result.isError, true);
  assert.match(text(bad1), /ขาดพารามิเตอร์ "query"/);
  const bad2 = await c.tool('lunggraph_impact', { target: 'main', depth: 'x', extra: 1 });
  assert.match(text(bad2), /depth.*ตัวเลข/);
  assert.match(text(bad2), /ไม่รู้จักพารามิเตอร์ "extra"/);
  assert.match(text(await c.tool('lunggraph_explore', { query: 'a', limit: 999 })), /≤ 20/);
  assert.match(text(await c.tool('lunggraph_affected', { files: [] })), /อย่างน้อย 1/);
  assert.equal((await c.request('nope/method')).error.code, -32601);
  c.proc.stdin.write('{ not json\n');
  await new Promise((r) => setTimeout(r, 300));
  assert.ok(c.all.some((m) => m.error?.code === -32700 && m.id === null));
  c.proc.stdin.write(JSON.stringify([{ jsonrpc: '2.0', id: 900, method: 'ping' }, { jsonrpc: '2.0', method: 'notifications/initialized' }]) + '\n');
  await new Promise((r) => setTimeout(r, 300));
  assert.ok(c.all.some((m) => Array.isArray(m) && m[0].id === 900) || c.badLines.length === 0);
  await c.close();
});

test('MCP: auto-sync เห็นไฟล์ที่แก้ทันที, ไม่ sync ซ้ำเมื่อไม่เปลี่ยน, --no-auto-sync ปิดได้', async () => {
  const c = new Client(['--db', db]);
  await c.init();
  const first = await c.tool('lunggraph_status', {});
  assert.equal(first.result._meta.autoSync.synced, false);
  fs.appendFileSync(path.join(proj, 'src', 'util.js'), '\nexport function brandNewThing() { return helper(9); }\n');
  const r = await c.tool('lunggraph_explore', { query: 'brandNewThing' });
  assert.equal(r.result._meta.autoSync.synced, true);
  assert.equal(r.result._meta.autoSync.changed, 1);
  assert.match(text(r), /brandNewThing/);
  assert.match(text(r), /auto-sync/);
  const again = await c.tool('lunggraph_explore', { query: 'brandNewThing' });
  assert.equal(again.result._meta.autoSync.synced, false);
  assert.ok(again.result._meta.autoSync.checkMs < 500);
  await c.close();

  const c2 = new Client(['--db', db, '--no-auto-sync']);
  await c2.init();
  fs.appendFileSync(path.join(proj, 'src', 'util.js'), '\nexport function secondNewThing() { return 2; }\n');
  assert.doesNotMatch(text(await c2.tool('lunggraph_explore', { query: 'secondNewThing' })), /## 1\. .*secondNewThing/);
  assert.match(text(await c2.tool('lunggraph_sync', {})), /เปลี่ยน 1/);
  assert.match(text(await c2.tool('lunggraph_explore', { query: 'secondNewThing' })), /secondNewThing/);
  await c2.close();
});

test('CLI --auto-sync และ env LUNGGRAPH_ROOT / LUNGGRAPH_DB', () => {
  fs.appendFileSync(path.join(proj, 'src', 'util.js'), '\nexport function thirdNewThing() { return 3; }\n');
  const r = spawnSync(process.execPath, [CLI, 'explore', 'thirdNewThing', '--auto-sync', '--db', db], { encoding: 'utf8' });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /auto-sync: เพิ่ม 0 · เปลี่ยน 1/);
  assert.match(r.stdout, /thirdNewThing/);
  const r2 = spawnSync(process.execPath, [CLI, 'explore', 'thirdNewThing', '--auto-sync', '--db', db], { encoding: 'utf8' });
  assert.doesNotMatch(r2.stdout, /auto-sync:/);
  // LUNGGRAPH_ROOT -> <root>/.lunggraph/lunggraph.db
  const root2 = path.join(tmp, 'rootenv'); fs.mkdirSync(root2);
  fs.writeFileSync(path.join(root2, 'a.js'), 'export function zed() {}\n');
  assert.equal(spawnSync(process.execPath, [CLI, 'init', root2], { encoding: 'utf8' }).status, 0);
  assert.ok(fs.existsSync(path.join(root2, '.lunggraph', 'lunggraph.db')));
  const env = { ...process.env, LUNGGRAPH_ROOT: root2 }; delete env.LUNGGRAPH_DB;
  const s = spawnSync(process.execPath, [CLI, 'node', 'zed'], { encoding: 'utf8', env, cwd: tmp });
  assert.match(s.stdout, /export function zed/);
});

test('MCP: ค้นหา DB จาก LUNGGRAPH_ROOT / cwd', async () => {
  const root2 = path.join(tmp, 'rootenv');
  const env = { LUNGGRAPH_DB: '', LUNGGRAPH_ROOT: root2 };
  const c = new Client([], env);
  await c.init();
  assert.match(text(await c.tool('lunggraph_node', { target: 'zed' })), /export function zed/);
  await c.close();
  const c2 = spawn(process.execPath, [MCP], { cwd: root2, env: { ...process.env, LUNGGRAPH_DB: '', LUNGGRAPH_ROOT: '' }, stdio: ['pipe', 'pipe', 'pipe'] });
  const out = await new Promise((resolve) => {
    let b = ''; c2.stdout.on('data', (d) => { b += d; if (b.includes('\n')) resolve(b); });
    c2.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'lunggraph_node', arguments: { target: 'zed' } } }) + '\n');
  });
  assert.match(JSON.parse(out).result.content[0].text, /zed/);
  const closed = new Promise((r) => c2.on('close', r));
  c2.stdin.end();
  await closed; // ต้องรอให้โปรเซสจบ ไม่งั้น cwd ค้างทำให้ลบ temp ไม่ได้บน Windows
});

// ---------------------------------------------------------------- regression หลัง Verifier รอบ 1 ของ P1
/** โปรเซสที่ถือ write lock (BEGIN IMMEDIATE) ของ DB ไว้จนกว่าจะสั่งปล่อย */
async function holdLock(dbFile) {
  const code = `const { DatabaseSync } = require('node:sqlite'); const d = new DatabaseSync(process.argv[1]); d.exec('PRAGMA busy_timeout=2000'); d.exec('BEGIN IMMEDIATE'); console.log('locked'); process.stdin.on('end', () => { d.exec('ROLLBACK'); d.close(); }); process.stdin.resume();`;
  const p = spawn(process.execPath, ['-e', code, dbFile], { stdio: ['pipe', 'pipe', 'pipe'] });
  await new Promise((res, rej) => { p.stdout.once('data', res); p.once('error', rej); setTimeout(() => rej(new Error('lock timeout')), 10000); });
  return { release: () => new Promise((r) => { p.on('close', r); p.stdin.end(); }) };
}
const LOCKENV = { LUNGGRAPH_BUSY_TIMEOUT_MS: '300' };

test('DB ถูกล็อกโดยโปรเซสอื่น: auto-sync ไม่ crash (ตอบจาก index เดิม + เตือน), query อ่านอย่างเดียวไม่ล้ม, sync/init บอกเป็นไทยไม่มี stack, ปลดล็อกแล้ว sync ได้', async () => {
  const dir = path.join(tmp, 'lockproj'); fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'a.js'), 'export function oldOne() { return 1; }\n');
  const ldb = path.join(tmp, 'lock.db');
  assert.equal(spawnSync(process.execPath, [CLI, 'init', dir, '--db', ldb], { encoding: 'utf8' }).status, 0);
  fs.appendFileSync(path.join(dir, 'a.js'), 'export function newOne() { return oldOne(); }\n');
  const env = { ...process.env, ...LOCKENV };
  const cli = (a) => spawnSync(process.execPath, [CLI, ...a, '--db', ldb], { encoding: 'utf8', env });
  const noStack = (s) => assert.doesNotMatch(s, /\n\s+at .*\(|node:internal|ERR_SQLITE|DatabaseSync/);
  const lock = await holdLock(ldb);
  try {
    const t0 = Date.now();
    const r = cli(['explore', 'oldOne', '--auto-sync']);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stderr, /auto-sync ข้ามไป.*ล็อก/);
    assert.match(r.stderr, /ไฟล์ใหม่ 0 · เปลี่ยน 1/);
    noStack(r.stderr); noStack(r.stdout);
    assert.match(r.stdout, /oldOne/);
    assert.doesNotMatch(r.stdout, /newOne/); // ตอบจาก index เดิม
    assert.ok(Date.now() - t0 < 5000);
    const rj = JSON.parse(cli(['explore', 'oldOne', '--auto-sync', '--json']).stdout);
    assert.equal(rj.autoSync.skipped, 'locked'); assert.equal(rj.autoSync.synced, false);
    // query ที่ไม่ได้เขียน DB ต้องไม่ล้มแม้ถูกล็อก (WAL อ่านได้)
    assert.equal(cli(['explore', 'oldOne']).status, 0);
    assert.equal(cli(['status']).status, 0);
    // คำสั่งที่ต้องเขียนจริง: ข้อความไทย exit 2 ไม่มี stack
    const s = cli(['sync']);
    assert.equal(s.status, 2); assert.match(s.stderr, /ถูกล็อกโดยโปรเซสอื่น/); noStack(s.stderr);
    // ผ่าน MCP: ไม่ใช่ isError, log ไป stderr, ไม่มี stack
    const c = new Client(['--db', ldb], LOCKENV);
    await c.init();
    const m = await c.tool('lunggraph_explore', { query: 'oldOne' });
    assert.equal(m.result.isError, false);
    assert.match(text(m), /oldOne/);
    assert.match(text(m), /auto-sync ข้ามไป/);
    assert.equal(m.result._meta.autoSync.skipped, 'locked');
    const ms = await c.tool('lunggraph_sync', {});
    assert.equal(ms.result.isError, true); assert.match(text(ms), /ถูกล็อกโดยโปรเซสอื่น/); noStack(text(ms));
    await c.close();
    assert.match(c.stderr, /auto-sync ข้ามเพราะ DB ถูกล็อก/);
    assert.equal(c.badLines.length, 0);
  } finally { await lock.release(); }
  // ปลดล็อกแล้ว: auto-sync ทำงานปกติ
  const ok = spawnSync(process.execPath, [CLI, 'explore', 'newOne', '--auto-sync', '--db', ldb], { encoding: 'utf8', env });
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /auto-sync: เพิ่ม 0 · เปลี่ยน 1/);
  assert.match(ok.stdout, /newOne/);
  assert.equal(ok.stderr, '');
});

test('affected/cycles มีเพดาน limit + แจ้งจำนวนที่ถูกตัด (CLI และ MCP)', async () => {
  const dir = path.join(tmp, 'limits'); fs.mkdirSync(path.join(dir, 'test'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'lib.js'), 'export function f() {}\n');
  for (let i = 0; i < 12; i++) fs.writeFileSync(path.join(dir, 'test', `t${i}.test.js`), `import { f } from '../lib.js';\nf();\n`);
  for (let i = 0; i < 35; i++) fs.writeFileSync(path.join(dir, `r${i}.js`), `import './r${(i + 1) % 35}.js';\n`); // วงแหวน 35 ไฟล์
  for (let g = 0; g < 3; g++) { fs.writeFileSync(path.join(dir, `p${g}a.js`), `import './p${g}b.js';\n`); fs.writeFileSync(path.join(dir, `p${g}b.js`), `import './p${g}a.js';\n`); }
  const ldb = path.join(tmp, 'limits.db');
  assert.equal(spawnSync(process.execPath, [CLI, 'init', dir, '--db', ldb], { encoding: 'utf8' }).status, 0);
  const cli = (a) => spawnSync(process.execPath, [CLI, ...a, '--db', ldb], { encoding: 'utf8' });
  const a = cli(['affected', 'lib.js', '--limit', '5']);
  assert.equal(a.status, 0);
  assert.equal(a.stdout.trim().split('\n').length, 5);
  assert.match(a.stderr, /แสดง 5 จาก 12 ไฟล์ \(อีก 7/);
  const aj = JSON.parse(cli(['affected', 'lib.js', '--limit', '5', '--json']).stdout);
  assert.deepEqual([aj.affected.length, aj.total, aj.truncated], [5, 12, 7]);
  assert.equal(cli(['affected', 'lib.js']).stdout.trim().split('\n').length, 12); // default CLI 500 ไม่ตัด
  const cy = cli(['cycles', '--limit', '2']);
  assert.equal(cy.status, 1);
  assert.match(cy.stdout, /พบวงจร \(cycle\) 4 กลุ่ม.*แสดง 2 กลุ่มแรก/);
  assert.match(cy.stdout, /… อีก 5 รายการ/); // วงแหวน 35 ไฟล์ แสดงสมาชิก 30
  assert.match(cy.stdout, /… ตัดผล: อีก 2 กลุ่ม/);
  assert.equal(JSON.parse(cli(['cycles', '--limit', '2', '--json']).stdout).count, 4);
  const c = new Client(['--db', ldb]);
  await c.init();
  const ma = await c.tool('lunggraph_affected', { files: ['lib.js'], limit: 3 });
  assert.equal(ma.result.isError, false);
  assert.match(text(ma), /แสดง 3 จาก 12 ไฟล์/);
  const md = await c.tool('lunggraph_affected', { files: ['lib.js'] });
  assert.equal(text(md).split('\n').filter((l) => l.endsWith('.test.js')).length, 12); // MCP default 100 > 12
  assert.match(text(await c.tool('lunggraph_cycles', { limit: 1 })), /แสดง 1 กลุ่มแรก/);
  assert.match(text(await c.tool('lunggraph_cycles', { limit: 0 })), /≥ 1/);
  assert.match(text(await c.tool('lunggraph_affected', { files: ['lib.js'], limit: 99999 })), /≤ 2000/);
  const list = (await c.request('tools/list')).result.tools;
  for (const n of ['lunggraph_affected', 'lunggraph_cycles']) assert.ok(list.find((t) => t.name === n).inputSchema.properties.limit, n);
  await c.close();
});
test('ล็อกถูกปล่อยภายใน ~1 วินาที (busy_timeout 5000): auto-sync/sync/MCP ต้องรอแล้วสำเร็จ ไม่ข้าม ไม่ล้ม', async () => {
  const dir = path.join(tmp, 'waitproj'); fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'a.js'), 'export function oldOne() { return 1; }\n');
  const wdb = path.join(tmp, 'wait.db');
  assert.equal(spawnSync(process.execPath, [CLI, 'init', dir, '--db', wdb], { encoding: 'utf8' }).status, 0);
  const env = { ...process.env, LUNGGRAPH_BUSY_TIMEOUT_MS: '5000' };
  const runAsync = (args) => new Promise((res) => { const p = spawn(process.execPath, [CLI, ...args, '--db', wdb], { env }); let o = '', e = ''; p.stdout.on('data', (d) => o += d); p.stderr.on('data', (d) => e += d); const t0 = Date.now(); p.on('close', (code) => res({ code, o, e, ms: Date.now() - t0 })); });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (const [name, args, expect] of [['auto-sync', ['explore', 'newA', '--auto-sync'], /auto-sync: เพิ่ม 0 · เปลี่ยน 1/], ['sync', ['sync'], /./], ['sync --full', ['sync', '--full'], /./]]) {
    fs.appendFileSync(path.join(dir, 'a.js'), `export function newA${name.length}() { return 1; }\n`);
    if (name === 'auto-sync') fs.appendFileSync(path.join(dir, 'a.js'), 'export function newA() {}\n');
    const lock = await holdLock(wdb);
    const pr = runAsync(args);
    await sleep(1000); await lock.release();
    const r = await pr;
    assert.equal(r.code, 0, `${name}: ${r.e}`);
    assert.doesNotMatch(r.e, /ล็อก|locked/, name);
    assert.match(r.o, expect, name);
    assert.ok(r.ms >= 900 && r.ms < 5000, `${name} รอจริง ms=${r.ms}`);
  }
  // MCP lunggraph_sync รอแล้วสำเร็จ
  fs.appendFileSync(path.join(dir, 'a.js'), 'export function viaMcp() {}\n');
  const c = new Client(['--db', wdb, '--no-auto-sync'], { LUNGGRAPH_BUSY_TIMEOUT_MS: '5000' });
  await c.init();
  const lock = await holdLock(wdb);
  const t0 = Date.now(); const pm = c.tool('lunggraph_sync', {});
  await sleep(1000); await lock.release();
  const m = await pm;
  assert.equal(m.result.isError, false, text(m));
  assert.ok(Date.now() - t0 >= 900);
  await c.close();
});

test('CLI --limit 0 / ติดลบ / ไม่ใช่ตัวเลข: affected และ cycles ตอบ error ไทย exit 2', () => {
  const dir = path.join(tmp, 'lim0'); fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'a.js'), 'export function f() {}\n');
  const ldb = path.join(tmp, 'lim0.db');
  assert.equal(spawnSync(process.execPath, [CLI, 'init', dir, '--db', ldb], { encoding: 'utf8' }).status, 0);
  for (const cmd of [['affected', 'a.js'], ['cycles']]) for (const v of ['0', '-3']) {
    const r = spawnSync(process.execPath, [CLI, ...cmd, `--limit=${v}`, '--db', ldb], { encoding: 'utf8' });
    assert.equal(r.status, 2, `${cmd[0]} ${v}`); assert.match(r.stderr, /--limit ต้องเป็นจำนวนเต็ม ≥ 1/);
  }
});