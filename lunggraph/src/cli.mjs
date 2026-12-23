#!/usr/bin/env node
// LungGraph CLI
import { parseArgs } from 'node:util';
import * as C from './commands.mjs';
import { startMcp } from './mcp.mjs';
import { VERSION } from './util.mjs';

// node:sqlite อาจพิมพ์ ExperimentalWarning ในบางเวอร์ชัน — ปิดเพื่อไม่ให้ปน output
process.removeAllListeners('warning');
process.on('warning', () => {});

const HELP = `LungGraph ${VERSION} — code knowledge graph (local, ไม่ execute โค้ดเป้าหมาย)

ใช้: lunggraph <คำสั่ง> [อาร์กิวเมนต์] [ตัวเลือก]
  init [โฟลเดอร์]        สร้าง index ทั้งหมด (default โฟลเดอร์ปัจจุบัน)
  sync [--full]          อัปเดต index เฉพาะไฟล์ที่เปลี่ยน
  status                 สถานะ index (path, จำนวน, stale/version)
  explore "<คำค้น>"      ค้นหา symbol + snippet + callers/callees + impact สั้น ๆ
  node <symbol|file>     ดู source ของ symbol/ไฟล์ พร้อมความสัมพันธ์
  callers <symbol>       ใครเรียก symbol นี้
  callees <symbol>       symbol นี้เรียกอะไร
  impact <symbol|file>   ผลกระทบย้อนกลับ [--depth N] (default 3)
  affected <ไฟล์...>     ไฟล์ test ที่ได้รับผลกระทบ [--stdin] [--filter <glob>]
  cycles                 หาวงจร dependency [--level file|symbol] (พบ cycle -> exit 1)
  export [ไฟล์|symbol]   ส่งออกกราฟ [--format mermaid|graphml|json] [--level file|symbol] [--depth N] [--limit N] [--out <ไฟล์>]
  diff                   เทียบ index สองชุด --old <db> --new <db> (มีความต่าง -> exit 1)
  projects               รายการโปรเจกต์ที่ลงทะเบียนไว้กับ MCP (root + path DB)
  mcp                    เปิด MCP server (stdio) [--db <path>] [--root <dir>] [--no-auto-sync] — ทุก tool รับ project=<ชื่อ|path> ได้

ตัวเลือกร่วม: --db <path> (หรือ env LUNGGRAPH_DB) · --root <dir> · --json · --limit N · --max-lines N · --min-conf 0..1 · --no-check · --auto-sync (เช็กไฟล์เปลี่ยนแล้ว sync ก่อนตอบ)
exit code: 0 สำเร็จ · 1 ไม่พบผล/พบ cycle · 2 ใช้ผิด/ยังไม่ init`;

const options = {
  db: { type: 'string' }, root: { type: 'string' }, json: { type: 'boolean' }, depth: { type: 'string' }, limit: { type: 'string' },
  'max-lines': { type: 'string' }, 'snippet-lines': { type: 'string' }, filter: { type: 'string' }, stdin: { type: 'boolean' },
  lines: { type: 'string' }, 'min-conf': { type: 'string' }, level: { type: 'string' }, full: { type: 'boolean' },
  format: { type: 'string' }, out: { type: 'string' }, old: { type: 'string' }, new: { type: 'string' },
  'no-check': { type: 'boolean' }, 'auto-sync': { type: 'boolean' }, 'no-auto-sync': { type: 'boolean' }, help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' },
};
const COMMANDS = { init: C.cmdInit, sync: C.cmdSync, status: C.cmdStatus, explore: C.cmdExplore, node: C.cmdNode, callers: C.cmdCallers,
  callees: C.cmdCallees, impact: C.cmdImpact, affected: C.cmdAffected, cycles: C.cmdCycles, export: C.cmdExport, diff: C.cmdDiff, projects: C.cmdProjects, mcp: null };

function main() {
  let parsed;
  try { parsed = parseArgs({ args: process.argv.slice(2), options, allowPositionals: true }); } catch (e) {
    process.stderr.write(`อาร์กิวเมนต์ไม่ถูกต้อง: ${e.message}\n\n${HELP}\n`); return 2;
  }
  const { values: opts, positionals } = parsed;
  if (opts.version) { console.log(VERSION); return 0; }
  const [cmd, ...pos] = positionals;
  if (opts.help || !cmd || !(cmd in COMMANDS)) {
    const known = cmd && !(cmd in COMMANDS);
    (known ? process.stderr : process.stdout).write((known ? `ไม่รู้จักคำสั่ง "${cmd}"\n\n` : '') + HELP + '\n');
    return known ? 2 : 0;
  }
  if (cmd === 'mcp') { startMcp({ db: opts.db, root: opts.root, autoSync: !opts['no-auto-sync'] }); return undefined; }
  try {
    const r = C.runCommand(cmd, opts, pos);
    if (opts.json) process.stdout.write(JSON.stringify(r.json, null, 2) + '\n');
    else if (r.text) process.stdout.write(r.text + '\n');
    if (r.stderr) process.stderr.write(r.stderr + '\n');
    return r.exitCode ?? 0;
  } catch (e) {
    if (e.userMessage) { process.stderr.write(e.message + '\n'); return e.exitCode ?? 2; }
    process.stderr.write(`เกิดข้อผิดพลาดภายใน: ${e.stack ?? e}\n`); return 3;
  }
}

const code = main();
if (code !== undefined) process.exitCode = code;
