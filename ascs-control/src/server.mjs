/**
 * ascs-control — MCP server ให้ผู้ช่วย AI ใน IDE อื่น (Antigravity IDE · Claude · Cursor ฯลฯ) สั่งงาน ASC Studio ได้แบบ @bridge ใน VS Code
 *   ลุงพีสั่ง 10 ธ.ค. 2569 · ไม่มี dependency · ใช้ ascs_agent.py ตัวเดียวกับ @bridge (คุมหน้าต่าง ASCSAI ผ่าน Edge พอร์ต 9339)
 *   คลังความรู้: design-auto/public/kb/kb.json + ตัวค้นของ @bridge (copilot-agent-bridge/out/kb.js) — เรื่องโปรแกรมต้องค้นคลังก่อน ไม่เดา
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import readline from 'node:readline';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
/** <ไดรฟ์>:\LocalAI — ไม่เขียนไดรฟ์ตายตัว (laptop F: · home server C:) */
export const LOCALAI = path.resolve(HERE, '..', '..');
const DESIGN_AUTO = path.join(LOCALAI, 'aiSolar', 'design-auto');
const ASCS_INSTALLED = path.join(LOCALAI, 'aiSolar', 'ASC Studio');
const VERSION = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'VERSION.json'), 'utf8')).version;
/** เดิม 5 นาที — ไคลเอนต์ GUI หมดเวลาก่อนจนโปรเซส agent ค้างซ้อน (11 ธ.ค. 2569) · ตั้งให้ตรงกับชั้นล่าง: say 45 วิ + สร้าง Session สูงสุด ~40 วิ เผื่อเหลือ 10 วิ */
export const AGENT_TIMEOUT_MS = 90 * 1000;
import { spawnSync } from 'node:child_process';
/** single-flight: ห้าม spawn agent ซ้อนเด็ดขาด — คำสั่งที่ 2 ระหว่างรันตัวแรกตอบ busy ทันที (กัน ascs_agent.py ค้างซ้อน) */
let agentBusy = false;

export const SERVER_INFO = { name: 'ascs-control', version: VERSION };
const PROTOCOL = '2025-03-26';

const RULES = 'กติกา (เหมือน piBot/@bridge): เรื่องวิธีใช้ ASC Studio ต้องเรียก ascs_kb_search ก่อนเสมอ ไม่พบ = บอกว่าไม่มีในคู่มือ ห้ามแต่งชื่อปุ่ม/เมนู · '
	+ 'ข้อมูลในงานใช้ค่าจากโปรแกรมเท่านั้น ห้ามแต่งตัวเลข · ราคา/นโยบายบริษัทห้ามตอบเอง · ตอบผู้ใช้เป็นภาษาไทย เรียกผู้ใช้ว่า ลุงพี';

