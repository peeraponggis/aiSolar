import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// ทดสอบ MCP หลายโปรเจกต์: project=<ชื่อ|path> + auto-init + registry แยกใน temp
const HERE = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(HERE, '..', 'src', 'cli.mjs');
const MCP = path.join(HERE, '..', 'src', 'mcp.mjs');
const FIXTURE = path.join(HERE, 'fixtures', 'proj');

let tmp; let projA; let projB; let projC; let baseDb; let env;

class Client {
  constructor(args = [], extraEnv = {}) {
    this.proc = spawn(process.execPath, [MCP, ...args], { env: { ...process.env, ...env, ...extraEnv }, stdio: ['pipe', 'pipe', 'pipe'] });
    this.buf = ''; this.pending = new Map(); this.nextId = 1; this.stderr = ''; this.badLines = [];
    this.proc.stdout.setEncoding('utf8'); this.proc.stderr.setEncoding('utf8');
    this.proc.stdout.on('data', (d) => {
      this.buf += d; let i;
      while ((i = this.buf.indexOf('\n')) >= 0) {
        const line = this.buf.slice(0, i); this.buf = this.buf.slice(i + 1);
        if (!line.trim()) continue;
        let m; try { m = JSON.parse(line); } catch { this.badLines.push(line); continue; }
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
  async tool(name, args) { return this.request('tools/call', { name, arguments: args }); }
  async init() {
    const r = await this.request('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
    this.send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    return r;
  }
  async close() { const p = new Promise((r) => this.proc.on('close', r)); this.proc.stdin.end(); await p; }
}
const text = (r) => r.result.content[0].text;
const copyProj = (name) => { const d = path.join(tmp, name); fs.cpSync(FIXTURE, d, { recursive: true }); return d; };

before(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lunggraph-multi-'));
  env = { LUNGGRAPH_REGISTRY: path.join(tmp, 'projects.json'), LUNGGRAPH_CACHE_DIR: path.join(tmp, 'cache') };
  projA = copyProj('projA');
  projB = copyProj('projB');
  projC = copyProj('projC');
  baseDb = path.join(tmp, 'base.db');
  const r = spawnSync(process.execPath, [CLI, 'init', projA, '--db', baseDb], { encoding: 'utf8', env: { ...process.env, ...env } });
  assert.equal(r.status, 0, r.stderr);
});
after(() => { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });

test('MCP: default project ทำงานเหมือนเดิม + lunggraph_projects แสดง default และวิธีใช้โปรเจกต์อื่น', async () => {
  const c = new Client(['--db', baseDb]);
  await c.init();
  assert.match(text(await c.tool('lunggraph_status', {})), /ไฟล์ 15/);
  const pr = text(await c.tool('lunggraph_projects', {}));
  assert.match(pr, /โปรเจกต์เริ่มต้น: projA/);
  assert.match(pr, new RegExp(baseDb.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(pr, /ยังไม่มีโปรเจกต์อื่นลงทะเบียน/);
  assert.match(pr, /project = ชื่อที่ลงทะเบียน หรือ absolute path/);
  // project = ชื่อ default ใช้ DB เดิมได้
  const st = await c.tool('lunggraph_status', { project: 'projA' });
  assert.equal(st.result.isError, false, text(st));
  assert.match(text(st), /ไฟล์ 15/);
  assert.equal(st.result._meta.project.autoInit, false);
  await c.close();
  assert.equal(c.badLines.length, 0);
});

test('MCP: project=<path โปรเจกต์ใหม่> -> auto-init, เก็บ DB ใน cache (ไม่แตะโฟลเดอร์โปรเจกต์), ลงทะเบียน, เรียกซ้ำได้', async () => {
  const c = new Client(['--db', baseDb]);
  await c.init();
  const r = await c.tool('lunggraph_explore', { query: 'Service run', project: projB });
  assert.equal(r.result.isError, false, text(r));
  assert.match(text(r), /สร้าง index ให้โปรเจกต์ "projB" อัตโนมัติ/);
  assert.match(text(r), /src\/app\.js:5/);
  assert.equal(r.result._meta.project.autoInit, true);
  assert.equal(r.result._meta.project.name, 'projB');
  assert.equal(path.dirname(r.result._meta.project.db), path.join(tmp, 'cache'));
  assert.ok(fs.existsSync(r.result._meta.project.db));
  assert.equal(fs.existsSync(path.join(projB, '.lunggraph')), false); // ไม่เขียนลงโปรเจกต์อื่น
  // registry มี projB
  const reg = JSON.parse(fs.readFileSync(env.LUNGGRAPH_REGISTRY, 'utf8'));
  assert.equal(reg.projects.projB.root, projB);
  // เรียกด้วยชื่อต่อ -> ไม่ auto-init ซ้ำ
  const r2 = await c.tool('lunggraph_status', { project: 'projB' });
  assert.equal(r2.result.isError, false, text(r2));
  assert.match(text(r2), /ไฟล์ 15/);
  assert.equal(r2.result._meta.project.autoInit, false);
  // status ของ default ยังเป็น projA
  assert.match(text(await c.tool('lunggraph_status', {})), new RegExp(baseDb.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  // auto-sync กับ project อื่นเห็นการแก้ไฟล์
  fs.appendFileSync(path.join(projB, 'src', 'util.js'), 'export function brandNew() { return 1; }\n');
  const r3 = await c.tool('lunggraph_explore', { query: 'brandNew', project: 'projB' });
  assert.match(text(r3), /auto-sync: เพิ่ม 0 · เปลี่ยน 1/);
  assert.match(text(r3), /brandNew/);
  const list = text(await c.tool('lunggraph_projects', {}));
  assert.match(list, /ลงทะเบียนไว้ 1 โปรเจกต์/);
  assert.match(list, /projB/);
  await c.close();
  assert.equal(c.badLines.length, 0);
});

test('MCP: lunggraph_init สร้าง/อัปเดต index + ตั้งชื่อเองได้; เรียกซ้ำ = sync; full=true = สร้างใหม่', async () => {
  const c = new Client(['--db', baseDb]);
  await c.init();
  const bad = await c.tool('lunggraph_init', {});
  assert.equal(bad.result.isError, true);
  assert.match(text(bad), /ขาดพารามิเตอร์ "path"/);
  const missing = await c.tool('lunggraph_init', { path: path.join(tmp, 'nope') });
  assert.equal(missing.result.isError, true);
  assert.match(text(missing), /ไม่พบโฟลเดอร์โปรเจกต์/);

  const r = await c.tool('lunggraph_init', { path: projC, name: 'project-c' });
  assert.equal(r.result.isError, false, text(r));
  assert.match(text(r), /สร้าง index เสร็จ/);
  assert.match(text(r), /ลงทะเบียนโปรเจกต์ "project-c" แล้ว/);
  assert.equal(r.result._meta.project.name, 'project-c');
  assert.equal(r.result._meta.project.autoInit, true);

  fs.appendFileSync(path.join(projC, 'src', 'util.js'), 'export function extraOne() { return 2; }\n');
  const r2 = await c.tool('lunggraph_init', { path: projC });
  assert.equal(r2.result.isError, false, text(r2));
  assert.match(text(r2), /sync เสร็จ/);
  assert.match(text(r2), /เปลี่ยน 1/);
  assert.match(text(r2), /มี index อยู่แล้ว/);
  assert.equal(r2.result._meta.project.name, 'project-c'); // ไม่สร้างชื่อซ้ำ

  const r3 = await c.tool('lunggraph_init', { path: projC, full: true });
  assert.equal(r3.result.isError, false, text(r3));
  assert.match(text(r3), /สร้าง index เสร็จ/);
  assert.match(text(r3), /ไฟล์ 15/);

  assert.match(text(await c.tool('lunggraph_explore', { query: 'extraOne', project: 'project-c' })), /extraOne/);
  await c.close();
  assert.equal(c.badLines.length, 0);
});

test('MCP: project ไม่รู้จัก -> error ไทยพร้อมรายชื่อที่ลงทะเบียน; ชื่อซ้ำตั้งชื่อ explicit ชนกัน -> error', async () => {
  const c = new Client(['--db', baseDb]);
  await c.init();
  const unk = await c.tool('lunggraph_status', { project: 'ไม่มีโปรเจกต์นี้' });
  assert.equal(unk.result.isError, true);
  assert.match(text(unk), /ไม่รู้จักโปรเจกต์/);
  assert.match(text(unk), /projB|project-c/);
  const conflict = await c.tool('lunggraph_init', { path: projA, name: 'projB', full: true });
  assert.equal(conflict.result.isError, true);
  assert.match(text(conflict), /ถูกใช้กับ root อื่นแล้ว/);
  assert.match(text(await c.tool('lunggraph_status', {})), /ไฟล์ 15/); // ตรวจชื่อชนก่อนลงมือ — index เดิมไม่ถูกแตะ
  await c.close();
  assert.equal(c.badLines.length, 0);
});

test('MCP: โปรเจกต์ใน registry ที่โฟลเดอร์หายไป -> error ไทย ไม่ sync ลบข้อมูลทิ้ง', async () => {
  const projD = copyProj('projD');
  const c = new Client(['--db', baseDb]);
  await c.init();
  const ok = await c.tool('lunggraph_status', { project: projD });
  assert.equal(ok.result.isError, false, text(ok));
  fs.rmSync(projD, { recursive: true, force: true });
  const gone = await c.tool('lunggraph_status', { project: 'projD' });
  assert.equal(gone.result.isError, true);
  assert.match(text(gone), /ไม่พบโฟลเดอร์โปรเจกต์/);
  // DB ยังอยู่ครบ (ไม่ถูกล้างเป็น 0 ไฟล์)
  const reg = JSON.parse(fs.readFileSync(env.LUNGGRAPH_REGISTRY, 'utf8'));
  assert.ok(fs.existsSync(reg.projects.projD.db));
  await c.close();
  assert.equal(c.badLines.length, 0);
});

test('CLI projects: แสดง default + registry จาก env เดียวกัน', () => {
  const r = spawnSync(process.execPath, [CLI, 'projects', '--db', baseDb], { encoding: 'utf8', env: { ...process.env, ...env } });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /โปรเจกต์เริ่มต้น: projA/);
  assert.match(r.stdout, /project-c/);
  const j = spawnSync(process.execPath, [CLI, 'projects', '--db', baseDb, '--json'], { encoding: 'utf8', env: { ...process.env, ...env } });
  assert.equal(j.status, 0, j.stderr);
  const parsed = JSON.parse(j.stdout);
  assert.ok(parsed.projects.projB && parsed.projects['project-c']);
});
