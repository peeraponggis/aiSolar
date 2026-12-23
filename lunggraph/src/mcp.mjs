#!/usr/bin/env node
/**
 * LungGraph MCP server (Phase 1) — JSON-RPC 2.0 ผ่าน stdio (newline-delimited), ไม่มี dependency ภายนอก
 * - เรียก logic เดิมของ CLI แบบ in-process (ไม่ spawn ต่อคำถาม)
 * - stdout ใช้เฉพาะ JSON-RPC; log ทุกอย่างไป stderr
 * - auto-sync: ก่อนตอบทุก tool เช็ก size/mtime; มีไฟล์เปลี่ยนจึง incremental sync (ปิดได้ด้วย --no-auto-sync)
 * เลือก DB: --db > env LUNGGRAPH_DB > (--root | env LUNGGRAPH_ROOT | cwd)/.lunggraph/lunggraph.db
 */
import readline from 'node:readline';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { runCommand } from './commands.mjs';
import { resolveDbPath } from './db.mjs';
import { resolveProjectTarget, registerProject, peekRoot, formatProjects, loadRegistry, findByName, normKey, normRoot, registryPath } from './projects.mjs';
import { VERSION, die } from './util.mjs';

export const SERVER_INFO = { name: 'lunggraph', version: VERSION };
export const SUPPORTED_PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'];

const RULES = 'LungGraph = กราฟโค้ดในเครื่อง (symbol · ใครเรียกใคร · impact · test ที่ได้รับผลกระทบ) — ใช้ก่อนเปิดไฟล์เต็ม/grep เพื่อลด context; '
  + 'ผลมี file:line ให้ไปเปิดต่อเฉพาะจุดที่ต้องการ · ~0.xx = edge ที่เป็น heuristic (ไม่แน่นอน) · '
  + 'ใช้กับโปรเจกต์อื่นได้ทันที: ใส่ project=<absolute path ของโฟลเดอร์โปรเจกต์> หรือชื่อที่ลงทะเบียน (lunggraph_projects ดูรายการ) — ครั้งแรก auto-init ให้; ไม่ระบุ = โปรเจกต์เริ่มต้น · '
  + 'ตอบผู้ใช้เป็นภาษาไทย เรียกผู้ใช้ว่า ลุงพี';

const str = (description, extra = {}) => ({ type: 'string', description, ...extra });
const int = (description, min, max) => ({ type: 'integer', description, minimum: min, maximum: max });
const num = (description, min, max) => ({ type: 'number', description, minimum: min, maximum: max });

// พารามิเตอร์ร่วมของทุก tool ที่ทำงานกับ index: เลือกโปรเจกต์อื่นได้โดยไม่ต้องแก้ config
const PROJECT_ARG = str('โปรเจกต์ที่จะใช้: ชื่อที่ลงทะเบียนไว้ (เช่น "pi-system") หรือ absolute path ของโฟลเดอร์โปรเจกต์ · ไม่ระบุ = โปรเจกต์เริ่มต้นตาม LUNGGRAPH_DB · ถ้าเป็น path ที่ยังไม่มี index จะสร้าง index และลงทะเบียนให้อัตโนมัติ');
/** schema ที่ส่งออก/ใช้ validate — เติมพารามิเตอร์ project ให้ tool ปกติทุกตัว */
export function schemaFor(tool) {
  if (tool.noProject) return tool.inputSchema;
  return { ...tool.inputSchema, properties: { ...(tool.inputSchema.properties ?? {}), project: PROJECT_ARG } };
}

