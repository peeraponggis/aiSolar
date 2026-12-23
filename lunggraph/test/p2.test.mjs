import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { parseTypeText, scanTypedefs } from '../src/types.mjs';
import { scc } from '../src/query.mjs';
import { extractSql, maskSql } from '../src/extract-sql.mjs';
import { runCommand } from '../src/commands.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(HERE, '..', 'src', 'cli.mjs');
let tmp;

before(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lunggraph-p2-')); });
after(() => { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });

function mk(name, files, env = {}) {
  const dir = path.join(tmp, name);
  for (const [rel, text] of Object.entries(files)) { const p = path.join(dir, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); }
  const db = path.join(tmp, `${name}.db`);
  const cli = (args, e = {}) => { const r = spawnSync(process.execPath, [CLI, ...args, '--db', db], { encoding: 'utf8', env: { ...process.env, ...env, ...e } }); return { code: r.status, out: r.stdout, err: r.stderr }; };
  const init = spawnSync(process.execPath, [CLI, 'init', dir, '--db', db, '--json'], { encoding: 'utf8', env: { ...process.env, ...env } });
  assert.equal(init.status, 0, init.stderr);
  const json = (args, e) => { const r = cli([...args, '--json'], e); return { ...r, data: r.out ? JSON.parse(r.out) : null }; };
  return { dir, db, cli, json };
}
const callerNames = (p, sym, minConf) => p.json(['callers', sym, ...(minConf !== undefined ? ['--min-conf', String(minConf)] : [])]).data.callers.map((c) => `${c.src_qname}@${c.src_path}:${c.line}${c.reason ? '#' + c.reason : ''}`);

// ---------------------------------------------------------------- 1. type parser
test('parseTypeText: union/nullable/array/generic/import()/Python', () => {
  assert.deepEqual(parseTypeText('Foo').names.map((n) => n.name), ['Foo']);
  assert.deepEqual(parseTypeText('?Foo').names.map((n) => n.name), ['Foo']);
  assert.deepEqual(parseTypeText('Foo|null|undefined').names.map((n) => n.name), ['Foo']);
  assert.deepEqual(parseTypeText('(Foo|Bar)').names.map((n) => n.name), ['Foo', 'Bar']);
  assert.deepEqual(parseTypeText('Foo<string>').names.map((n) => n.name), ['Foo']);
  const arr = parseTypeText('Foo[]'); assert.equal(arr.names.length, 0); assert.equal(arr.container, true);
  assert.equal(parseTypeText('Array<Foo>').container, true);
  assert.equal(parseTypeText('Set<Foo>').names.length, 0);
  assert.deepEqual(parseTypeText("import('./x.js').Foo"), { names: [{ name: 'Foo', spec: './x.js' }], typed: true, container: false });
  assert.deepEqual(parseTypeText('Optional[Foo]').names.map((n) => n.name), ['Foo']);
  assert.deepEqual(parseTypeText('Foo | None').names.map((n) => n.name), ['Foo']);
  assert.deepEqual(parseTypeText('"Foo"').names.map((n) => n.name), ['Foo']);
  assert.deepEqual(parseTypeText('List[Foo]').names, []);
  assert.deepEqual(parseTypeText('Promise<Foo>', { unwrapPromise: true }).names.map((n) => n.name), ['Foo']);
  assert.equal(parseTypeText('Promise<Foo>').names.length, 0);
  assert.equal(parseTypeText('string').typed, true); assert.equal(parseTypeText('string').names.length, 0);
  assert.equal(parseTypeText('').typed, false);
  assert.deepEqual(scanTypedefs('/** @typedef {import("./a.js").Foo} Eng */\n/** @typedef {{a: number}} Pt */').map((x) => x.name), ['Eng']);
});

// ---------------------------------------------------------------- 2. JSDoc / TS / Python / new / return type
const ENGINE = 'export class SyncEngine {\n  saveProject(p) { return p; }\n  flush() {}\n  pendingCount() { return 0; }\n}\nexport class Other { saveProject() {} flush() {} }\n'
  + '/** @returns {SyncEngine} */\nexport function makeEngine() { return new SyncEngine(); }\n/** @returns {Promise<SyncEngine>} */\nexport async function makeAsync() { return new SyncEngine(); }\n';

test('JSDoc @param/@type/@returns + TS annotation + new + typedef alias: จับ method ผ่านตัวแปร (เคส migrate.js importLegacy(sync))', () => {
  const p = mk('types1', {
    'engine.js': ENGINE,
    'migrate.js': "import { makeEngine, makeAsync } from './engine.js';\n"
      + '/**\n * @param {import("./engine.js").SyncEngine} sync\n * @param {object} state\n */\n'
      + 'export async function importLegacy(sync, state) {\n  await sync.saveProject(state);\n  const n = await sync.pendingCount();\n  sync.flush();\n}\n'
      + '/** @param {SyncEngine|null} s */\nexport function viaUnionLocal(s) { s.flush(); }\n' // SyncEngine ไม่ได้ import → ต้องไม่ resolve
      + 'export function viaRet() { const e = makeEngine(); e.flush(); }\n'
      + 'export async function viaRetAwait() { const e = await makeAsync(); e.pendingCount(); }\n'
      + '/** @param {string} str @param {Array<object>} list */\nexport function prim(str, list) { str.flush(); list.flush(); }\n'
      + '/** @typedef {import("./engine.js").SyncEngine} Eng */\n/** @param {Eng} a */\nexport function viaAlias(a) { a.pendingCount(); }\n'
      + '/** @type {import("./engine.js").Other} */\nconst shared = make();\nexport function viaType() { shared.saveProject(); }\nfunction make() { return null; }\n',
    'ts1.ts': "import { SyncEngine, Other } from './engine.js';\nexport function f(x: SyncEngine, y?: Other | null) { x.saveProject(1); y!.flush(); const z = new SyncEngine(); z.pendingCount(); }\n",
    'p.py': 'from typing import Optional\nclass Eng:\n    def go(self): pass\n    def stop(self): pass\ndef mk() -> Eng:\n    return Eng()\ndef f(x: Eng, y: Optional[Eng] = None):\n    x.go()\n    z = Eng()\n    z.stop()\n    w = mk()\n    w.go()\n',
  });
  // saveProject: importLegacy (jsdoc) + ts f(x) ; ไม่มี Other.saveProject ปน (ts y!.flush เป็น Other.flush)
  const sp = callerNames(p, 'SyncEngine.saveProject');
  assert.deepEqual(sp, ['importLegacy@migrate.js:7#jsdoc-type', 'f@ts1.ts:2#ts-type']);
  const pc = callerNames(p, 'SyncEngine.pendingCount');
  assert.ok(pc.some((x) => x.startsWith('importLegacy@migrate.js:8#jsdoc-type')));
  assert.ok(pc.some((x) => x.startsWith('viaRetAwait@migrate.js:') && x.endsWith('#return-type')), 'await makeAsync() → Promise<SyncEngine> unwrap');
  assert.ok(pc.some((x) => x.startsWith('viaAlias@migrate.js:') && x.endsWith('#jsdoc-type')), '@typedef alias');
  assert.ok(pc.some((x) => x.startsWith('f@ts1.ts:2') && x.endsWith('#local-new')), 'const z = new X()');
  const fl = callerNames(p, 'SyncEngine.flush');
  assert.ok(fl.some((x) => x.startsWith('importLegacy@migrate.js:9#jsdoc-type')));
  assert.ok(fl.some((x) => x.startsWith('viaRet@migrate.js:') && x.endsWith('#return-type')));
  assert.ok(!fl.some((x) => x.startsWith('viaUnionLocal')), 'ชนิดที่ไม่ได้ import ในไฟล์นั้น ห้าม resolve');
  assert.ok(!fl.some((x) => x.startsWith('prim@')), 'string / Array<object> ห้ามไปจับ method ของ class');
  const of = callerNames(p, 'Other.flush');
  assert.deepEqual(of, ['f@ts1.ts:2#ts-type']);
  assert.ok(callerNames(p, 'Other.saveProject').some((x) => x.startsWith('viaType@migrate.js:') && x.endsWith('#jsdoc-type')), '@type บนตัวแปร');
  // Python annotation / x = Cls() / x = f() -> Cls
  assert.deepEqual(callerNames(p, 'Eng.go'), ['f@p.py:8#py-annotation', 'f@p.py:12#return-type']);
  assert.deepEqual(callerNames(p, 'Eng.stop'), ['f@p.py:10#py-new']);
  // JSDoc confidence = 0.8 (นับใน impact เริ่มต้น); return-type 0.75 ไม่นับ
  const cs = p.json(['callers', 'SyncEngine.saveProject']).data.callers;
  assert.equal(cs.find((c) => c.reason === 'jsdoc-type').confidence, 0.8);
  assert.ok(p.json(['impact', 'SyncEngine.saveProject']).data.symbols.some((s) => s.qname === 'importLegacy'));
  assert.ok(!p.json(['impact', 'SyncEngine.pendingCount']).data.symbols.some((s) => s.qname === 'viaRetAwait'));
  // typed-non-project ถูกนับแยก (ไม่ทิ้งเงียบ)
  const st = p.json(['status']).data;
  assert.ok(st.callUnknown.byReason['typed-non-project'] >= 2);
  assert.ok(st.typedReceiverEdges >= 8);
});

test('union JSDoc: conf 0.6 ต่อ candidate + ไม่นับใน impact; shadow ด้วยตัวแปรอื่นไม่โยง', () => {
  const p = mk('types2', {
    'a.js': 'export class A { run() {} }\nexport class B { run() {} }\n',
    'u.js': "import { A, B } from './a.js';\n/** @param {A|B} x */\nexport function u(x) { x.run(); }\n/** @param {A} x */\nexport function shadow(x) { { const x = other(); x.run(); } }\nfunction other() { return {}; }\n",
  });
  const cs = p.json(['callers', 'A.run']).data.callers;
  assert.ok(!cs.some((c) => c.src_qname === 'shadow'), 'พารามิเตอร์ที่ถูกประกาศทับด้วยตัวแปรชื่อเดียวกันในฟังก์ชัน = ไม่แน่ใจ ห้ามโยง');
  const u = cs.filter((c) => c.src_qname === 'u'); assert.equal(u.length, 1); assert.equal(u[0].confidence, 0.6);
  assert.ok(p.json(['callers', 'B.run']).data.callers.some((c) => c.src_qname === 'u'));
  assert.deepEqual(p.json(['impact', 'A.run']).data.symbols.map((s) => s.qname), []); // 0.6 ไม่นับ
});

// ---------------------------------------------------------------- 3. package.json exports/imports/workspaces
test('package.json: workspace alias + exports (conditions/pattern/null) + imports (#alias) + self-reference', () => {
  const p = mk('pkgs', {
    'package.json': '{"name":"root","private":true,"workspaces":["packages/*"]}',
    'packages/core/package.json': '{"name":"@acme/core","exports":{".":{"types":"./x.d.ts","import":"./dist/index.js"},"./util/*":"./src/util-*.js","./internal":null},"imports":{"#own":"./src/own.js"}}',
    'packages/core/src/index.js': 'export function coreFn() { return 1; }\n',
    'packages/core/src/util-str.js': 'export function strFn() { return 2; }\n',
    'packages/core/src/own.js': 'export function ownFn() {}\n',
    'packages/core/src/internal.js': 'export function hidden() {}\n',
    'packages/core/src/uses.js': "import { ownFn } from '#own';\nimport { coreFn } from '@acme/core';\nexport function u() { ownFn(); coreFn(); }\n",
    'packages/app/package.json': '{"name":"@acme/app","imports":{"#cfg":{"default":"./src/cfg.js"}}}',
    'packages/app/src/cfg.js': 'export function cfg() {}\n',
    'packages/app/src/main.js': "import { coreFn } from '@acme/core';\nimport { strFn } from '@acme/core/util/str';\nimport { cfg } from '#cfg';\nimport { hidden } from '@acme/core/internal';\nimport x from 'lodash';\nexport function main() { coreFn(); strFn(); cfg(); hidden(); }\n",
  });
  assert.deepEqual(callerNames(p, 'coreFn').map((x) => x.split('@')[0]).sort(), ['main', 'u']); // dist/index.js → ซอร์ส src/index.js
  assert.deepEqual(callerNames(p, 'strFn').map((x) => x.split('@')[0]), ['main']);
  assert.deepEqual(callerNames(p, 'ownFn').map((x) => x.split('@')[0]), ['u']);
  assert.deepEqual(callerNames(p, 'cfg').map((x) => x.split('@')[0]), ['main']);
  assert.deepEqual(callerNames(p, 'hidden'), [], 'exports ที่เป็น null = ห้าม import จากภายนอก');
  const aff = p.json(['affected', 'packages/core/src/index.js', '--filter', '*.js']).data.affected;
  assert.ok(aff.includes('packages/app/src/main.js') && aff.includes('packages/core/src/uses.js'));
  // แก้ package.json = ทำให้ sync resolve ใหม่ (cfg เป็นไฟล์ที่ index)
  fs.writeFileSync(path.join(p.dir, 'packages/core/package.json'), '{"name":"@acme/core","exports":{".":"./src/own.js"}}');
  const s = p.json(['sync']).data; assert.equal(s.changed, 1);
  assert.deepEqual(callerNames(p, 'coreFn').map((x) => x.split('@')[0]), []);
  assert.deepEqual(callerNames(p, 'ownFn'), [], 'ลบ imports ออกจาก package.json แล้ว #own ต้อง resolve ไม่ได้');
  assert.equal(p.json(['status']).data.languages.cfg, 3);
});

// ---------------------------------------------------------------- 4. SQL
const SCHEMA = '-- from comment REFERENCES fake\ncreate schema if not exists boq;\ncreate table if not exists boq.projects (\n  id uuid primary key,\n  name text -- comment from nowhere\n);\n'
  + "create table boq.lines (\n  id serial primary key,\n  project_id uuid references boq.projects(id) on delete cascade,\n  owner uuid references auth.users(id), note text default 'x; from boq.fake'\n);\n"
  + 'create index idx_lines_project on boq.lines(project_id);\ncreate or replace view boq.v_lines as\n  select l.*, p.name from boq.lines l join boq.projects p on p.id = l.project_id;\n'
  + 'create policy "read own" on boq.projects for select using (true);\ncreate or replace function boq.total(pid uuid) returns numeric as $$\nbegin\n  return (select count(*) from boq.lines where project_id = pid); -- ; from boq.ghost\nend; $$ language plpgsql;\n'
  + 'create trigger trg_lines before insert on boq.lines for each row execute function boq.total();\nalter table boq.lines add constraint fk2 foreign key (project_id) references boq.projects(id);\n';

test('SQL extractor: table/view/index/function/policy/trigger + refs (comment/string/dollar-quote ไม่หลุด)', () => {
  const r = extractSql(SCHEMA);
  assert.deepEqual(r.symbols.map((s) => `${s.kind}:${s.qname}`), ['table:boq.projects', 'table:boq.lines', 'index:idx_lines_project', 'view:boq.v_lines', 'policy:projects.read own', 'function:boq.total', 'trigger:lines.trg_lines']);
  assert.equal(r.symbols[0].line, 3); assert.equal(r.symbols[0].endLine, 6);
  const names = r.refs.map((x) => `${x.rkind}:${x.name}`);
  assert.ok(names.includes('fk:boq.projects') && names.includes('fk:auth.users') && names.includes('index-on:boq.lines') && names.includes('view-from:boq.lines') && names.includes('view-from:boq.projects'));
  assert.ok(names.includes('policy-on:boq.projects') && names.includes('trigger-on:boq.lines') && names.includes('trigger-exec:boq.total') && names.includes('body:boq.lines'));
  assert.ok(!names.some((x) => /fake|ghost/.test(x)), 'comment/string ห้ามสร้าง ref');
  assert.equal(maskSql("select 'a;b' -- x\n/* y;\n */ ;").text.includes(';'), true);
  assert.equal(maskSql("select 'a;b'").text.includes('a;b'), false);
});

test('SQL ใน index: callers/callees/impact/affected ข้ามไฟล์ (FK, view, seed → schema)', () => {
  const p = mk('sql1', {
    'db/schema.sql': SCHEMA,
    'db/seed.sql': "insert into boq.projects(id,name) values ('x','a;b ''c'' from fake');\ninsert into boq.projects(id,name) values ('y','z');\n",
    'db/dup.sql': 'create table projects (id int);\ncreate table boq.projects (id int);\n',
    'app.js': 'export const x = 1;\n',
  });
  const callers = callerNames(p, 'db/schema.sql:boq.projects').map((x) => x.split('@')[0]);
  assert.ok(['boq.lines', 'boq.v_lines'].every((n) => callers.includes(n)));
  const lines = p.json(['callees', 'db/schema.sql:boq.lines']).data;
  assert.deepEqual(lines.callees.map((c) => c.dst_qname), ['boq.projects']);
  assert.equal(lines.callees[0].dst_path, 'db/schema.sql'); // same-file ชนะ duplicate ในไฟล์อื่น
  assert.deepEqual(lines.unresolved.map((u) => u.name), ['auth.users']);
  assert.match(lines.unresolved[0].reason, /sql-fk-external/);
  assert.ok(callerNames(p, 'boq.total').some((x) => x.startsWith('lines.trg_lines')));
  assert.ok(p.json(['impact', 'db/schema.sql:boq.lines']).data.symbols.some((s) => s.qname === 'boq.v_lines'));
  // seed.sql พึ่งพา schema (dml ref ระดับไฟล์ ambiguous ระหว่าง schema.sql/dup.sql → conf 0.5 ไม่นับ) — ตัวไฟล์ใหม่ที่ไม่ซ้ำเท่านั้นที่ affected
  const st = p.json(['status']).data;
  assert.equal(st.languages.sql, 3);
  assert.ok(st.refEdgesResolved >= 8 && st.refEdgesUnresolved === 1);
  const q = mk('sql2', { 'a/schema.sql': 'create table t (id int);\n', 'b/seed.sql': "insert into t values (1);\n" });
  assert.deepEqual(q.json(['affected', 'a/schema.sql', '--filter', '*.sql']).data.affected, ['a/schema.sql', 'b/seed.sql']);
  // แก้ไฟล์ .sql แล้ว sync
  fs.appendFileSync(path.join(q.dir, 'a/schema.sql'), 'create view v as select * from t;\n');
  assert.equal(q.json(['sync']).data.changed, 1);
  assert.ok(q.json(['callers', 't']).data.callers.some((c) => c.src_qname === 'v'));
});

// ---------------------------------------------------------------- 5. ความทนทาน
test('Tarjan iterative: ring/โซ่ยาว 200,000 โหนดไม่ stack overflow และผลถูก', () => {
  const N = 200000;
  const adj = new Map(); const nodes = [];
  for (let i = 0; i < N; i++) { nodes.push(i); adj.set(i, [(i + 1) % N]); }
  const comps = scc(nodes, adj);
  assert.equal(comps.length, 1); assert.equal(comps[0].length, N);
  // โซ่เส้นตรง (ไม่มี cycle) ลึกมาก + cycle เล็กท้ายโซ่
  const adj2 = new Map(); for (let i = 0; i < N; i++) adj2.set(i, i + 1 < N ? [i + 1] : []);
  adj2.set(N - 1, [N - 2]);
  const comps2 = scc([...adj2.keys()], adj2);
  assert.equal(comps2.length, 1); assert.deepEqual(comps2[0].sort((a, b) => a - b), [N - 2, N - 1]);
  // กราฟซับซ้อนเล็ก เทียบกับคำตอบที่ทราบ: {0,1,2} และ {3,4}; 5 โดดเดี่ยว
  const g = new Map([[0, [1]], [1, [2]], [2, [0, 3]], [3, [4]], [4, [3, 5]], [5, []]]);
  assert.deepEqual(scc([0, 1, 2, 3, 4, 5], g).map((c) => c.sort()).sort((a, b) => a[0] - b[0]), [[0, 1, 2], [3, 4]]);
});

test('ปิด DB เสมอเมื่อ error (ไม่รั่ว handle): ลบไฟล์ DB ได้ทันทีหลัง die กลางคำสั่ง', () => {
  const p = mk('leak', { 'a.js': 'export function a() {}\n' });
  for (let i = 0; i < 5; i++) {
    assert.throws(() => runCommand('cycles', { db: p.db, level: 'bad' }, []), /level/);
    assert.throws(() => runCommand('export', { db: p.db, format: 'xml' }, []), /format/);
    assert.throws(() => runCommand('export', { db: p.db, limit: '0' }, []), /limit/);
    const r = runCommand('node', { db: p.db }, ['ไม่มีจริง']); assert.equal(r.exitCode, 1);
  }
  // บน Windows ไฟล์ที่ยังเปิดอยู่ลบไม่ได้ — ถ้ารั่วบรรทัดนี้จะ throw EBUSY/EPERM
  for (const s of ['', '-wal', '-shm']) fs.rmSync(p.db + s, { force: true });
  assert.equal(fs.existsSync(p.db), false);
  // schema ไม่ตรง: openDb ปิด handle ก่อน die
  const old = path.join(tmp, 'old-schema.db'); const x = new DatabaseSync(old); x.exec("CREATE TABLE meta(key TEXT PRIMARY KEY, value TEXT); INSERT INTO meta VALUES('schema_version','2')"); x.close();
  assert.throws(() => runCommand('status', { db: old }, []), /schema/);
  fs.rmSync(old, { force: true });
  assert.equal(fs.existsSync(old), false);
});

test('ไม่มี Python: ไฟล์ .py ไม่ถูก mark ว่าไม่เปลี่ยน — sync รอบถัดไปลองใหม่และได้ symbol (+ status แจ้งไฟล์ที่รอ)', () => {
  const dir = path.join(tmp, 'nopy'); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'm.py'), 'def hello():\n    return 1\n\n\ndef caller():\n    return hello()\n');
  fs.writeFileSync(path.join(dir, 'a.js'), 'export function j() {}\n');
  const db = path.join(tmp, 'nopy.db');
  const run = (args, env = {}) => spawnSync(process.execPath, [CLI, ...args, '--db', db, '--json'], { encoding: 'utf8', env: { ...process.env, ...env } });
  const env = { LUNGGRAPH_PY: 'python-ที่-ไม่มี-อยู่-จริง' };
  const i = run(['init', dir], env); assert.equal(i.status, 0, i.stderr);
  const st1 = JSON.parse(run(['status'], env).stdout);
  assert.equal(st1.filesPyPending, 1);
  assert.equal(JSON.parse(run(['callers', 'hello'], env).stdout).error, 'not-found');
  // sync ขณะยังไม่มี Python → ยังลองใหม่ (changed 1) ไม่ใช่ unchanged
  const s1 = JSON.parse(run(['sync'], env).stdout); assert.equal(s1.changed, 1); assert.equal(s1.unchanged, 1);
  // Python กลับมา → sync ได้ symbol
  const s2 = JSON.parse(run(['sync']).stdout); assert.equal(s2.changed, 1);
  const st2 = JSON.parse(run(['status']).stdout);
  assert.equal(st2.filesPyPending, 0); assert.equal(st2.stale.pyPending, 0);
  assert.equal(JSON.parse(run(['callers', 'hello']).stdout).callers[0].src_qname, 'caller');
  assert.equal(JSON.parse(run(['sync']).stdout).changed, 0); // เสร็จแล้วไม่ลองซ้ำ
});

