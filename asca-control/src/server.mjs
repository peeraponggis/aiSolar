/**
 * asca-control — MCP server ให้ OpenCode สั่งงาน ASC Architect (ASCA) ผ่าน REST API
 *   ASCA = FastAPI ที่พอร์ต 11440 (server/app.py ใน pee_architec)
 *   ไม่มี dependency · Node 18+ · ใช้ http.request เรียก REST
 *   ลุงพีสั่ง 17 ธ.ค. 2569
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const LOCALAI = path.resolve(HERE, '..', '..');
const ASCA_ROOT = process.env.ASCA_ROOT || path.join(LOCALAI, 'pee_architec');
const KNOWLEDGE_DIR = path.join(ASCA_ROOT, 'knowledge');
const VERSION = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'VERSION.json'), 'utf8')).version;

const HOST = '127.0.0.1';
const BASE_PORT = parseInt(process.env.ASCA_PORT || '11440', 10);
let resolvedPort = process.env.ASCA_PORT ? BASE_PORT : 0;
const TIMEOUT_MS = 30_000;
const PROTOCOL = '2025-03-26';

export const SERVER_INFO = { name: 'asca-control', version: VERSION };

const RULES = 'กติกา: ข้อมูลในงานใช้ค่าจากโปรแกรมเท่านั้น ห้ามแต่งตัวเลข · ราคา/นโยบายบริษัทห้ามตอบเอง · '
	+ 'ASC Architect เป็นโปรแกรมเขียนแบบ/ออกแบบ AEC ของ ProInventive · ตอบผู้ใช้เป็นภาษาไทย เรียกผู้ใช้ว่า ลุงพี';

export const TOOLS = [
	{
		name: 'asca_help',
		description: 'คู่มือย่อภาษาไทย: ใช้ ASC Architect ผ่าน OpenCode ได้อย่างไร (เรียกเมื่อผู้ใช้ถามว่าทำอะไรได้บ้าง · วิธีใช้ · help)',
		inputSchema: { type: 'object', properties: {}, additionalProperties: false },
		annotations: { readOnlyHint: true },
	},
	{
		name: 'asca_health',
		description: 'ตรวจว่า ASC Architect เปิดอยู่ไหม — เวอร์ชัน สถานะ เซิร์ฟเวอร์พอร์ต 11440 (เรียกก่อนเสมอถ้ายังไม่เคยตรวจ)',
		inputSchema: { type: 'object', properties: {}, additionalProperties: false },
		annotations: { readOnlyHint: true },
	},
	{
		name: 'asca_status',
		description: 'สถานะเต็ม: โปรแกรมย่อยที่ติดตั้ง (Blender/QElectroTech/CadCraft/LibreDWG/ConstructCAD) · ข้อมูลอากาศ · ตำแหน่งที่ตั้ง · ค่าเริ่มต้นระบบ · ลิงก์ Tailscale',
		inputSchema: { type: 'object', properties: {}, additionalProperties: false },
		annotations: { readOnlyHint: true },
	},
	{
		name: 'asca_projects',
		description: 'รายการโครงการทั้งหมดใน ASC Architect (ชื่อ · ไฟล์ · วันที่ · ข้อมูลนำเข้า) หรือดูโครงการเดียว',
		inputSchema: {
			type: 'object',
			properties: {
				id: { type: 'string', description: 'รหัสโครงการ (ไม่ระบุ = แสดงทั้งหมด)' },
			},
			additionalProperties: false,
		},
		annotations: { readOnlyHint: true },
	},
	{
		name: 'asca_files',
		description: 'รายการไฟล์ที่เปิดได้: ไฟล์ CAD (DXF/DWG) ในเครื่อง · งานส่งออกจาก ASC Studio (design-auto/out) · โฟลเดอร์ส่งออก ASC Studio ทั้งหมด',
		inputSchema: {
			type: 'object',
			properties: {
				source: { type: 'string', enum: ['cad', 'designauto', 'asc'], description: 'แหล่งไฟล์: cad=DXF/DWG · designauto=นำเข้าจาก design-auto · asc=โฟลเดอร์ ASC Studio ทั้งหมด (ไม่ระบุ = ทั้งหมด)' },
			},
			additionalProperties: false,
		},
		annotations: { readOnlyHint: true },
	},
	{
		name: 'asca_yield',
		description: 'คำนวณผลผลิตไฟฟ้าโซลาร์ด้วย pvlib: พิกัด + ขนาด kWp → kWh/ปี · specific yield · กราฟรายเดือน · การสูญเสียจากเงาขอบฟ้า · บันทึกรายงานลงโครงการ',
		inputSchema: {
			type: 'object',
			properties: {
				lat: { type: 'number', description: 'ละติจูด' },
				lon: { type: 'number', description: 'ลองจิจูด' },
				kwp: { type: 'number', description: 'ขนาดระบบ kWp' },
				tilt: { type: 'number', description: 'องศาเอียง (ไม่ระบุ = ค่าเหมาะสมตามละติจูด)' },
				azimuth: { type: 'number', description: 'ทิศหันหน้า องศา (0=เหนือ 180=ใต้ · ไม่ระบุ = 180)' },
				project: { type: 'string', description: 'รหัสโครงการ — บันทึกรายงาน CSV/JSON ลงโฟลเดอร์โครงการ' },
				online: { type: 'boolean', description: 'ดึงข้อมูลอากาศออนไลน์ (ค่าเริ่มต้น false = ใช้แคชในเครื่อง)' },
			},
			required: ['lat', 'lon', 'kwp'],
			additionalProperties: false,
		},
		annotations: { readOnlyHint: true },
	},
	{
		name: 'asca_strings',
		description: 'จัดสตริงโซลาร์: จำนวนแผง + สเปกแผง/อินเวอร์เตอร์ → แผงต่อสตริง · จำนวนสตริง · Voc/Vmpp/กระแส · ตรวจช่วง MPPT',
		inputSchema: {
			type: 'object',
			properties: {
				modules: { type: 'integer', description: 'จำนวนแผงทั้งหมด' },
				module: { type: 'object', description: 'สเปกแผง {Pmax, Vmp, Imp, Voc, Isc} (ไม่ระบุ = ค่าเริ่มต้น ~550 W)' },
				inverter: { type: 'object', description: 'สเปกอินเวอร์เตอร์ {Pmax, mppt, strings_per_mppt, Vdcmax, Vmppt_min, Vmppt_max, Idcmax}' },
				inverters: { type: 'integer', description: 'จำนวนอินเวอร์เตอร์ (ค่าเริ่มต้น 1)' },
			},
			required: ['modules'],
			additionalProperties: false,
		},
		annotations: { readOnlyHint: true },
	},
	{
		name: 'asca_sld',
		description: 'สร้าง Single Line Diagram (SLD) โซลาร์: จำนวนแผง + สเปก → ค่าออกแบบ + SVG + DXF + PDF ใน out/sld/ — สร้างโฟลเดอร์ใหม่ทุกครั้ง',
		inputSchema: {
			type: 'object',
			properties: {
				modules: { type: 'integer', description: 'จำนวนแผงทั้งหมด' },
				module: { type: 'object', description: 'สเปกแผง' },
				inverter: { type: 'object', description: 'สเปกอินเวอร์เตอร์' },
				phase: { type: 'integer', enum: [1, 3], description: 'เฟส (ค่าเริ่มต้น 3)' },
				len_dc: { type: 'number', description: 'ความยาวสาย DC เมตร (ค่าเริ่มต้น 25)' },
				len_ac: { type: 'number', description: 'ความยาวสาย AC เมตร (ค่าเริ่มต้น 15)' },
				project: { type: 'string', description: 'ชื่อโครงการ (ค่าเริ่มต้น "ระบบโซลาร์")' },
				fields: { type: 'object', description: 'ข้อมูลกรอบชื่อ {DWG_TITLE, PROJECT, DWG_NO}' },
			},
			required: ['modules'],
			additionalProperties: false,
		},
	},
	{
		name: 'asca_import',
		description: 'นำเข้างาน ASC Studio เป็นโครงการ ASCA: เปิดงานล่าสุดหรือระบุโฟลเดอร์/ไฟล์ → สร้างโครงการใหม่ + เปิดตัวเขียนแบบ — ดูรายการงานที่มีด้วย asca_files ก่อน',
		inputSchema: {
			type: 'object',
			properties: {
				folder: { type: 'string', description: 'ชื่อโฟลเดอร์ส่งออก ASC Studio (ไม่ระบุ = งานล่าสุด)' },
				file: { type: 'string', description: 'path ไฟล์ JSON (ascent/design-auto/sld.json) — ใช้แทน folder เมื่อนำเข้าจากไฟล์ตรง' },
				export_name: { type: 'string', description: 'ชื่อโฟลเดอร์ใน design-auto/out สำหรับนำเข้าจาก design-auto (ใช้แทน folder)' },
				open: { type: 'boolean', description: 'เปิดตัวเขียนแบบทันที (ค่าเริ่มต้น true)' },
			},
			additionalProperties: false,
		},
	},
	{
		name: 'asca_knowledge',
		description: 'คลังความรู้ ASC Architect: ไม่ระบุ topic = แสดงรายการหัวข้อทั้งหมด · ระบุ topic = อ่านบทความนั้น (เลขหรือชื่อ เช่น "01" "SLD" "CAD2D")',
		inputSchema: {
			type: 'object',
			properties: {
				topic: { type: 'string', description: 'เลขหรือชื่อหัวข้อ เช่น "01" "08-CAD2D" "SLD" (ไม่ระบุ = แสดงรายการ)' },
			},
			additionalProperties: false,
		},
		annotations: { readOnlyHint: true },
	},
];

const HELP = `# ASC Architect ผ่าน OpenCode (asca-control ${VERSION})

เปิด **ASC Architect** ไว้ก่อน (pee_architec.bat · พอร์ตเริ่มต้น ${BASE_PORT}) แล้วใช้เครื่องมือใน OpenCode ได้เลย:

## เครื่องมือที่มี
- **ตรวจสถานะ**: asca_health · asca_status
- **โครงการ**: asca_projects (รายการ/รายละเอียด)
- **ไฟล์**: asca_files (ไฟล์ CAD + งาน ASC Studio ที่นำเข้าได้)
- **คำนวณ**: asca_yield (ผลผลิตไฟฟ้า) · asca_strings (จัดสตริง) · asca_sld (SLD)
- **นำเข้า**: asca_import (เปิดงาน ASC Studio ใน ASCA)
- **คลังความรู้**: asca_knowledge (คู่มือ ASCA ทั้งหมด)

## ตัวอย่างการใช้
- "ASCA เปิดอยู่ไหม" → asca_health
- "คำนวณผลผลิตไฟฟ้า 10 kWp ที่กรุงเทพ" → asca_yield lat=13.75 lon=100.5 kwp=10
- "จัดสตริง 20 แผง" → asca_strings modules=20
- "นำเข้างานล่าสุดจาก ASC Studio" → asca_import
- "ASCA CAD 2D ใช้ยังไง" → asca_knowledge topic="08"`;

/* ------------------------------------------------------------------ port discovery */
function probe(port) {
	return new Promise((resolve) => {
		const req = http.get({ host: HOST, port, path: '/api/health', timeout: 1500 }, (res) => {
			let d = '';
			res.on('data', (c) => { d += c; });
			res.on('end', () => { try { resolve(JSON.parse(d)?.app === 'pee_architec' ? port : 0); } catch { resolve(0); } });
		});
		req.on('timeout', () => { req.destroy(); resolve(0); });
		req.on('error', () => resolve(0));
	});
}

