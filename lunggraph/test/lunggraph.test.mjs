import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(HERE, '..', 'src', 'cli.mjs');
const FIXTURE = path.join(HERE, 'fixtures', 'proj');

let tmp; let proj; let db;
function run(args, { input } = {}) {
  const r = spawnSync(process.execPath, [CLI, ...args, '--db', db], { encoding: 'utf8', input });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
const json = (args, o) => { const r = run([...args, '--json'], o); return { ...r, data: r.out ? JSON.parse(r.out) : null }; };

before(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lunggraph-test-'));
  proj = path.join(tmp, 'proj');
  fs.cpSync(FIXTURE, proj, { recursive: true });
  db = path.join(tmp, 'x.db');
});
after(() => { fs.rmSync(tmp, { recursive: true, force: true }); });

test('คำสั่งก่อน init: error ภาษาไทย exit 2', () => {
  const r = spawnSync(process.execPath, [CLI, 'status', '--db', path.join(tmp, 'none.db')], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /ยังไม่ได้สร้าง index/);
});

test('init สร้าง index (ไฟล์/symbol/edge)', () => {
  const r = json(['init', proj]);
  assert.equal(r.code, 0);
  assert.equal(r.data.files, 15);
  assert.ok(r.data.symbols >= 20);
  assert.ok(r.data.edges > 20);
  assert.ok(!fs.existsSync(path.join(proj, '.lunggraph')), 'ต้องไม่สร้าง .lunggraph เมื่อใช้ --db');
});

test('status: จำนวนและไม่ stale', () => {
  const r = json(['status']);
  assert.equal(r.data.files, 15);
  assert.equal(r.data.stale.stale, false);
  assert.equal(r.data.languages.py, 4);
  assert.equal(r.data.languages.html, 1);
});

test('sync ซ้ำ: changed 0', () => {
  const r = json(['sync']);
  assert.equal(r.data.added + r.data.changed + r.data.removed, 0);
  assert.equal(r.data.unchanged, 15);
});

test('callers/callees ข้ามไฟล์ + this-method + namespace', () => {
  const c = json(['callers', 'src/util.js:helper']);
  const names = c.data.callers.map((x) => x.src_qname).sort();
  assert.deepEqual(names, ['Service.run', 'fmt']);
  const e = json(['callees', 'Service.run']);
  assert.deepEqual(e.data.callees.map((x) => x.dst_qname).sort(), ['Service.step', 'helper']);
  const s = json(['callees', 'Service.step']);
  assert.equal(s.data.callees[0].dst_qname, 'fmt'); // u.fmt() ผ่าน namespace import
});

test('new X().method() / class inheritance / CJS require / Python self & module', () => {
  assert.ok(json(['callers', 'Service.run']).data.callers.some((c) => c.src_qname === 'main'));
  assert.deepEqual(json(['callees', 'Circle.info']).data.callees.map((c) => c.dst_qname), ['Shape.describe']);
  assert.deepEqual(json(['callees', 'Shape.describe']).data.callees.map((c) => c.dst_qname), ['Shape.area']);
  assert.deepEqual(json(['callees', 'total']).data.callees.map((c) => c.dst_qname), ['add']);
  assert.deepEqual(json(['callees', 'Engine.go']).data.callees.map((c) => c.dst_qname).sort(), ['Engine.stop', 'compute']);
  const run_ = json(['callees', 'py/main.py:run']).data.callees.map((c) => c.dst_qname).sort();
  assert.deepEqual(run_, ['Engine', 'Engine.go', 'compute', 'helper']);
});

test('HTML: inline script เรียกฟังก์ชันจาก <script src>', () => {
  const r = json(['callees', 'boot']);
  assert.equal(r.data.callees[0].dst_path, 'web/app.js');
});

test('impact + affected', () => {
  const i = json(['impact', 'src/util.js:helper', '--depth', '3']);
  assert.ok(i.data.symbols.some((s) => s.qname === 'main'));
  assert.ok(i.data.tests.includes('test/app.test.js'));
  const a = json(['affected', 'src/util.js']);
  assert.deepEqual(a.data.affected, ['test/app.test.js']);
  const stdin = json(['affected', '--stdin'], { input: 'py/pkg/core.py\n' });
  assert.deepEqual(stdin.data.affected, ['py/test_main.py']);
  const f = json(['affected', 'web/app.js', '--filter', '*.html']);
  assert.deepEqual(f.data.affected, ['web/index.html']);
});