// ---------------------------------------------------------------- 6. export / diff
test('export: Mermaid / GraphML / JSON ตาม scope (ทั้งหมด/ไฟล์/symbol) + --limit + --out', () => {
  const p = mk('exp', {
    'a.js': "import { b } from './b.js';\nexport function a() { b(); }\n",
    'b.js': "import { c } from './c.js';\nexport function b() { c(); }\n",
    'c.js': 'export function c() {}\n',
    'x.js': "export function x() { return '<&>\"'; }\n",
  });
  const mer = p.cli(['export']).out;
  assert.match(mer, /^graph LR/);
  assert.match(mer, /\["a\.js"\]/); assert.doesNotMatch(mer, /x\.js/); // x.js ไม่มี edge → ไม่เข้าภาพรวม
  assert.match(mer, /-->\|import\|/);
  const f = p.json(['export', 'b.js', '--depth', '1']).data;
  assert.equal(f.level, 'file'); assert.deepEqual(f.nodes.map((n) => n.label), ['a.js', 'b.js', 'c.js']);
  const s = p.json(['export', 'b', '--format', 'json']).data;
  assert.equal(s.level, 'symbol'); assert.deepEqual(s.nodes.map((n) => n.label).sort(), ['a', 'b', 'c']); assert.equal(s.edges.length, 2);
  const lim = p.json(['export', '--limit', '2']).data;
  assert.equal(lim.nodes.length, 2); assert.ok(lim.truncatedNodes >= 1);
  assert.match(p.cli(['export', '--limit', '2']).err, /ตัดผล/);
  const gml = p.cli(['export', 'a', '--format', 'graphml']).out;
  assert.match(gml, /^<\?xml/); assert.match(gml, /<edge id="e0" source=".*" target=/); assert.match(gml, /<\/graphml>/);
  const out = path.join(tmp, 'out', 'g.mmd');
  const w = p.cli(['export', '--out', out]);
  assert.equal(w.code, 0); assert.match(fs.readFileSync(out, 'utf8'), /^graph LR/);
  assert.equal(p.cli(['export', 'ไม่มีจริง']).code, 1);
  assert.equal(p.cli(['export', '--format', 'xml']).code, 2);
  assert.equal(p.cli(['export', '--limit', 'abc']).code, 2);
  assert.ok(!fs.existsSync(path.join(p.dir, '.lunggraph')));
});

