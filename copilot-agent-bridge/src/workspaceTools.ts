/**
 * workspaceTools.ts — @bridge as a normal code chat (v0.0.17 · ลุงพี 10 Dec 2026)
 *   · files attached with #file, a selection, or the open editor go to the model with the prompt
 *   · tools: find files · search text · read file (outside the workspace = confirm) · edit file (always confirm)
 */
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as vscode from 'vscode';

const MAX_FILE_CHARS = 40000;
const MAX_CONTEXT_CHARS = 80000;
const MAX_SEARCH_FILES = 2000;
const MAX_SEARCH_HITS = 60;
const MAX_FILE_BYTES = 1024 * 1024;
const EXCLUDE = '**/{node_modules,.git,out,dist,dist-cloud,.venv,.vscode-test,__pycache__}/**';

/** The prompt is about code / "this file" → the open editor is worth sending when nothing is attached. */
const EDITOR_Q = /(ไฟล์นี้|โค้ดนี้|ตรงนี้|บรรทัดนี้|ฟังก์ชันนี้|ที่เลือก|this (file|code|function|line|selection)|selected|refactor|explain (this|the) code|\.(ts|tsx|js|py|json|css|html|md|ps1|bat|cs|java|go|rs|sql)\b|โค้ด|\bcode\b|บั๊ก|\bbug\b|error|function|ฟังก์ชัน|class\b|แก้ไฟล์)/i;
export function wantsEditorContext(prompt: string): boolean {
	return EDITOR_Q.test(prompt);
}

/** Secrets never go through the edit tool. */
const SECRET_PATH = /(^|[\\/])(\.env(\..*)?|.*\.(pem|key|pfx|p12)|id_rsa.*|credentials\.json|notify\.json)$|[\\/]secrets[\\/]/i;
export function isSecretPath(p: string): boolean {
	return SECRET_PATH.test(p);
}

function workspaceRoot(): string | undefined {
	return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
}
export function resolvePath(p: string): string {
	const trimmed = p.trim().replace(/^["']|["']$/g, '');
	if (path.isAbsolute(trimmed)) {return path.normalize(trimmed);}
	return path.normalize(path.join(workspaceRoot() ?? process.cwd(), trimmed));
}
function inWorkspace(p: string): boolean {
	const lower = p.toLowerCase();
	return (vscode.workspace.workspaceFolders ?? []).some((f) => {
		const root = f.uri.fsPath.toLowerCase();
		return lower === root || lower.startsWith(root.endsWith(path.sep) ? root : root + path.sep);
	});
}
function rel(p: string): string {
	const root = workspaceRoot();
	return root && inWorkspace(p) ? path.relative(root, p) : p;
}
function numbered(text: string, firstLine = 1): string {
	return text.split(/\r?\n/).map((l, i) => `${i + firstLine}: ${l}`).join('\n');
}
function clip(text: string, max: number): string {
	return text.length > max ? `${text.slice(0, max)}\n[… ตัดเหลือ ${max} ตัวอักษร]` : text;
}
function result(text: string): vscode.LanguageModelToolResult {
	return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(text)]);
}
/** Text of an open (maybe unsaved) document, else the file on disk. */
async function readText(p: string): Promise<string> {
	const open = vscode.workspace.textDocuments.find((d) => d.uri.scheme === 'file' && d.uri.fsPath.toLowerCase() === p.toLowerCase());
	if (open) {return open.getText();}
	const st = await fs.stat(p);
	if (st.size > MAX_FILE_BYTES) {throw new Error(`ไฟล์ใหญ่เกิน ${MAX_FILE_BYTES / 1024} KB: ${p}`);}
	return fs.readFile(p, 'utf8');
}