export const TOOLS = [
	{
		name: 'ascs_help',
		description: 'คู่มือย่อภาษาไทย: ใช้ ASC Studio ผ่านผู้ช่วยใน IDE ได้อย่างไร (เรียกเมื่อผู้ใช้ถามว่าทำอะไรได้บ้าง · วิธีใช้ · help)',
		inputSchema: { type: 'object', properties: {}, additionalProperties: false },
		annotations: { readOnlyHint: true },
	},
	{
		name: 'ascs_kb_search',
		description: 'ค้นคลังความรู้ของ ASC Studio (Auto Solar Co-pilot Studio · ASCS · Design Auto) — ใช้กับ*คำถาม*วิธีใช้เท่านั้น (ยังไง · ตรงไหน · คืออะไร · ได้ไหม) ไม่ใช่คำสั่งให้ทำ (คำสั่งใช้ ascs_command) · ต้องเรียกก่อนตอบทุกคำถามเรื่องวิธีใช้โปรแกรม ปุ่ม เมนู ขั้นตอน กติกา '
			+ 'แล้วตอบจากท่อนที่ได้เท่านั้น พร้อมอ้าง [เลข] · confident=false และไม่มีท่อนที่ตรง = บอกผู้ใช้ว่าไม่มีในคู่มือ (อาจตอบจากความรู้ทั่วไปได้แต่ต้องติดป้าย 🌐 ไม่ได้มาจากคู่มือ). ' + RULES,
		inputSchema: { type: 'object', properties: { query: { type: 'string', description: 'คำถามของผู้ใช้ (ไทย/ลาว/อังกฤษ)' }, k: { type: 'integer', minimum: 1, maximum: 8 } }, required: ['query'], additionalProperties: false },
		annotations: { readOnlyHint: true },
	},
	{
		name: 'ascs_command',
		description: 'ลงมือทำใน ASC Studio ทันทีเมื่อผู้ใช้สั่ง (ไม่ใช่คำถาม) — ทุกเมนู/กรอกค่าในหน้าต่าง โดยพิมพ์ข้อความลง piBot ในหน้าต่าง ASCSAI ที่ผู้ใช้เห็น (ไม่ใช้โมเดล AI — ตัวแปลงคำสั่งของ ASC Studio ทำเอง). '
			+ 'ส่งคำสั่งภาษาไทยตามที่ผู้ใช้พิมพ์ เช่น "ส่งออกทั้งหมด" · "ใส่ ระยะร่น = 2 ในข้อมูลโครงการ" · "ค่าไฟเดือนละ 3000 บาท" · "ตรวจแบบ" · "สรุป BOM". '
			+ 'ผล: replies (คำตอบ piBot) · pending=true = มีการ์ดข้อเสนอรอยืนยัน (ยังไม่เปลี่ยนงาน) ต้องถามผู้ใช้ก่อน · dialog = หน้าต่างที่เปิดรอ (ชื่อ + ปุ่ม) ต้องบอกผู้ใช้. ไม่มีหน้าต่างผู้ช่วย = เปิดให้เอง',
		inputSchema: { type: 'object', properties: { text: { type: 'string', description: 'คำสั่งถึง piBot (ภาษาไทย)' } }, required: ['text'], additionalProperties: false },
	},
	{
		name: 'ascs_card',
		description: 'กดปุ่มบนการ์ดข้อเสนอล่าสุดของ piBot: action=apply (ทำตามข้อเสนอ · เปลี่ยนข้อมูลงาน · ย้อนได้ด้วย ↶) หรือ dismiss (ไม่ใช้). '
			+ 'apply ได้เฉพาะเมื่อผู้ใช้สั่งชัดเจนในแชท เช่น "ทำเลย" "ยืนยัน" หลังเห็นข้อเสนอแล้ว — ห้ามกดเอง',
		inputSchema: { type: 'object', properties: { action: { type: 'string', enum: ['apply', 'dismiss'] } }, required: ['action'], additionalProperties: false },
		annotations: { destructiveHint: true },
	},
	{
		name: 'ascs_press',
		description: 'กดปุ่มตามชื่อในหน้าต่าง (dialog) ที่เปิดรออยู่ใน ASC Studio เช่น "ตกลง" "ยกเลิก" — กดเฉพาะเมื่อผู้ใช้สั่งชื่อปุ่มนั้นเอง',
		inputSchema: { type: 'object', properties: { button: { type: 'string' } }, required: ['button'], additionalProperties: false },
		annotations: { destructiveHint: true },
	},
	{
		name: 'ascs_projects',
		description: 'รายการงาน ASC Studio ที่บันทึกไว้ (ชื่อ · ไฟล์ · วันที่) งานล่าสุดก่อน',
		inputSchema: { type: 'object', properties: {}, additionalProperties: false },
		annotations: { readOnlyHint: true },
	},
	{
		name: 'ascs_job',
		description: 'งานต่อกันทั้งสายใน ASC Studio: เปิดงาน (project = ชื่อบางส่วน) → ตรวจแบบตาม วสท. → (fix) เติมค่าที่โปรแกรมมีมาตรฐานรองรับ แล้วบันทึกเป็นโฟลเดอร์ใหม่ (ไม่ทับไฟล์เดิม) → (construct) เปิดแบบก่อสร้าง. '
			+ 'ไม่ระบุ project = งานที่เปิดอยู่ · fix ใช้เมื่อผู้ใช้สั่ง แก้/เติม เท่านั้น',
		inputSchema: { type: 'object', properties: { project: { type: 'string' }, fix: { type: 'boolean' }, construct: { type: 'boolean' } }, additionalProperties: false },
	},
];

const HELP = `# ASC Studio ผ่านผู้ช่วยใน IDE (ascs-control ${VERSION})

เปิดไอคอน **ASCSAI** บน Desktop ไว้ (ไม่เปิด = ผู้ช่วยเปิดให้เอง) แล้วพิมพ์ในแชทของ IDE ได้เลย เช่น
- "ใน ASC Studio ส่งออกทั้งหมด" · "ใส่ ระยะร่น = 2 ในข้อมูลโครงการ ใน ASCS" · "ค่าไฟเดือนละ 3000 บาท ใน ASCS"
- การ์ดรอยืนยัน → "ทำเลย" / "ไม่ใช้" · หน้าต่างเปิดรอ → "กด ตกลง"
- "เปิดงาน บ้านพีรดา ตรวจแล้วแก้" · "แบบก่อสร้าง" · "ASC Studio มีงานอะไรบ้าง"
- ถามวิธีใช้ เช่น "ส่งออก PDF ยังไง" → ค้นคลังความรู้ของโปรแกรมก่อนตอบ

ระหว่างผู้ช่วยทำงาน อย่ากด/พิมพ์ในหน้าต่าง ASC Studio · การเปลี่ยนข้อมูลผ่านการ์ด + ↶ ย้อน ตามโหมดใน ⚙️ ของ piBot`;