async function findPort() {
	if (resolvedPort) return resolvedPort;
	for (let p = BASE_PORT; p < BASE_PORT + 10; p++) {
		if (await probe(p)) { resolvedPort = p; return p; }
	}
	return 0;
}

/* ------------------------------------------------------------------ REST client */
export async function rest(method, urlPath, body) {
	const port = await findPort();
	if (!port) return { ok: false, error: `ไม่พบ ASC Architect ที่พอร์ต ${BASE_PORT}–${BASE_PORT + 9} — เปิดโปรแกรมก่อน (pee_architec.bat)` };
	return restCall(port, method, urlPath, body);
}

export function restCall(port, method, urlPath, body) {
	return new Promise((resolve) => {
		const opts = { host: HOST, port, path: urlPath, method, timeout: TIMEOUT_MS, headers: {} };
		let payload;
		if (body !== undefined) {
			payload = JSON.stringify(body);
			opts.headers['Content-Type'] = 'application/json';
			opts.headers['Content-Length'] = Buffer.byteLength(payload);
		}
		const req = http.request(opts, (res) => {
			const chunks = [];
			res.on('data', (c) => chunks.push(c));
			res.on('end', () => {
				const raw = Buffer.concat(chunks).toString('utf8');
				const ok = res.statusCode < 400;
				try {
					const data = JSON.parse(raw);
					resolve({ ok, status: res.statusCode, data, ...(!ok ? { error: data?.error || `HTTP ${res.statusCode}` } : {}) });
				} catch {
					resolve({ ok, status: res.statusCode, data: raw.slice(0, 2000), parseError: true, ...(!ok ? { error: `HTTP ${res.statusCode} (ตอบไม่ใช่ JSON)` } : {}) });
				}
			});
		});
		req.on('timeout', () => { req.destroy(); resolve({ ok: false, error: `หมดเวลา (${TIMEOUT_MS / 1000} วินาที) — ASCA อาจกำลังประมวลผลงานหนัก` }); });
		req.on('error', (e) => { resolvedPort = 0; resolve({ ok: false, error: `เชื่อมต่อ ASC Architect ไม่ได้ (${e.message}) — เปิดโปรแกรมก่อน (พอร์ต ${port})` }); });
		if (payload) req.write(payload);
		req.end();
	});
}