/* ------------------------------------------------------------------ context sent with the prompt */
export async function codeContextMessages(request: vscode.ChatRequest): Promise<{ messages: vscode.LanguageModelChatMessage[]; label?: string }> {
	const parts: string[] = [];
	const names: string[] = [];
	let used = 0;
	const push = (title: string, body: string) => {
		if (used >= MAX_CONTEXT_CHARS) {return;}
		const text = clip(body, Math.min(MAX_FILE_CHARS, MAX_CONTEXT_CHARS - used));
		used += text.length;
		parts.push(`### ${title}\n\`\`\`\n${text}\n\`\`\``);
	};
	for (const ref of request.references ?? []) {
		const v = ref.value;
		try {
			if (v instanceof vscode.Uri && v.scheme === 'file') {
				push(`ไฟล์ที่แนบ: ${rel(v.fsPath)}`, numbered(await readText(v.fsPath)));
				names.push(path.basename(v.fsPath));
			} else if (v instanceof vscode.Location && v.uri.scheme === 'file') {
				const lines = (await readText(v.uri.fsPath)).split(/\r?\n/).slice(v.range.start.line, v.range.end.line + 1).join('\n');
				push(`ส่วนที่แนบ: ${rel(v.uri.fsPath)} บรรทัด ${v.range.start.line + 1}–${v.range.end.line + 1}`, numbered(lines, v.range.start.line + 1));
				names.push(`${path.basename(v.uri.fsPath)}:${v.range.start.line + 1}`);
			} else if (typeof v === 'string' && v.trim()) {
				push('ข้อความที่แนบ', v);
			}
		} catch (e) {
			parts.push(`(อ่าน ${ref.id} ไม่ได้: ${e instanceof Error ? e.message : String(e)})`);
		}
	}
	const ed = vscode.window.activeTextEditor;
	if (!parts.length && ed && ed.document.uri.scheme === 'file' && wantsEditorContext(request.prompt)) {
		const doc = ed.document, sel = ed.selection;
		if (!sel.isEmpty) {
			push(`ข้อความที่เลือกใน ${rel(doc.uri.fsPath)} บรรทัด ${sel.start.line + 1}–${sel.end.line + 1}`, numbered(doc.getText(sel), sel.start.line + 1));
			names.push(`ที่เลือกใน ${path.basename(doc.uri.fsPath)}`);
		} else if (doc.getText().length <= MAX_FILE_CHARS) {
			push(`ไฟล์ที่เปิดอยู่: ${rel(doc.uri.fsPath)} (เคอร์เซอร์บรรทัด ${sel.active.line + 1})`, numbered(doc.getText()));
			names.push(path.basename(doc.uri.fsPath));
		} else {
			parts.push(`ไฟล์ที่เปิดอยู่: ${rel(doc.uri.fsPath)} (ใหญ่เกินส่งทั้งไฟล์ — ใช้ agent_bridge_read_file อ่านเฉพาะช่วงที่ต้องการ)`);
		}
	}
	if (!parts.length) {return { messages: [] };}
	const root = workspaceRoot();
	return {
		messages: [vscode.LanguageModelChatMessage.User(`บริบทโค้ดจาก VS Code${root ? ` (workspace: ${root})` : ''} — ใช้ประกอบคำถามถัดไป:\n\n${parts.join('\n\n')}`)],
		label: names.join(', ') || undefined,
	};
}

/* ------------------------------------------------------------------ tools */
interface ReadFileInput { path: string; startLine?: number; endLine?: number }
export class ReadFileTool implements vscode.LanguageModelTool<ReadFileInput> {
	prepareInvocation(options: vscode.LanguageModelToolInvocationPrepareOptions<ReadFileInput>): vscode.PreparedToolInvocation {
		const p = resolvePath(options.input.path);
		return inWorkspace(p)
			? { invocationMessage: `อ่าน ${rel(p)}` }
			: { invocationMessage: `อ่าน ${p}`, confirmationMessages: { title: 'อ่านไฟล์นอก workspace?', message: `@bridge ขออ่านไฟล์นี้ (อยู่นอกโฟลเดอร์ที่เปิดใน VS Code):\n\n${p}` } };
	}
	async invoke(options: vscode.LanguageModelToolInvocationOptions<ReadFileInput>): Promise<vscode.LanguageModelToolResult> {
		const p = resolvePath(options.input.path);
		const lines = (await readText(p)).split(/\r?\n/);
		const start = Math.max(1, Math.floor(options.input.startLine ?? 1));
		const end = Math.min(lines.length, Math.floor(options.input.endLine ?? lines.length));
		const body = clip(numbered(lines.slice(start - 1, end).join('\n'), start), MAX_FILE_CHARS);
		return result(`${rel(p)} — บรรทัด ${start}–${end} จาก ${lines.length}\n${body}`);
	}
}

interface FindFilesInput { glob: string; maxResults?: number }
export class FindFilesTool implements vscode.LanguageModelTool<FindFilesInput> {
	prepareInvocation(options: vscode.LanguageModelToolInvocationPrepareOptions<FindFilesInput>): vscode.PreparedToolInvocation {
		return { invocationMessage: `หาไฟล์ ${options.input.glob}` };
	}
	async invoke(options: vscode.LanguageModelToolInvocationOptions<FindFilesInput>, token: vscode.CancellationToken): Promise<vscode.LanguageModelToolResult> {
		const max = Math.min(500, Math.max(1, Math.floor(options.input.maxResults ?? 100)));
		const uris = await vscode.workspace.findFiles(options.input.glob, EXCLUDE, max, token);
		if (!uris.length) {return result(`ไม่พบไฟล์ที่ตรง ${options.input.glob} ใน workspace`);}
		return result(uris.map((u) => rel(u.fsPath)).sort().join('\n'));
	}
}

