import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(HERE, '..', 'src', 'cli.mjs');
const PREC = path.join(HERE, '..', 'scripts', 'precision-sample.mjs');
const FIXTURE = path.join(HERE, 'fixtures', 'proj');
let tmp;

before(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lunggraph-p1-')); });
after(() => { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });

function mk(name, files) {
  const dir = path.join(tmp, name);
  for (const [rel, text] of Object.entries(files)) { const p = path.join(dir, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); }
  const db = path.join(tmp, `${name}.db`);
  assert.equal(spawnSync(process.execPath, [CLI, 'init', dir, '--db', db], { encoding: 'utf8' }).status, 0);
  return { dir, db, json: (a) => JSON.parse(spawnSync(process.execPath, [CLI, ...a, '--db', db, '--json'], { encoding: 'utf8' }).stdout) };
}

test('heuristic-method ใช้ได้เฉพาะ method ที่ผู้เรียก "เข้าถึงได้" ทาง import (กัน receiver ของ library/โมดูลอื่น)', () => {
  const p = mk('reach', {
    'a.mjs': 'export class Engine { spin() { return 1; } }\n',
    'b.mjs': 'export function unrelated(x) { return x.spin(); }\n', // ไม่ import a.mjs => ห้ามมี edge
    'c.mjs': "import { Engine } from './a.mjs';\nexport function related(x) { return x.spin(); }\nexport const e = new Engine();\n", // เข้าถึง a.mjs ได้ => มี edge (0.4)
  });
  const callers = p.json(['callers', 'Engine.spin']).callers;
  assert.deepEqual(callers.map((c) => c.src_qname), ['related']);
  assert.equal(callers[0].confidence, 0.4);
  // heuristic ไม่ถูกนับใน affected/impact โดย default
  assert.deepEqual(p.json(['impact', 'Engine.spin']).symbols, []);
  assert.equal(p.json(['impact', 'Engine.spin', '--min-conf', '0.4']).symbols.length, 1);
});

test('scripts/precision-sample.mjs: สุ่มแบบมี seed (ซ้ำได้) และสรุป precision จาก verdicts', () => {
  const dir = path.join(tmp, 'fx'); fs.cpSync(FIXTURE, dir, { recursive: true });
  const db = path.join(tmp, 'fx.db');
  assert.equal(spawnSync(process.execPath, [CLI, 'init', dir, '--db', db], { encoding: 'utf8' }).status, 0);
  const run = (out) => spawnSync(process.execPath, [PREC, '--db', db, '--n', 'same-file=2,import=2', '--seed', '7', '--out', out], { encoding: 'utf8' });
  const o1 = path.join(tmp, 's1.json'); const o2 = path.join(tmp, 's2.json');
  assert.equal(run(o1).status, 0); assert.equal(run(o2).status, 0);
  const s1 = JSON.parse(fs.readFileSync(o1, 'utf8')); const s2 = JSON.parse(fs.readFileSync(o2, 'utf8'));
  assert.deepEqual(s1.samples, s2.samples); // seed เดียวกัน = ตัวอย่างเดิม
  assert.equal(s1.samples.length, 4);
  assert.ok(s1.samples.every((s) => s.code && s.dst));
  const ver = {}; s1.samples.forEach((s, i) => { ver[s.id] = i === 0 ? 'wrong' : 'ok'; });
  const vf = path.join(tmp, 'v.json'); fs.writeFileSync(vf, JSON.stringify(ver));
  const r = spawnSync(process.execPath, [PREC, '--samples', o1, '--verdicts', vf], { encoding: 'utf8' });
  assert.equal(r.status, 0);
  const rows = JSON.parse(r.stdout);
  const total = rows.reduce((a, x) => ({ ok: a.ok + x.ok, wrong: a.wrong + x.wrong }), { ok: 0, wrong: 0 });
  assert.deepEqual(total, { ok: 3, wrong: 1 });
  assert.ok(rows.every((x) => x.wilson95[0] <= x.precision && x.precision <= x.wilson95[1]));
});

test('--auto-sync ไม่ทำให้คำสั่ง query ช้าผิดปกติบน fixture (check < 500 ms) และไม่ sync เมื่อไม่เปลี่ยน', () => {
  const dir = path.join(tmp, 'fx2'); fs.cpSync(FIXTURE, dir, { recursive: true });
  const db = path.join(tmp, 'fx2.db');
  spawnSync(process.execPath, [CLI, 'init', dir, '--db', db], { encoding: 'utf8' });
  const r = JSON.parse(spawnSync(process.execPath, [CLI, 'explore', 'helper', '--auto-sync', '--json', '--db', db], { encoding: 'utf8' }).stdout);
  assert.equal(r.autoSync.synced, false);
  assert.ok(r.autoSync.checkMs < 500, `checkMs=${r.autoSync.checkMs}`);
});