test('cycles: พบ cycle -> exit 1', () => {
  const r = json(['cycles']);
  assert.equal(r.code, 1);
  assert.deepEqual(r.data.cycles[0], ['src/a.js', 'src/b.js']);
});

test('explore: คืน snippet + callers/callees และจำกัดขนาดด้วย --max-lines', () => {
  const r = run(['explore', 'Service run', '--max-lines', '12']);
  assert.equal(r.code, 0);
  assert.match(r.out, /src\/app\.js:5/);
  assert.ok(r.out.split('\n').length <= 16);
  const j = json(['explore', 'helper']);
  assert.ok(j.data.results.length >= 1);
  assert.ok(j.data.results[0].snippet.lines.length > 0);
});

test('node: symbol และไฟล์ (มีเลขบรรทัด)', () => {
  assert.match(run(['node', 'main']).out, /export function main/);
  const f = run(['node', 'src/util.js', '--lines', '1-3']);
  assert.match(f.out, /\s1\| export function helper/);
  assert.equal(run(['node', 'ไม่มีจริง']).code, 1);
});

test('sync เมื่อแก้ไฟล์: changed 1 แล้ว resolve ใหม่; ไฟล์ใหม่/ลบ', () => {
  const f = path.join(proj, 'src', 'util.js');
  fs.appendFileSync(f, '\nexport function extra() { return helper(0); }\n');
  assert.equal(json(['status']).data.stale.stale, true);
  const r = json(['sync']);
  assert.equal(r.data.changed, 1);
  assert.ok(json(['callers', 'src/util.js:helper']).data.callers.some((c) => c.src_qname === 'extra'));
  fs.writeFileSync(path.join(proj, 'src', 'new.js'), "import { extra } from './util.js';\nexport const n = () => extra();\n");
  fs.rmSync(path.join(proj, 'src', 'b.js'));
  const r2 = json(['sync']);
  assert.equal(r2.data.added, 1); assert.equal(r2.data.removed, 1);
  assert.equal(json(['cycles']).code, 0); // b.js ถูกลบ cycle หาย
  assert.equal(json(['sync']).data.changed, 0);
});

test('env LUNGGRAPH_DB override', () => {
  const r = spawnSync(process.execPath, [CLI, 'status', '--json'], { encoding: 'utf8', env: { ...process.env, LUNGGRAPH_DB: db } });
  assert.equal(r.status, 0);
  assert.equal(JSON.parse(r.stdout).db, db);
});

test('ไม่เก็บไฟล์ secrets (.env) และข้าม node_modules', () => {
  fs.writeFileSync(path.join(proj, '.env.js'), 'export const k = 1;');
  fs.mkdirSync(path.join(proj, 'node_modules', 'x'), { recursive: true });
  fs.writeFileSync(path.join(proj, 'node_modules', 'x', 'i.js'), 'export function z(){}');
  const before_ = json(['status']).data.files;
  json(['sync']);
  assert.equal(json(['status']).data.files, before_);
});

test('argument มีช่องว่างใน path', () => {
  const spaced = path.join(tmp, 'my proj');
  fs.mkdirSync(spaced);
  fs.writeFileSync(path.join(spaced, 'a b.js'), 'export function hi(){}\nhi();\n');
  const d2 = path.join(tmp, 'sp.db');
  const r = spawnSync(process.execPath, [CLI, 'init', spaced, '--db', d2, '--json'], { encoding: 'utf8' });
  assert.equal(r.status, 0);
  const n = spawnSync(process.execPath, [CLI, 'node', 'a b.js', '--db', d2], { encoding: 'utf8' });
  assert.match(n.stdout, /export function hi/);
});