/** นิยามเครื่องมือ: schema + ตัวแปลง args -> (คำสั่ง CLI, opts, pos) + ค่า default ปลอดภัย (จำกัด output) */
export const TOOLS = [
  {
    name: 'lunggraph_status',
    description: 'สถานะ index ของ LungGraph: path DB/root, จำนวนไฟล์/symbol/edge, stale หรือไม่, เวลา sync ล่าสุด. เรียกเมื่อสงสัยว่า index ใช้ได้ไหม. ' + RULES,
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    map: () => ({ cmd: 'status', opts: {}, pos: [] }),
  },
  {
    name: 'lunggraph_explore',
    description: 'ค้นโค้ดเชิงโครงสร้างด้วยคำสำคัญ/ชื่อ symbol (เช่น "round2 formula", "move opportunity"): คืน symbol ที่ตรงที่สุด + snippet (file:line) + callers/callees 1 hop + สรุป impact/test. '
      + 'ใช้เป็นขั้นแรกแทน grep+อ่านไฟล์ทั้งไฟล์. ' + RULES,
    inputSchema: {
      type: 'object',
      properties: {
        query: str('คำค้น: ชื่อฟังก์ชัน/คลาส/คำที่เกี่ยวข้อง (อังกฤษ/ตัวพิมพ์เล็กใหญ่ผสมได้)', { minLength: 1 }),
        limit: int('จำนวน symbol สูงสุด (default 5)', 1, 20),
        maxLines: int('เพดานบรรทัดของ output ทั้งหมด (default 80)', 10, 400),
        snippetLines: int('บรรทัดสูงสุดของ snippet ต่อ symbol (default 12)', 1, 80),
      },
      required: ['query'], additionalProperties: false,
    },
    map: (a) => ({ cmd: 'explore', pos: [a.query], opts: { limit: a.limit ?? 5, 'max-lines': a.maxLines ?? 80, 'snippet-lines': a.snippetLines ?? 12 } }),
  },
  {
    name: 'lunggraph_node',
    description: 'ดูรายละเอียด 1 symbol (ชื่อ, Class.method หรือ "path/file.js:ชื่อ") หรือ 1 ไฟล์: source มีเลขบรรทัด + callers/callees + unresolved. ชื่อซ้ำหลายที่จะแสดงทุกตัว (ระบุ file:name เพื่อเจาะจง). '
      + 'ถ้าเป็นไฟล์ใช้ lines="10-40" เลือกช่วงบรรทัดได้. ' + RULES,
    inputSchema: {
      type: 'object',
      properties: {
        target: str('ชื่อ symbol | Class.method | path/ไฟล์ | path:symbol', { minLength: 1 }),
        lines: str('ช่วงบรรทัด a-b (ใช้กับไฟล์)', { pattern: '^\\d+(-\\d+)?$' }),
        maxLines: int('เพดานบรรทัดของ output ทั้งหมด (default 60)', 10, 400),
        limit: int('จำนวนรายการ callers/callees สูงสุดต่อรายการ (default 10)', 1, 100),
      },
      required: ['target'], additionalProperties: false,
    },
    map: (a) => ({ cmd: 'node', pos: [a.target], opts: { 'max-lines': a.maxLines ?? 60, limit: a.limit ?? 10, ...(a.lines ? { lines: a.lines } : {}) } }),
  },
  {
    name: 'lunggraph_callers',
    description: 'ใครเรียก symbol นี้ (รายการ file:line + ฟังก์ชันผู้เรียก + confidence; <module> = เรียกจากระดับ module เช่น test). ' + RULES,
    inputSchema: {
      type: 'object',
      properties: { symbol: str('ชื่อ symbol | Class.method | path:symbol', { minLength: 1 }), limit: int('default 30', 1, 500), minConf: num('ซ่อน edge ที่ conf ต่ำกว่านี้ (default 0 = แสดงทั้งหมด)', 0, 1) },
      required: ['symbol'], additionalProperties: false,
    },
    map: (a) => ({ cmd: 'callers', pos: [a.symbol], opts: { limit: a.limit ?? 30, 'min-conf': a.minConf ?? 0 } }),
  },
  {
    name: 'lunggraph_callees',
    description: 'symbol นี้เรียกอะไรบ้าง (file:line ของเป้าหมาย + unresolved ที่จับคู่ไม่ได้ชัด). ' + RULES,
    inputSchema: {
      type: 'object',
      properties: { symbol: str('ชื่อ symbol | Class.method | path:symbol', { minLength: 1 }), limit: int('default 30', 1, 500), minConf: num('ซ่อน edge ที่ conf ต่ำกว่านี้ (default 0)', 0, 1) },
      required: ['symbol'], additionalProperties: false,
    },
    map: (a) => ({ cmd: 'callees', pos: [a.symbol], opts: { limit: a.limit ?? 30, 'min-conf': a.minConf ?? 0 } }),
  },
  {
    name: 'lunggraph_impact',
    description: 'ถ้าแก้ symbol หรือไฟล์นี้ จะกระทบอะไร: ผู้เรียกทางตรง/ทางอ้อมตาม depth, ไฟล์ที่เกี่ยวข้อง, test ที่ควรรัน (symbol) หรือไฟล์ที่พึ่งพา (ไฟล์). '
      + 'นับเฉพาะ edge ที่มั่นใจ (minConf default 0.8). ' + RULES,
    inputSchema: {
      type: 'object',
      properties: {
        target: str('ชื่อ symbol | path:symbol | path/ไฟล์', { minLength: 1 }),
        depth: int('ความลึกการไล่ย้อน (default 3)', 1, 10),
        limit: int('จำนวนรายการสูงสุด (default 40)', 1, 300),
        minConf: num('confidence ขั้นต่ำของ call edge (default 0.8; ใส่ 0.4 เพื่อรวม heuristic)', 0, 1),
      },
      required: ['target'], additionalProperties: false,
    },
    map: (a) => ({ cmd: 'impact', pos: [a.target], opts: { depth: a.depth ?? 3, limit: a.limit ?? 40, 'min-conf': a.minConf ?? 0.8 } }),
  },
  {
    name: 'lunggraph_affected',
    description: 'จากไฟล์ที่แก้ → รายชื่อไฟล์ test ที่ได้รับผลกระทบ (ไล่ dependents แบบ transitive). ระบุ filter (glob) เพื่อใช้เกณฑ์อื่นแทนไฟล์ test เช่น "**/*.html". '
      + 'ไม่พบไฟล์ที่ระบุเลย = ผลมีเตือน (exitCode 1). ' + RULES,
    inputSchema: {
      type: 'object',
      properties: {
        files: { type: 'array', items: { type: 'string', minLength: 1 }, minItems: 1, maxItems: 200, description: 'path ไฟล์ที่แก้ (สัมพัทธ์ root หรือ absolute)' },
        filter: str('glob กรองผลแทนการตรวจไฟล์ test อัตโนมัติ'),
        depth: int('จำกัดความลึก (default ไม่จำกัด)', 1, 50),
        minConf: num('confidence ขั้นต่ำของ call edge (default 0.8)', 0, 1),
        limit: int('จำนวนไฟล์สูงสุดที่แสดง (default 100; ส่วนที่เกินจะแจ้งจำนวนที่ถูกตัด)', 1, 2000),
      },
      required: ['files'], additionalProperties: false,
    },
    map: (a) => ({ cmd: 'affected', pos: a.files, opts: { ...(a.filter ? { filter: a.filter } : {}), ...(a.depth ? { depth: a.depth } : {}), 'min-conf': a.minConf ?? 0.8, limit: a.limit ?? 100 } }),
  },
  {
    name: 'lunggraph_cycles',
    description: 'หาวงจร dependency (level=file: import วนกัน · level=symbol: call วนกัน). ' + RULES,
    inputSchema: { type: 'object', properties: { level: { type: 'string', enum: ['file', 'symbol'], description: 'default file' }, limit: int('จำนวนกลุ่ม cycle สูงสุดที่แสดง (default 20; สมาชิกต่อกลุ่มแสดงไม่เกิน 30)', 1, 200) }, additionalProperties: false },
    map: (a) => ({ cmd: 'cycles', pos: [], opts: { level: a.level ?? 'file', limit: a.limit ?? 20 } }),
  },
  {
    name: 'lunggraph_export',
    description: 'ส่งออกกราฟย่อยเป็น Mermaid (ค่าเริ่มต้น แปะใน markdown ได้) / GraphML / JSON: target = ไฟล์หรือ symbol (เพื่อนบ้านตาม depth) หรือเว้นว่าง = ทั้งโปรเจกต์ระดับไฟล์ (เลือกโหนดที่ edge มากสุดก่อน). '
      + 'จำกัดจำนวนโหนดด้วย limit (แจ้งจำนวนที่ถูกตัด). ' + RULES,
    inputSchema: {
      type: 'object',
      properties: {
        target: str('ไฟล์หรือ symbol (path/ไฟล์ | ชื่อ | Class.method | path:symbol); ว่าง = ทั้งโปรเจกต์'),
        format: { type: 'string', enum: ['mermaid', 'graphml', 'json'], description: 'default mermaid' },
        level: { type: 'string', enum: ['file', 'symbol'], description: 'default: symbol ถ้า target เป็น symbol ไม่งั้น file' },
        depth: int('ความลึกรอบ target (default 2)', 1, 6),
        limit: int('จำนวนโหนดสูงสุด (default 40)', 1, 300),
        minConf: num('ซ่อน edge ที่ conf ต่ำกว่านี้ (default 0)', 0, 1),
      },
      additionalProperties: false,
    },
    map: (a) => ({ cmd: 'export', pos: a.target ? [a.target] : [], opts: { format: a.format ?? 'mermaid', ...(a.level ? { level: a.level } : {}), depth: a.depth ?? 2, limit: a.limit ?? 40, 'min-conf': a.minConf ?? 0 } }),
  },
  {
    name: 'lunggraph_sync',
    description: 'อัปเดต index (incremental ตาม hash/mtime; full=true = ทำใหม่ทั้งหมดของโปรเจกต์เดิม). ปกติไม่ต้องเรียกเพราะทุก tool ทำ auto-sync อยู่แล้ว. เขียนเฉพาะฐานข้อมูล index ไม่แตะซอร์ส.',
    inputSchema: { type: 'object', properties: { full: { type: 'boolean', description: 'ทำใหม่ทั้งหมด' } }, additionalProperties: false },
    map: (a) => ({ cmd: 'sync', pos: [], opts: { full: !!a.full } }),
    noAutoSync: true,
  },
  {
    name: 'lunggraph_projects',
    description: 'รายการโปรเจกต์ที่ LungGraph รู้จัก: โปรเจกต์เริ่มต้น + โปรเจกต์อื่นที่ลงทะเบียนไว้ (root, path DB, มี index หรือยัง) พร้อมวิธีใช้กับโปรเจกต์อื่น. ' + RULES,
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    noProject: true,
    handler: (a, ctx) => ({ text: ctx.projectsText() }),
  },
  {
    name: 'lunggraph_init',
    description: 'สร้าง/อัปเดต index ของโปรเจกต์อื่นแล้วลงทะเบียนชื่อไว้ (ครั้งแรก = สร้าง index ทั้งโปรเจกต์; ถ้ามี index อยู่แล้วและ full ไม่ใช่ true = sync เฉพาะที่เปลี่ยน) — หลังจากนี้ tool อื่นใส่ project = ชื่อหรือ path ได้เลย. ปกติไม่ต้องเรียกเอง เพราะ tool อื่น auto-init ให้เมื่อส่ง project เป็น path. ' + RULES,
    inputSchema: {
      type: 'object',
      properties: {
        path: str('โฟลเดอร์โปรเจกต์ (absolute หรือ relative)', { minLength: 1 }),
        name: str('ชื่อสั้นไว้เรียกแทน path (ไม่บังคับ; default = ชื่อโฟลเดอร์)'),
        full: { type: 'boolean', description: 'true = สร้าง index ใหม่ทั้งหมด (แทน index เดิมของโปรเจกต์นี้)' },
      },
      required: ['path'], additionalProperties: false,
    },
    noProject: true,
    handler: (a, ctx) => ctx.initProject(a),
  },
];