interface SearchTextInput { query: string; isRegex?: boolean; glob?: string }
export class SearchTextTool implements vscode.LanguageModelTool<SearchTextInput> {
	prepareInvocation(options: vscode.LanguageModelToolInvocationPrepareOptions<SearchTextInput>): vscode.PreparedToolInvocation {
		return { invocationMessage: `ค้น "${options.input.query}" ใน workspace` };
	}
	async invoke(options: vscode.LanguageModelToolInvocationOptions<SearchTextInput>, token: vscode.CancellationToken): Promise<vscode.LanguageModelToolResult> {
		const { query, isRegex, glob } = options.input;
		const re = new RegExp(isRegex ? query : query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
		const uris = await vscode.workspace.findFiles(glob || '**/*', EXCLUDE, MAX_SEARCH_FILES, token);
		const hits: string[] = [];
		for (const u of uris) {
			if (token.isCancellationRequested || hits.length >= MAX_SEARCH_HITS) {break;}
			let text: string;
			try { text = await readText(u.fsPath); } catch { continue; }
			if (text.includes('\u0000')) {continue;}
			const lines = text.split(/\r?\n/);
			for (let i = 0; i < lines.length && hits.length < MAX_SEARCH_HITS; i++) {
				if (re.test(lines[i])) {hits.push(`${rel(u.fsPath)}:${i + 1}: ${lines[i].trim().slice(0, 200)}`);}
			}
		}
		return result(hits.length ? `${hits.join('\n')}${hits.length >= MAX_SEARCH_HITS ? `\n[แสดง ${MAX_SEARCH_HITS} รายการแรก]` : ''}` : `ไม่พบ "${query}" (ค้น ${uris.length} ไฟล์)`);
	}
}

interface EditFileInput { path: string; oldText: string; newText: string }
/** Exactly one match of oldText (or a new file when oldText is empty and the file does not exist). */
export function planEdit(current: string | undefined, oldText: string, newText: string): { text: string } | { error: string } {
	if (current === undefined) {
		return oldText ? { error: 'ไม่พบไฟล์ — สร้างไฟล์ใหม่ให้ส่ง oldText เป็นค่าว่าง' } : { text: newText };
	}
	if (!oldText) {return { error: 'ไฟล์มีอยู่แล้ว — ต้องระบุ oldText ที่จะแทนที่ (ไม่เขียนทับทั้งไฟล์)' };}
	const first = current.indexOf(oldText);
	if (first < 0) {return { error: 'ไม่พบ oldText ในไฟล์ (ต้องตรงทุกตัวอักษร รวมเว้นวรรค) — อ่านไฟล์ใหม่ก่อนแก้' };}
	if (current.indexOf(oldText, first + 1) >= 0) {return { error: 'oldText พบมากกว่า 1 ที่ — ใส่บรรทัดรอบ ๆ เพิ่มให้ไม่ซ้ำ' };}
	return { text: current.slice(0, first) + newText + current.slice(first + oldText.length) };
}
export class EditFileTool implements vscode.LanguageModelTool<EditFileInput> {
	prepareInvocation(options: vscode.LanguageModelToolInvocationPrepareOptions<EditFileInput>): vscode.PreparedToolInvocation {
		const p = resolvePath(options.input.path);
		const show = (s: string) => clip(s, 1500);
		return {
			invocationMessage: `แก้ ${rel(p)}`,
			confirmationMessages: {
				title: options.input.oldText ? `แก้ไฟล์ ${path.basename(p)}?` : `สร้างไฟล์ ${path.basename(p)}?`,
				message: new vscode.MarkdownString(`${p}${inWorkspace(p) ? '' : '\n\n⚠️ ไฟล์นี้อยู่นอก workspace'}\n\n` +
					(options.input.oldText ? `**เดิม**\n\`\`\`\n${show(options.input.oldText)}\n\`\`\`\n\n` : '') +
					`**ใหม่**\n\`\`\`\n${show(options.input.newText)}\n\`\`\`\n\nย้อนได้ด้วย Ctrl+Z ในไฟล์นั้น`),
			},
		};
	}
	async invoke(options: vscode.LanguageModelToolInvocationOptions<EditFileInput>): Promise<vscode.LanguageModelToolResult> {
		const p = resolvePath(options.input.path);
		if (isSecretPath(p)) {throw new Error(`ไม่แก้ไฟล์ที่อาจมีรหัสลับ: ${p}`);}
		let current: string | undefined;
		try { current = await readText(p); } catch { current = undefined; }
		const plan = planEdit(current, options.input.oldText, options.input.newText);
		if ('error' in plan) {throw new Error(plan.error);}
		const uri = vscode.Uri.file(p);
		const edit = new vscode.WorkspaceEdit();
		if (current === undefined) {
			edit.createFile(uri, { ignoreIfExists: false });
			edit.insert(uri, new vscode.Position(0, 0), plan.text);
		} else {
			const doc = await vscode.workspace.openTextDocument(uri);
			edit.replace(uri, new vscode.Range(doc.positionAt(0), doc.positionAt(doc.getText().length)), plan.text);
		}
		if (!(await vscode.workspace.applyEdit(edit))) {throw new Error(`แก้ ${p} ไม่สำเร็จ`);}
		const saved = await (await vscode.workspace.openTextDocument(uri)).save();
		return result(`${current === undefined ? 'สร้าง' : 'แก้'} ${rel(p)} แล้ว${saved ? ' (บันทึกแล้ว)' : ' (ยังไม่บันทึก)'}`);
	}
}