/* ------------------------------------------------------------------ ascs_agent.py */
export function findAgent() {
	const script = process.env.ASCS_AGENT_SCRIPT || path.join(DESIGN_AUTO, 'scripts', 'ascs-agent', 'ascs_agent.py');
	if (!fs.existsSync(script)) {return undefined;}
	const pys = [process.env.ASCS_PYTHON, path.join(DESIGN_AUTO, '.venv', 'Scripts', 'python.exe'), path.join(ASCS_INSTALLED, '.venv', 'Scripts', 'python.exe')];
	const python = pys.find((p) => p && fs.existsSync(p)) || 'python';
	return { script, python };
}

export function agentArgs(name, a = {}) {
	switch (name) {
		case 'ascs_command': return ['say', '--text', String(a.text ?? '').trim()];
		case 'ascs_card': return [a.action === 'apply' ? 'apply' : 'dismiss'];
		case 'ascs_press': return ['press', '--text', String(a.button ?? '').trim()];
		case 'ascs_projects': return ['list'];
		case 'ascs_job': {
			const args = ['run'];
			if (a.project) {args.push('--project', String(a.project));}
			if (a.fix) {args.push('--fix');}
			if (a.construct) {args.push('--construct');}
			return args;
		}
		default: return undefined;
	}
}

/** ฆ่าทั้งต้นไม้โปรเซส (python + ลูกหลาน) บน Windows — child.kill() ฆ่าเฉพาะตัวแม่ เหลือหลานค้าง (สาเหตุโปรเซสค้างซ้อน 11 ธ.ค. 2569) */
function killTree(child) {
	try {
		if (process.platform === 'win32' && child.pid) {
			spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
		} else {
			child.kill('SIGKILL');
		}
	} catch { /* ตายไปแล้วก็ไม่เป็นไร */ }
}