// ---------------------------------------------------------------- validator แบบเล็ก (พอสำหรับ schema ข้างบน)
export function validateArgs(schema, args) {
  const errs = [];
  if (args === undefined || args === null) args = {};
  if (typeof args !== 'object' || Array.isArray(args)) return ['arguments ต้องเป็น object'];
  for (const k of schema.required ?? []) if (args[k] === undefined) errs.push(`ขาดพารามิเตอร์ "${k}"`);
  for (const [k, v] of Object.entries(args)) {
    const p = schema.properties?.[k];
    if (!p) { if (schema.additionalProperties === false) errs.push(`ไม่รู้จักพารามิเตอร์ "${k}"`); continue; }
    if (p.type === 'string') {
      if (typeof v !== 'string') { errs.push(`"${k}" ต้องเป็นข้อความ`); continue; }
      if (p.minLength && v.trim().length < p.minLength) errs.push(`"${k}" ห้ามว่าง`);
      if (p.pattern && !new RegExp(p.pattern).test(v)) errs.push(`"${k}" รูปแบบไม่ถูกต้อง (${p.pattern})`);
      if (p.enum && !p.enum.includes(v)) errs.push(`"${k}" ต้องเป็นหนึ่งใน ${p.enum.join('/')}`);
    } else if (p.type === 'integer' || p.type === 'number') {
      if (typeof v !== 'number' || !Number.isFinite(v) || (p.type === 'integer' && !Number.isInteger(v))) { errs.push(`"${k}" ต้องเป็นตัวเลข${p.type === 'integer' ? 'จำนวนเต็ม' : ''}`); continue; }
      if (p.minimum !== undefined && v < p.minimum) errs.push(`"${k}" ต้อง ≥ ${p.minimum}`);
      if (p.maximum !== undefined && v > p.maximum) errs.push(`"${k}" ต้อง ≤ ${p.maximum}`);
    } else if (p.type === 'boolean') {
      if (typeof v !== 'boolean') errs.push(`"${k}" ต้องเป็น true/false`);
    } else if (p.type === 'array') {
      if (!Array.isArray(v)) { errs.push(`"${k}" ต้องเป็น array`); continue; }
      if (p.minItems && v.length < p.minItems) errs.push(`"${k}" ต้องมีอย่างน้อย ${p.minItems} รายการ`);
      if (p.maxItems && v.length > p.maxItems) errs.push(`"${k}" ต้องไม่เกิน ${p.maxItems} รายการ`);
      if (v.some((x) => typeof x !== 'string' || !x.trim())) errs.push(`"${k}" ต้องเป็นรายการข้อความที่ไม่ว่าง`);
    }
  }
  return errs;
}