/* ------------------------------------------------------------------ knowledge base (local files) */
let kbListCache;

export function kbList() {
	if (kbListCache) return kbListCache;
	if (!fs.existsSync(KNOWLEDGE_DIR)) return [];
	const files = fs.readdirSync(KNOWLEDGE_DIR)
		.filter((f) => f.endsWith('.md'))
		.sort();
	kbListCache = files.map((f) => {
		const stem = f.replace(/\.md$/, '');
		const first = fs.readFileSync(path.join(KNOWLEDGE_DIR, f), 'utf8').split(/\r?\n/).find((l) => l.startsWith('# '));
		return { file: f, id: stem, title: first ? first.replace(/^#+\s*/, '') : stem };
	});
	return kbListCache;
}

export function kbRead(topic) {
	const list = kbList();
	const q = String(topic).toLowerCase();
	const match = list.find((e) => e.id.toLowerCase() === q || e.id.toLowerCase().startsWith(q) || e.id.toLowerCase().includes(q) || e.title.toLowerCase().includes(q));
	if (!match) return { ok: false, error: `ไม่พบหัวข้อ "${topic}" — ดูรายการด้วย asca_knowledge ไม่ต้องใส่ topic` };
	const content = fs.readFileSync(path.join(KNOWLEDGE_DIR, match.file), 'utf8');
	return { ok: true, id: match.id, title: match.title, content: content.slice(0, 8000) + (content.length > 8000 ? '\n\n… (ตัดเหลือ 8000 ตัวอักษร)' : '') };
}

/* ------------------------------------------------------------------ tools */
function text(obj) {
	return { content: [{ type: 'text', text: typeof obj === 'string' ? obj : JSON.stringify(obj, null, 1) }], isError: typeof obj === 'object' && obj?.ok === false };
}

export async function callTool(name, args = {}) {
	switch (name) {
		case 'asca_help':
			return text(HELP);

		case 'asca_health': {
			const port = await findPort();
			if (!port) return text({ ok: false, error: `ไม่พบ ASC Architect ที่พอร์ต ${BASE_PORT}–${BASE_PORT + 9}`, hint: 'เปิด ASC Architect ก่อน (pee_architec.bat)' });
			const r = await restCall(port, 'GET', '/api/health');
			if (!r.ok) return text({ ok: false, error: r.error || `ASCA ตอบ HTTP ${r.status}`, hint: 'เปิด ASC Architect ก่อน (pee_architec.bat)' });
			return text({ ok: true, ...r.data, port });
		}

		case 'asca_status': {
			const r = await rest('GET', '/api/status');
			return text(r.ok ? r.data : { ok: false, error: r.error || `HTTP ${r.status}` });
		}

		case 'asca_projects': {
			if (args.id) {
				const r = await rest('GET', `/api/projects/${encodeURIComponent(args.id)}`);
				return text(r.ok ? r.data : { ok: false, error: r.error || r.data?.error || `HTTP ${r.status}` });
			}
			const r = await rest('GET', '/api/projects');
			return text(r.ok ? r.data : { ok: false, error: r.error || `HTTP ${r.status}` });
		}

		case 'asca_files': {
			const src = args.source;
			const results = {};
			const calls = [];
			if (!src || src === 'cad') calls.push(rest('GET', '/api/cad/files').then((r) => { results.cad = r.ok ? r.data : { error: r.error }; }));
			if (!src || src === 'designauto') calls.push(rest('GET', '/api/designauto').then((r) => { results.designauto = r.ok ? r.data : { error: r.error }; }));
			if (!src || src === 'asc') calls.push(rest('GET', '/api/asc/scan').then((r) => { results.asc = r.ok ? r.data : { error: r.error }; }));
			await Promise.allSettled(calls);
			return text(results);
		}

		case 'asca_yield': {
			const body = {};
			for (const k of ['lat', 'lon', 'kwp', 'tilt', 'azimuth', 'project', 'online']) {
				if (args[k] !== undefined) body[k] = args[k];
			}
			body.horizon = true;
			const r = await rest('POST', '/api/yield', body);
			if (!r.ok) return text({ ok: false, error: r.data?.error || r.error || `HTTP ${r.status}` });
			const d = r.data;
			return text({
				ok: true,
				kwp: d.kwp, annual_kwh: d.annual_kwh, specific_yield: d.specific_yield,
				monthly: d.monthly, source: d.source, location: d.location,
				shading: d.shading ? { annual_loss_pct: d.shading.annual_loss_pct } : null,
				files: d.files,
			});
		}

		case 'asca_strings': {
			const body = { modules: args.modules };
			if (args.module) body.module = args.module;
			if (args.inverter) body.inverter = args.inverter;
			if (args.inverters) body.inverters = args.inverters;
			const r = await rest('POST', '/api/strings', body);
			return text(r.ok ? r.data : { ok: false, error: r.data?.error || r.error || `HTTP ${r.status}` });
		}

		case 'asca_sld': {
			const body = { modules: args.modules };
			for (const k of ['module', 'inverter', 'phase', 'len_dc', 'len_ac', 'project', 'fields']) {
				if (args[k] !== undefined) body[k] = args[k];
			}
			const r = await rest('POST', '/api/sld', body);
			if (!r.ok) return text({ ok: false, error: r.data?.error || r.error || `HTTP ${r.status}` });
			return text({ ok: true, design: r.data.design, folder: r.data.folder, pdf: r.data.pdf, dxf: r.data.dxf, svg_length: r.data.svg?.length });
		}

		case 'asca_import': {
			if (args.export_name) {
				const r = await rest('POST', '/api/designauto/import', { export: args.export_name });
				return text(r.ok ? { ok: true, ...r.data } : { ok: false, error: r.data?.error || r.error || `HTTP ${r.status}` });
			}
			if (args.file) {
				const r = await rest('POST', '/api/asc/import', { file: args.file });
				return text(r.ok ? { ok: true, ...r.data } : { ok: false, error: r.data?.error || r.error || `HTTP ${r.status}` });
			}
			const body = {};
			if (args.folder) body.folder = args.folder;
			if (args.open !== undefined) body.open = args.open;
			const r = await rest('POST', '/api/asc/open', body);
			return text(r.ok ? { ok: true, ...r.data } : { ok: false, error: r.data?.error || r.error || `HTTP ${r.status}` });
		}

		case 'asca_knowledge': {
			if (!args.topic) {
				const list = kbList();
				if (list.length === 0) return text({ ok: false, error: `ไม่พบคลังความรู้ ASCA (${KNOWLEDGE_DIR})` });
				return text({ ok: true, topics: list.map((e) => ({ id: e.id, title: e.title })), hint: 'ระบุ topic เช่น "08" หรือ "SLD" เพื่ออ่านบทความ' });
			}
			return text(kbRead(args.topic));
		}

		default:
			return text({ ok: false, error: `ไม่รู้จักเครื่องมือ ${name}` });
	}
}

/* ------------------------------------------------------------------ MCP protocol */
export async function handle(msg) {
	if (!msg || typeof msg !== 'object') return undefined;
	const { id, method } = msg;
	if (id === undefined || id === null) return undefined;
	try {
		if (method === 'initialize') {
			return { jsonrpc: '2.0', id, result: { protocolVersion: msg.params?.protocolVersion || PROTOCOL, capabilities: { tools: { listChanged: false } }, serverInfo: SERVER_INFO, instructions: RULES } };
		}
		if (method === 'ping') return { jsonrpc: '2.0', id, result: {} };
		if (method === 'tools/list') return { jsonrpc: '2.0', id, result: { tools: TOOLS } };
		if (method === 'tools/call') return { jsonrpc: '2.0', id, result: await callTool(msg.params?.name, msg.params?.arguments ?? {}) };
		return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } };
	} catch (e) {
		return { jsonrpc: '2.0', id, error: { code: -32603, message: e instanceof Error ? e.message : String(e) } };
	}
}

export function start() {
	const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
	rl.on('line', (line) => {
		if (!line.trim()) return;
		let m;
		try { m = JSON.parse(line); } catch { process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })}\n`); return; }
		void handle(m).then((r) => { if (r) process.stdout.write(`${JSON.stringify(r)}\n`); });
	});
}