function runAgent(agent, args) {
	if (agentBusy) {return Promise.resolve({ ok: false, busy: true, error: 'กำลังทำงานกับ ASC Studio อยู่อีกคำสั่งหนึ่ง — รอคำสั่งนั้นจบก่อน แล้วค่อยสั่งใหม่ · ห้ามสั่งซ้อน (โปรเซส agent จะค้างทับกัน)' });}
	agentBusy = true;
	return new Promise((resolve) => {
		let settled = false;
		const done = (v) => { if (!settled) { settled = true; agentBusy = false; resolve(v); } };
		const child = spawn(agent.python, ['-I', agent.script, ...args], { cwd: path.dirname(agent.script), env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' }, windowsHide: true });
		let out = '', err = '';
		child.stdout.on('data', (c) => { out += c.toString('utf8'); });
		child.stderr.on('data', (c) => { err += c.toString('utf8'); });
		const timer = setTimeout(() => { killTree(child); done({ ok: false, timeout: true, error: `ascs_agent.py ไม่ตอบภายใน ${Math.round(AGENT_TIMEOUT_MS / 1000)} วิ — ฆ่าโปรเซสทั้งต้นไม้แล้ว · สั่งใหม่อีกครั้งได้เลย (อย่าสั่งซ้อน)` }); }, AGENT_TIMEOUT_MS);
		child.on('error', (e) => { clearTimeout(timer); done({ ok: false, error: e.message }); });
		child.on('close', () => {
			clearTimeout(timer);
			const line = out.split(/\r?\n/).reverse().find((l) => l.startsWith('@@RESULT '));
			if (!line) {done({ ok: false, error: err.trim().split(/\r?\n/).slice(-6).join('\n') || 'ไม่มีผลลัพธ์จาก ascs_agent.py' }); return;}
			try { const r = JSON.parse(line.slice(9)); done({ ...r, log: out.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('@@RESULT ')).slice(-20) }); }
			catch (e) { done({ ok: false, error: `อ่านผลลัพธ์ไม่ได้: ${e.message}` }); }
		});
	});
}

export function agentWindowOpen() {
	return new Promise((resolve) => {
		const req = http.get({ host: '127.0.0.1', port: 9339, path: '/json/version', timeout: 800 }, (res) => { res.resume(); resolve(res.statusCode === 200); });
		req.on('timeout', () => { req.destroy(); resolve(false); });
		req.on('error', () => resolve(false));
	});
}

/* ------------------------------------------------------------------ knowledge base */
let kbCache;
function loadKb() {
	const file = path.join(DESIGN_AUTO, 'public', 'kb', 'kb.json');
	const lib = path.join(LOCALAI, 'copilot-agent-bridge', 'out', 'kb.js');
	if (!fs.existsSync(file) || !fs.existsSync(lib)) {return undefined;}
	const mtime = fs.statSync(file).mtimeMs;
	if (kbCache?.mtime === mtime) {return kbCache;}
	const kb = createRequire(import.meta.url)(lib);
	const data = JSON.parse(fs.readFileSync(file, 'utf8'));
	kbCache = { mtime, kb, version: data.version, index: new kb.KbIndex(data) };
	return kbCache;
}

export function kbSearch(query, k = 4) {
	const c = loadKb();
	if (!c) {return { ok: false, error: 'ไม่พบคลังความรู้ ASC Studio (design-auto/public/kb/kb.json) หรือตัวค้น (copilot-agent-bridge/out/kb.js)' };}
	const hits = c.index.search(String(query ?? ''), Math.min(8, Math.max(1, k)));
	const usable = c.kb.confident(hits) ? c.kb.usableHits(hits) : hits.filter((h) => h.coverage >= 0.3);
	return {
		ok: true, kbVersion: c.version, confident: c.kb.confident(hits),
		hits: usable.map((h, i) => ({ ref: i + 1, id: h.chunk.id, title: h.chunk.title, score: Math.round(h.score * 10) / 10, coverage: Math.round(h.coverage * 100) / 100, text: h.chunk.text.slice(0, 1600) })),
		howToCite: 'ตอบจากท่อนเหล่านี้ อ้าง [ref] · ใต้คำตอบใส่ "📚 คลังความรู้ ASC Studio <kbVersion>" · ไม่มีท่อนที่ตรง = "ไม่มีในคู่มือ" + ป้าย 🌐 ไม่ได้มาจากคู่มือ',
	};
}

/* ------------------------------------------------------------------ tools */
function text(obj) {
	return { content: [{ type: 'text', text: typeof obj === 'string' ? obj : JSON.stringify(obj, null, 1) }], isError: typeof obj === 'object' && obj?.ok === false };
}

export async function callTool(name, args = {}) {
	if (name === 'ascs_help') {return text(HELP);}
	if (name === 'ascs_kb_search') {return text(kbSearch(args.query, args.k ?? 4));}
	const a = agentArgs(name, args);
	if (!a) {return text({ ok: false, error: `ไม่รู้จักเครื่องมือ ${name}` });}
	if ((name === 'ascs_command' || name === 'ascs_press') && !a[2]) {return text({ ok: false, error: 'ต้องมีข้อความ' });}
	if ((name === 'ascs_card' || name === 'ascs_press') && !(await agentWindowOpen())) {
		return text({ ok: false, error: 'หน้าต่าง ASCSAI ยังไม่เปิด จึงไม่มีการ์ด/หน้าต่างให้กด' });
	}
	const agent = findAgent();
	if (!agent) {return text({ ok: false, error: `ไม่พบ ascs_agent.py ที่ ${path.join(DESIGN_AUTO, 'scripts', 'ascs-agent')}` });}
	const r = await runAgent(agent, a);
	const note = r.say?.pending || r.card?.pending ? 'มีการ์ดข้อเสนอรอยืนยัน: แสดงข้อเสนอให้ผู้ใช้ แล้วรอผู้ใช้สั่ง "ทำเลย" ก่อนเรียก ascs_card apply' : undefined;
	const dlg = r.say?.dialog || r.card?.dialog || r.press?.after;
	return text({ ...r, ...(note ? { next: note } : {}), ...(dlg ? { dialogNote: `หน้าต่าง "${dlg.title}" เปิดรออยู่ (ปุ่ม: ${(dlg.buttons || []).join(' · ')}) — บอกผู้ใช้ ห้ามกดเอง` } : {}) });
}

export async function handle(msg) {
	if (!msg || typeof msg !== 'object') {return undefined;}
	const { id, method } = msg;
	if (id === undefined || id === null) {return undefined;}            // notification
	try {
		if (method === 'initialize') {
			return { jsonrpc: '2.0', id, result: { protocolVersion: msg.params?.protocolVersion || PROTOCOL, capabilities: { tools: { listChanged: false } }, serverInfo: SERVER_INFO, instructions: RULES } };
		}
		if (method === 'ping') {return { jsonrpc: '2.0', id, result: {} };}
		if (method === 'tools/list') {return { jsonrpc: '2.0', id, result: { tools: TOOLS } };}
		if (method === 'tools/call') {return { jsonrpc: '2.0', id, result: await callTool(msg.params?.name, msg.params?.arguments ?? {}) };}
		return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } };
	} catch (e) {
		return { jsonrpc: '2.0', id, error: { code: -32603, message: e instanceof Error ? e.message : String(e) } };
	}
}

export function start() {
	const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
	rl.on('line', (line) => {
		if (!line.trim()) {return;}
		let m;
		try { m = JSON.parse(line); } catch { process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })}\n`); return; }
		void handle(m).then((r) => { if (r) {process.stdout.write(`${JSON.stringify(r)}\n`);} });
	});
}