// ---------------------------------------------------------------- server
export function createServer({ db = null, root = null, autoSync = true, log = (m) => process.stderr.write(`[lunggraph-mcp] ${m}\n`) } = {}) {
  const dbFile = resolveDbPath({ db, root });
  const rootOpt = root ? path.resolve(root) : null;
  log(`index: ${dbFile} · auto-sync: ${autoSync ? 'เปิด' : 'ปิด'}`);

  // ไม่เปิด DB ถ้าไม่จำเป็น (default path ใช้ root จาก meta ตอน open อยู่แล้ว)
  function defaultProject() {
    return { name: null, root: rootOpt, db: dbFile, provided: false };
  }
  function defaultProjectWithRoot() {
    const d = defaultProject();
    if (!d.root) d.root = peekRoot(dbFile);
    return d;
  }

  function failTool(e) {
    if (e.userMessage) return { result: { content: [{ type: 'text', text: e.message }], isError: true, _meta: { exitCode: e.exitCode ?? 2 } } };
    log(`ข้อผิดพลาดภายใน: ${e.stack ?? e}`);
    return { result: { content: [{ type: 'text', text: `เกิดข้อผิดพลาดภายใน: ${e.message}` }], isError: true } };
  }

  const ctx = {
    projectsText: () => formatProjects({ defaultDb: dbFile, defaultRoot: rootOpt }),
    /** lunggraph_init: สร้าง index (หรือ sync ถ้ามีอยู่แล้วและไม่ full) + ลงทะเบียนโปรเจกต์ */
    initProject(a) {
      const rootDir = path.resolve(String(a.path).trim());
      if (!fs.existsSync(rootDir) || !fs.statSync(rootDir).isDirectory()) die(`ไม่พบโฟลเดอร์โปรเจกต์: ${rootDir}`);
      // ตรวจชื่อชนก่อนลงมือ (กัน sync/init ไปแล้วค่อย error)
      if (a.name) {
        const conflict = findByName(loadRegistry(), a.name);
        const sameRoot = conflict && normKey(normRoot(conflict.root)) === normKey(rootDir);
        if (conflict && !sameRoot) die(`ชื่อโปรเจกต์ "${a.name}" ถูกใช้กับ root อื่นแล้ว (${conflict.root}) — เลือกชื่ออื่น หรือใช้ path แทน`);
      }
      const def = defaultProjectWithRoot();
      const target = resolveProjectTarget(rootDir, { defaultDb: dbFile, defaultRoot: def.root });
      const exists = fs.existsSync(target.db);
      const cmdOpts = { db: target.db, root: rootDir };
      const r = exists && !a.full
        ? runCommand('sync', cmdOpts, [])
        : runCommand('init', cmdOpts, [rootDir]);
      const key = registerProject({ name: a.name || target.name || null, root: rootDir, db: target.db });
      const j = r.json ?? {};
      const lines = [r.text || ''];
      lines.push(`📌 ลงทะเบียนโปรเจกต์ "${key}" แล้ว — เรียก tool อื่นด้วย project: "${key}" หรือ project: "${rootDir}"`);
      if (exists && !a.full) lines.push('(มี index อยู่แล้ว → sync เฉพาะไฟล์ที่เปลี่ยน; ใส่ full=true ถ้าต้องการสร้างใหม่ทั้งหมด)');
      return { text: lines.filter(Boolean).join('\n'), meta: { project: { name: key, root: rootDir, db: target.db, autoInit: !exists, full: !!a.full } }, json: j };
    },
  };

  function callTool(name, args) {
    const tool = TOOLS.find((t) => t.name === name);
    if (!tool) return { rpcError: { code: -32602, message: `ไม่รู้จักเครื่องมือ "${name}" (ใช้ tools/list ดูรายการ)` } };
    const errs = validateArgs(schemaFor(tool), args);
    if (errs.length) return { result: { content: [{ type: 'text', text: `พารามิเตอร์ไม่ถูกต้อง: ${errs.join(' · ')}` }], isError: true } };
    const t0 = performance.now();
    if (tool.handler) {
      try {
        const r = tool.handler(args ?? {}, ctx);
        return { result: { content: [{ type: 'text', text: r.text || '(ไม่มีผลลัพธ์)' }], isError: false, _meta: { exitCode: 0, ms: Math.round(performance.now() - t0), ...(r.meta ?? {}) } } };
      } catch (e) { return failTool(e); }
    }
    const m = tool.map(args ?? {});
    const projectArg = !tool.noProject && typeof args?.project === 'string' ? args.project.trim() : '';
    let target = defaultProject();
    let autoInit = null;
    if (projectArg) {
      try {
        const def = defaultProjectWithRoot();
        target = resolveProjectTarget(projectArg, { defaultDb: dbFile, defaultRoot: def.root });
        if (!target.root || !fs.existsSync(target.root) || !fs.statSync(target.root).isDirectory()) die(`ไม่พบโฟลเดอร์โปรเจกต์: ${target.root ?? '(ไม่ทราบ root)'} — ตรวจว่าโฟลเดอร์ยังอยู่ หรือลบโปรเจกต์นี้ออกจาก registry (${registryPath()})`);
        if (!fs.existsSync(target.db)) {
          const ir = runCommand('init', { db: target.db, root: target.root }, [target.root]);
          target.name = registerProject({ name: target.name, root: target.root, db: target.db });
          autoInit = ir;
        } else if (target.source === 'path') {
          target.name = registerProject({ name: target.name, root: target.root, db: target.db });
        }
      } catch (e) { return failTool(e); }
    }
    const opts = { ...m.opts, db: target.db };
    if (target.root && (target.provided || rootOpt)) opts.root = target.root;
    if (autoSync && !tool.noAutoSync) opts['auto-sync'] = true;
    try {
      const r = runCommand(m.cmd, opts, m.pos);
      if (r.autoSync?.skipped) log(`auto-sync ข้ามเพราะ DB ถูกล็อก — ตอบจาก index เดิม (${JSON.stringify(r.autoSync.stale)})`);
      let text = r.text || '';
      if (autoInit) {
        const j = autoInit.json ?? {};
        text = `🆕 สร้าง index ให้โปรเจกต์ "${target.name}" อัตโนมัติ (${j.ms ?? '?'} ms): ไฟล์ ${j.files ?? '?'} · symbol ${j.symbols ?? '?'} · edge ${j.edges ?? '?'}\n${text}`;
      }
      if (projectArg && target.provided && target.name) {
        // บอกโปรเจกต์ที่ใช้เป็นบรรทัดท้ายเฉพาะเมื่อระบุ project (ไม่รบกวน default)
        const tag = target.root ?? target.db;
        text = `${text}\n📁 โปรเจกต์: ${target.name} · ${tag}`;
      }
      if (r.stderr) text = (text ? text + '\n' : '') + r.stderr;
      if (!text) text = m.cmd === 'affected' ? '(ไม่มีไฟล์ test ที่ได้รับผลกระทบ)' : '(ไม่มีผลลัพธ์)';
      const ms = Math.round(performance.now() - t0);
      const meta = { exitCode: r.exitCode ?? 0, ms, autoSync: r.autoSync ?? null };
      if (target.provided) meta.project = { name: target.name, root: target.root, db: target.db, autoInit: !!autoInit };
      return { result: { content: [{ type: 'text', text }], isError: false, _meta: meta } };
    } catch (e) {
      return failTool(e);
    }
  }

  /** คืน response object (หรือ null ถ้าเป็น notification) */
  function handle(msg) {
    const isReq = msg && typeof msg === 'object' && 'id' in msg && msg.id !== null && msg.id !== undefined;
    const reply = (result) => ({ jsonrpc: '2.0', id: msg.id, result });
    const fail = (code, message) => ({ jsonrpc: '2.0', id: isReq ? msg.id : null, error: { code, message } });
    if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return fail(-32600, 'คำขอ JSON-RPC ไม่ถูกต้อง');
    if (!isReq) return null; // notification (เช่น notifications/initialized, notifications/cancelled)
    switch (msg.method) {
      case 'initialize': {
        const want = msg.params?.protocolVersion;
        return reply({
          protocolVersion: SUPPORTED_PROTOCOLS.includes(want) ? want : SUPPORTED_PROTOCOLS[0],
          capabilities: { tools: { listChanged: false } }, serverInfo: SERVER_INFO, instructions: RULES,
        });
      }
      case 'ping': return reply({});
      case 'tools/list': return reply({ tools: TOOLS.map((tool) => ({ name: tool.name, description: tool.description, inputSchema: schemaFor(tool), annotations: { readOnlyHint: tool.name !== 'lunggraph_sync' && tool.name !== 'lunggraph_init', openWorldHint: false } })) });
      case 'tools/call': {
        const p = msg.params;
        if (!p || typeof p.name !== 'string') return fail(-32602, 'ต้องระบุ params.name');
        const out = callTool(p.name, p.arguments);
        return out.rpcError ? fail(out.rpcError.code, out.rpcError.message) : reply(out.result);
      }
      case 'resources/list': return reply({ resources: [] });
      case 'prompts/list': return reply({ prompts: [] });
      default: return fail(-32601, `ไม่รองรับ method "${msg.method}"`);
    }
  }

  function handleLine(line) {
    line = line.trim();
    if (!line) return null;
    let parsed;
    try { parsed = JSON.parse(line); } catch { return { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON ไม่ถูกต้อง (parse error)' } }; }
    if (Array.isArray(parsed)) {
      const rs = parsed.map(handle).filter(Boolean);
      return rs.length ? rs : null;
    }
    return handle(parsed);
  }

  return { handle, handleLine, callTool, dbFile };
}

export function startMcp(opts = {}) {
  const server = createServer(opts);
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on('line', (line) => {
    let out;
    try { out = server.handleLine(line); } catch (e) { process.stderr.write(`[lunggraph-mcp] internal: ${e.stack}\n`); out = { jsonrpc: '2.0', id: null, error: { code: -32603, message: 'ข้อผิดพลาดภายในเซิร์ฟเวอร์' } }; }
    if (out) process.stdout.write(JSON.stringify(out) + '\n');
  });
  rl.on('close', () => { /* stdin ปิด: ปล่อยให้โปรเซสจบเองหลัง flush stdout */ });
  return server;
}

// รันตรง: node src/mcp.mjs [--db <path>] [--root <dir>] [--no-auto-sync]
if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  process.removeAllListeners('warning'); process.on('warning', () => {});
  const a = process.argv.slice(2); const get = (k) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : undefined; };
  startMcp({ db: get('--db'), root: get('--root'), autoSync: !a.includes('--no-auto-sync') });
}