test('diff: เทียบ index สองชุด (เพิ่ม/ลบ symbol+edge, ไฟล์) และ exit code', () => {
  const p = mk('dif', { 'a.js': "import { b } from './b.js';\nexport function a() { b(); }\n", 'b.js': 'export function b() {}\n' });
  const oldDb = path.join(tmp, 'dif-old.db');
  fs.copyFileSync(p.db, oldDb);
  fs.writeFileSync(path.join(p.dir, 'a.js'), "import { b, d } from './b.js';\nexport function a() { b(); d(); }\nexport function a2() {}\n");
  fs.writeFileSync(path.join(p.dir, 'b.js'), 'export function b() {}\nexport function d() {}\n');
  fs.writeFileSync(path.join(p.dir, 'n.js'), 'export function n() {}\n');
  assert.equal(p.json(['sync']).data.added, 1);
  const same = spawnSync(process.execPath, [CLI, 'diff', '--old', oldDb, '--new', oldDb], { encoding: 'utf8' });
  assert.equal(same.status, 0);
  const r = spawnSync(process.execPath, [CLI, 'diff', '--old', oldDb, '--new', p.db, '--json'], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  const d = JSON.parse(r.stdout);
  assert.deepEqual(d.files.added, ['n.js']);
  assert.deepEqual(d.symbols.added.sort(), ['a.js::function a2', 'b.js::function d', 'n.js::function n']);
  assert.deepEqual(d.edges.added, ['call|a.js::function a|b.js::function d']);
  assert.deepEqual(d.edges.removed, []);
  assert.equal(spawnSync(process.execPath, [CLI, 'diff', '--old', oldDb], { encoding: 'utf8' }).status, 2);
  const text = spawnSync(process.execPath, [CLI, 'diff', '--old', oldDb, '--new', p.db], { encoding: 'utf8' }).stdout;
  assert.match(text, /ไฟล์ที่เพิ่ม: 1/); assert.match(text, /edge ที่เพิ่ม: 1/);
});

test('status/JSON: callUnknown แยกสาเหตุ (ไม่ทิ้งเงียบ) และ output เดิมยังอยู่', () => {
  const p = mk('unk', {
    'a.js': "import fs from 'node:fs';\nimport { helper } from './b.js';\nexport function a(arg) { fs.readFileSync('x'); arg.push(1); parseInt('1'); helper(); arg.weird(); }\n",
    'b.js': 'export function helper() {}\n',
  });
  const st = p.json(['status']).data;
  assert.equal(st.callEdgesResolved, 1);
  assert.equal(st.callUnknown.byReason['external-package'], 1);
  assert.equal(st.callUnknown.byReason['common-method'], 1);
  assert.equal(st.callUnknown.byReason['unknown-bare'], 1);
  assert.equal(st.callUnknown.byReason['unknown-receiver'], 1);
  assert.equal(st.callUnknown.total, 4);
  assert.equal(st.callsRaw, 5);
  assert.match(p.cli(['status']).out, /call ที่ไม่มี edge: 4 \(/);
  assert.match(p.cli(['init', p.dir]).out, /call ที่ไม่มี edge 4/);
});

// ---------------------------------------------------------------- 7. scalability (synthetic 1,200 ไฟล์)
test('repo สังเคราะห์ 1,200 ไฟล์: init/sync ซ้ำ/auto-sync check ภายในเกณฑ์ และแก้ 1 ไฟล์แล้ว auto-sync ได้ symbol ใหม่', () => {
  const dir = path.join(tmp, 'big'); const N = 1200;
  for (let i = 0; i < N; i++) {
    const imps = []; const calls = [];
    for (const k of [1, 7]) { const j = i - k; if (j >= 0) { imps.push(`import { f${j} } from '../d${j % 40}/m${j}.js';`); calls.push(`f${j}(${i});`); } }
    const p = path.join(dir, `d${i % 40}`, `m${i}.js`); fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, `${imps.join('\n')}\nexport function f${i}(x) { ${calls.join(' ')} return x; }\n`);
  }
  const db = path.join(tmp, 'big.db');
  const t0 = Date.now();
  const init = JSON.parse(spawnSync(process.execPath, [CLI, 'init', dir, '--db', db, '--json'], { encoding: 'utf8' }).stdout);
  assert.equal(init.files, N); assert.equal(init.callEdgesResolved, 2 * N - 8);
  assert.ok(Date.now() - t0 < 30000, `init ช้าเกินไป ${Date.now() - t0} ms`);
  const q = (args) => JSON.parse(spawnSync(process.execPath, [CLI, ...args, '--db', db, '--json'], { encoding: 'utf8' }).stdout);
  const st = q(['status', '--auto-sync']);
  assert.equal(st.autoSync.synced, false); assert.ok(st.autoSync.checkMs < 1000, `check ${st.autoSync.checkMs} ms`);
  assert.equal(q(['sync']).changed, 0);
  fs.appendFileSync(path.join(dir, 'd3', 'm3.js'), 'export function brandNew() { return f2(1); }\n');
  const r = q(['callers', 'f2', '--auto-sync']);
  assert.equal(r.autoSync.synced, true); assert.equal(r.autoSync.changed, 1);
  assert.ok(r.callers.some((c) => c.src_qname === 'brandNew'));
});