// ---------------------------------------------------------------- regression หลัง Verifier รอบ 1
function mkProject(name, files) {
  const dir = path.join(tmp, name);
  for (const [rel, text] of Object.entries(files)) {
    const p = path.join(dir, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, text);
  }
  const d = path.join(tmp, `${name}.db`);
  const r = spawnSync(process.execPath, [CLI, 'init', dir, '--db', d, '--json'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const cli = (args) => {
    const x = spawnSync(process.execPath, [CLI, ...args, '--db', d], { encoding: 'utf8' });
    return { code: x.status, out: x.stdout, err: x.stderr };
  };
  return { dir, db: d, cli, json: (args) => { const x = cli([...args, '--json']); return { ...x, data: x.out ? JSON.parse(x.out) : null }; } };
}

test('local variable/parameter/ฟังก์ชันซ้อน ไม่ถูกโยงไปฟังก์ชันชื่อเดียวกันในไฟล์/ภาษาอื่น (global-unique ผิด)', () => {
  const p = mkProject('shadow', {
    'lib.mjs': 'export function use(build) { return build(); }\nexport function loc() { const row = () => 1; return row(); }\nexport function nested() { function seed() {} seed(); }\n',
    'other.mjs': 'export function build() {}\nexport function row() {}\nexport function seed() {}\n',
    'tools/build_seed.py': 'def build():\n    return 1\n\n\ndef row():\n    return 2\n\n\ndef seed():\n    return 3\n',
    'py_use.py': 'def f(build):\n    build()\n\n\ndef g():\n    row = lambda: 1\n    row()\n',
    'lib.test.mjs': "import { use, loc, nested } from './lib.mjs';\nuse(() => 1); loc(); nested();\nfunction mine() { build(); row(); seed(); }\n",
  });
  for (const fn of ['other.mjs:build', 'other.mjs:row', 'other.mjs:seed', 'tools/build_seed.py:build', 'tools/build_seed.py:row', 'tools/build_seed.py:seed']) {
    assert.equal(p.json(['callers', fn]).data.callers.length, 0, `callers ของ ${fn} ต้องว่าง`);
  }
  // module-based test ที่ไม่ import อะไรจากไฟล์เหล่านั้น: ห้ามมี edge global-unique
  assert.equal(p.cli(['affected', 'other.mjs']).out.trim(), '');
  assert.equal(p.cli(['affected', 'tools/build_seed.py']).out.trim(), '');
  const st = p.json(['status']).data;
  assert.equal(st.callEdgesUnresolved, 0);
});

test('global-unique ใช้ได้เฉพาะสคริปต์ browser (html/<script src>) และ impact/affected ตัด edge conf < 0.8 โดยดีฟอลต์ + --min-conf', () => {
  assert.equal(json(['impact', 'render']).data.symbols.length, 0); // boot->render เป็น global-unique 0.5
  assert.equal(json(['impact', 'render', '--min-conf', '0.4']).data.symbols.length, 1);
  assert.ok(json(['callers', 'render']).data.callers.length === 1); // callers ยังแสดงทั้งหมดพร้อมแท็ก ~0.50
  // call edge conf 0.5 ไม่ทำให้ไฟล์ที่ไม่ได้ import ถูกนับเป็น dependent
  const p = mkProject('script-only', {
    'a.js': 'function helper() {}\n',
    'b.js': 'function user() { helper(); }\n', // ไม่ถูกโหลดด้วย <script src> => ไม่ใช่ script context
    'page.html': '<script src="a.js"></script>\n<script>\nfunction go() { helper(); }\n</script>\n',
    'tests/b.test.js': "import './x.js';\n",
  });
  assert.equal(p.json(['callers', 'helper']).data.callers.length, 1);
  assert.equal(p.json(['callers', 'helper']).data.callers[0].src_path, 'page.html');
  assert.deepEqual(p.json(['affected', 'a.js', '--filter', '*.js']).data.affected, ['a.js']); // เฉพาะตัวมันเอง ไม่มี b.js
  assert.deepEqual(p.json(['affected', 'a.js', '--filter', '*.html']).data.affected, ['page.html']);
});

test('init --db ชี้ไฟล์ที่ไม่ใช่ LungGraph: error ไทย exit 2 และไฟล์ต้องไม่ถูกแตะ', () => {
  const txt = path.join(tmp, 'precious.txt');
  fs.writeFileSync(txt, 'ข้อมูลสำคัญ do not delete');
  const r = spawnSync(process.execPath, [CLI, 'init', proj, '--db', txt], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /ไม่ใช่ฐานข้อมูล LungGraph/);
  assert.equal(fs.readFileSync(txt, 'utf8'), 'ข้อมูลสำคัญ do not delete');
  // SQLite อื่นที่ไม่ใช่ของ LungGraph
  const other = path.join(tmp, 'other.sqlite');
  const x = new DatabaseSync(other); x.exec('CREATE TABLE t(a); INSERT INTO t VALUES (1);'); x.close();
  const size = fs.statSync(other).size;
  const r2 = spawnSync(process.execPath, [CLI, 'init', proj, '--db', other], { encoding: 'utf8' });
  assert.equal(r2.status, 2);
  assert.equal(fs.statSync(other).size, size);
  // โฟลเดอร์
  assert.equal(spawnSync(process.execPath, [CLI, 'init', proj, '--db', tmp], { encoding: 'utf8' }).status, 2);
  // init ซ้ำบน DB ของ LungGraph จริง ต้องทำได้
  assert.equal(spawnSync(process.execPath, [CLI, 'init', proj, '--db', db], { encoding: 'utf8' }).status, 0);
});

test('explore: นับ truncated ถูกต้อง, ไม่เกิน --max-lines, ปิด code fence', () => {
  const total = json(['explore', 'run helper main fmt step', '--limit', '5']).data.results.length;
  assert.ok(total >= 4);
  for (const ml of [10, 20, 30]) {
    const r = run(['explore', 'run helper main fmt step', '--limit', '5', '--max-lines', String(ml)]);
    const lines = r.out.replace(/\n$/, '').split('\n');
    assert.ok(lines.length <= ml, `max-lines ${ml} แต่ได้ ${lines.length}`);
    assert.equal(lines.filter((l) => l.startsWith('```')).length % 2, 0, 'fence ต้องปิด');
    const heads = lines.filter((l) => /^## \d+\./.test(l)).length;
    const m = /ไม่ได้แสดงอีก (\d+) symbol/.exec(r.out);
    assert.equal(heads + (m ? Number(m[1]) : 0), total, `ml=${ml}: แสดง ${heads} + ตัด ${m?.[1] ?? 0} ต้องเท่า ${total}`);
    assert.match(r.out, /ตัดผลตาม --max-lines/);
  }
  const big = run(['explore', 'run helper main fmt step', '--limit', '5', '--max-lines', '500']);
  assert.doesNotMatch(big.out, /ตัดผลตาม/);
});

test('node --max-lines จำกัดทั้ง output (รวมรายชื่อ symbol/callers) และปิด fence', () => {
  for (const ml of [8, 15, 25]) {
    const r = run(['node', 'helper', '--max-lines', String(ml)]); // helper มี 2 นิยาม
    const lines = r.out.replace(/\n$/, '').split('\n');
    assert.ok(lines.length <= ml, `node ml=${ml} ได้ ${lines.length}`);
    assert.equal(lines.filter((l) => l.startsWith('```')).length % 2, 0);
  }
  const f = run(['node', 'src/util.js', '--max-lines', '10']);
  assert.ok(f.out.replace(/\n$/, '').split('\n').length <= 10);
});

test('secret filter ตรงสเปก: secret_*/credentials_* /my-secrets.js ไม่ถูก index แต่ secretary.js ยังเข้า', () => {
  const p = mkProject('secrets', { 'ok.js': 'export function ok() {}\n' });
  for (const n of ['secret_config.js', 'credentials_prod.js', 'my-secrets.js', 'app.credentials.js', 'secret.js', '.env.production.js']) fs.writeFileSync(path.join(p.dir, n), 'export const k = 1;');
  fs.writeFileSync(path.join(p.dir, 'secretary.js'), 'export function sec() {}\n');
  assert.equal(p.json(['sync']).data.added, 1); // เฉพาะ secretary.js
  assert.equal(p.json(['status']).data.files, 2);
});

test('affected: ไม่พบ seed เลย -> exit 1; พบบางตัว -> exit 0; พบแต่ไม่มี test -> exit 0', () => {
  const none = run(['affected', 'no/such.js']);
  assert.equal(none.code, 1);
  assert.match(none.err, /ไม่พบไฟล์ที่ระบุในดัชนีเลย/);
  assert.equal(json(['affected', 'no/such.js']).code, 1);
  const some = run(['affected', 'no/such.js', 'src/util.js']);
  assert.equal(some.code, 0);
  assert.match(some.err, /ไม่พบในดัชนี: no\/such\.js/);
  assert.equal(run(['affected', 'src/index.js']).code, 0); // พบ seed แต่ไม่มี test ที่พึ่งพา
});
