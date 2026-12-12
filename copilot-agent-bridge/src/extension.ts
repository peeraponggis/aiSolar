import * as cp from 'node:child_process';
import * as http from 'node:http';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import * as vscode from 'vscode';
import {
	bestShortcutMatch,
	buildAgentPrompt,
	DEFAULT_FALLBACKS,
	fallbackCandidates,
	LAUNCHABLE_EXTENSIONS,
	parseAgentRequests,
	parseOpenIntent,
	ascsAgentArgs,
	BRIDGE_CAPABILITIES_MD,
	isCapabilityQuestion,
	parseAscsIntent,
	parsePibotCommand,
	pibotAgentArgs,
	type PibotCommand,
	type AgentRequest,
	type AscsIntent,
	type FallbackModel,
	type ShortcutEntry,
} from './agentBridge';
import { confident, isProgramQuestion, kbContextMessage, kbDirectAnswer, KbIndex, kbMissLabel, kbMissMessage, kbNotFound, sourceLabel, usableHits, type KbData, type KbHit } from './kb';
import { codeContextMessages, EditFileTool, FindFilesTool, ReadFileTool, SearchTextTool } from './workspaceTools';

const MAX_RESPONSE_CHARS = 8000;
const PROVIDER_TOOL = 'agent_bridge_list_providers';
const MODELS_TOOL = 'agent_bridge_list_models';
const DELEGATE_TOOL = 'agent_bridge_delegate';
const RUN_COMMAND_TOOL = 'agent_bridge_run_command';
const CHAT_PARTICIPANT = 'copilotAgentBridge.bridge';
const BRIDGE_TOOL_PREFIX = 'agent_bridge_';

type EmptyInput = Record<string, never>;
interface ListModelsInput {
	vendor: string;
}
interface RunCommandInput {
	command: string;
	cwd?: string;
}
interface ProviderContribution {
	vendor?: string;
}
interface ExtensionManifest {
	contributes?: {
		languageModelChatProviders?: ProviderContribution[];
	};
}

function installedProviders(): Map<string, Set<string>> {
	const providers = new Map<string, Set<string>>();
	for (const extension of vscode.extensions.all) {
		const manifest = extension.packageJSON as ExtensionManifest;
		for (const provider of manifest.contributes?.languageModelChatProviders ?? []) {
			const vendor = provider.vendor?.trim();
			if (!vendor || vendor === 'copilot') {
				continue;
			}
			const extensionIds = providers.get(vendor) ?? new Set<string>();
			extensionIds.add(extension.id);
			providers.set(vendor, extensionIds);
		}
	}
	return providers;
}

let bridgeLogFile: string | undefined;

/** One JSON line per `@bridge` request, so a run can be verified after the fact. */
async function logBridge(entry: Record<string, unknown>): Promise<void> {
	if (!bridgeLogFile) {
		return;
	}
	try {
		await fs.appendFile(bridgeLogFile, `${JSON.stringify({ time: new Date().toISOString(), ...entry })}\n`, 'utf8');
	} catch {
		// Logging must never break a chat turn.
	}
}

let kbGapFile: string | undefined;

/** ASC Studio questions the KB did not cover (v0.0.17) — one JSON line each, to add to docs/knowledge later. */
async function logKbGap(prompt: string, near: KbHit[]): Promise<void> {
	if (!kbGapFile) {
		return;
	}
	try {
		await fs.appendFile(kbGapFile, `${JSON.stringify({ time: new Date().toISOString(), prompt, near: near.slice(0, 3).map((h) => h.chunk.title) })}\n`, 'utf8');
	} catch {
		// Logging must never break a chat turn.
	}
}

function shortcutDirectories():{ dir: string; source: ShortcutEntry['source']; depth: number }[] {
	const home = os.homedir();
	const dirs: { dir: string; source: ShortcutEntry['source']; depth: number }[] = [
		{ dir: path.join(home, 'Desktop'), source: 'desktop', depth: 0 },
		{ dir: path.join(process.env.OneDrive ?? path.join(home, 'OneDrive'), 'Desktop'), source: 'desktop', depth: 0 },
	];
	if (process.env.PUBLIC) {
		dirs.push({ dir: path.join(process.env.PUBLIC, 'Desktop'), source: 'desktop', depth: 0 });
	}
	if (process.env.APPDATA) {
		dirs.push({ dir: path.join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs'), source: 'startmenu', depth: 2 });
	}
	if (process.env.ProgramData) {
		dirs.push({ dir: path.join(process.env.ProgramData, 'Microsoft', 'Windows', 'Start Menu', 'Programs'), source: 'startmenu', depth: 2 });
	}
	return dirs;
}

async function listShortcuts(): Promise<ShortcutEntry[]> {
	const entries: ShortcutEntry[] = [];
	const seen = new Set<string>();
	const walk = async (dir: string, source: ShortcutEntry['source'], depth: number): Promise<void> => {
		let items: import('node:fs').Dirent[];
		try {
			items = await fs.readdir(dir, { withFileTypes: true });
		} catch {
			return;
		}
		for (const item of items) {
			const fullPath = path.join(dir, item.name);
			if (item.isDirectory()) {
				if (depth > 0) {
					await walk(fullPath, source, depth - 1);
				}
				continue;
			}
			const key = fullPath.toLowerCase();
			if (!seen.has(key) && LAUNCHABLE_EXTENSIONS.has(path.extname(item.name).toLowerCase())) {
				seen.add(key);
				entries.push({ name: item.name, path: fullPath, source });
			}
		}
	};
	for (const { dir, source, depth } of shortcutDirectories()) {
		await walk(dir, source, depth);
	}
	return entries;
}

/** Opens a shortcut/program the same way double-clicking it would. Rejects if the OS refuses. */
function launchShortcut(fullPath: string): Promise<void> {
	return new Promise((resolve, reject) => {
		const child = process.platform === 'win32'
			? cp.spawn('cmd.exe', ['/d', '/s', '/c', `"start "" "${fullPath}""`], { windowsHide: true, windowsVerbatimArguments: true, stdio: 'ignore' })
			: cp.spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [fullPath], { stdio: 'ignore' });
		child.once('error', reject);
		child.once('exit', (code) => (code === 0 ? resolve() : reject(new Error(`launcher exited with code ${code}`))));
	});
}

function resultText(text: string): vscode.LanguageModelToolResult {
	return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(text)]);
}

interface CandidateAttemptSuccess {
	text: string;
	model: vscode.LanguageModelChat;
	candidate: FallbackModel;
	usedFallback: boolean;
}
interface CandidateAttemptFailure {
	attempts: string[];
}

/** Lets a candidate model actually call this extension's own tools (including running a shell
 * command) instead of only describing what the user should do. Only passed in by the `@bridge`
 * chat participant — `agent_bridge_delegate`'s sub-agents stay text-only advisors by design. */
interface AgentToolContext {
	tools: vscode.LanguageModelChatTool[];
	toolInvocationToken: vscode.ChatParticipantToolToken;
	onToolCall?: (toolName: string) => void;
}

const MAX_TOOL_ROUNDS = 10;   // code chat reads several files before answering (v0.0.17)
const TOOL_ROUND_TIMEOUT_MS = 30000;

/** Runs one candidate model with tool-calling enabled: feeds its tool calls through
 * {@link vscode.lm.invokeTool}, feeds the results back, and repeats until the model stops calling
 * tools, a round cap is hit, or the response is cancelled. */
async function runModelWithTools(
	model: vscode.LanguageModelChat,
	initialMessages: vscode.LanguageModelChatMessage[],
	justification: string,
	agentTools: AgentToolContext,
	token: vscode.CancellationToken
): Promise<string> {
	const messages = [...initialMessages];
	let finalText = '';

	for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
		if (token.isCancellationRequested) {
			break;
		}
		const response = await withTimeout(
			model.sendRequest(messages, { justification, tools: agentTools.tools }, token),
			TOOL_ROUND_TIMEOUT_MS,
			'timed out waiting for a response'
		);

		let roundText = '';
		const toolCalls: vscode.LanguageModelToolCallPart[] = [];
		const streamParts: Array<vscode.LanguageModelTextPart | vscode.LanguageModelToolCallPart> = [];
		for await (const part of response.stream) {
			if (token.isCancellationRequested) {
				break;
			}
			if (part instanceof vscode.LanguageModelTextPart) {
				roundText += part.value;
				streamParts.push(part);
			} else if (part instanceof vscode.LanguageModelToolCallPart) {
				toolCalls.push(part);
				streamParts.push(part);
			}
		}
		finalText += roundText;
		if (finalText.length >= MAX_RESPONSE_CHARS) {
			finalText = `${finalText.slice(0, MAX_RESPONSE_CHARS)}\n[Response truncated]`;
			break;
		}
		if (!toolCalls.length || token.isCancellationRequested) {
			break;
		}

		messages.push(vscode.LanguageModelChatMessage.Assistant(streamParts));
		const resultParts: vscode.LanguageModelToolResultPart[] = [];
		for (const call of toolCalls) {
			agentTools.onToolCall?.(call.name);
			try {
				const result = await vscode.lm.invokeTool(
					call.name,
					{ input: call.input, toolInvocationToken: agentTools.toolInvocationToken },
					token
				);
				resultParts.push(new vscode.LanguageModelToolResultPart(call.callId, result.content));
			} catch (error) {
				const message = error instanceof Error ? error.message : String(error);
				resultParts.push(new vscode.LanguageModelToolResultPart(call.callId, [new vscode.LanguageModelTextPart(`Tool call failed: ${message}`)]));
			}
		}
		messages.push(vscode.LanguageModelChatMessage.User(resultParts));
	}

	return finalText;
}

// A single misbehaving provider extension (hung network call, a sign-in flow silently waiting
// for user interaction, etc.) must never be able to freeze the whole chat turn at "Thinking"
// forever — every call out to vscode.lm / a provider model is bounded by one of these. They are
// deliberately short: with several fallback candidates to get through serially, a generous
// per-candidate timeout turns into minutes of silent waiting that look exactly like a hang.
const MODEL_LOOKUP_TIMEOUT_MS = 5000;
const MODEL_RESPONSE_TIMEOUT_MS = 20000;
/** After Copilot answers "monthly credit limit", go straight to the free models for this long (v0.0.18). */
const COPILOT_QUOTA_SKIP_MS = 6 * 60 * 60 * 1000;
let copilotQuotaUntil = 0;

function withTimeout<T>(promise: PromiseLike<T>, ms: number, message: string): Promise<T> {
	return new Promise<T>((resolve, reject) => {
		const timer = setTimeout(() => reject(new Error(message)), ms);
		promise.then(
			(value) => { clearTimeout(timer); resolve(value); },
			(error) => { clearTimeout(timer); reject(error); }
		);
	});
}

/**
 * Sends `messages` to each candidate model in order (stopping at the first one that returns
 * non-empty text), so a request keeps working when the primary model is out of quota, disabled,
 * or unavailable. Used by both `agent_bridge_delegate` and the `@bridge` chat participant.
 */
async function tryCandidatesInOrder(
	candidates: readonly FallbackModel[],
	primary: FallbackModel | undefined,
	providers: Map<string, Set<string>>,
	messages: vscode.LanguageModelChatMessage[],
	justification: string,
	token: vscode.CancellationToken,
	options?: { deadline?: number; onAttempt?: (candidate: FallbackModel) => void; agentTools?: AgentToolContext }
): Promise<CandidateAttemptSuccess | CandidateAttemptFailure> {
	const attempts: string[] = [];
	for (const candidate of candidates) {
		if (token.isCancellationRequested) {
			break;
		}
		if (options?.deadline !== undefined && Date.now() > options.deadline) {
			attempts.push(`${candidate.vendor}/${candidate.modelId}: skipped (overall time budget used up)`);
			break;
		}
		options?.onAttempt?.(candidate);
		if (!providers.has(candidate.vendor) && candidate.vendor !== 'copilot') {
			attempts.push(`${candidate.vendor}/${candidate.modelId}: provider unavailable`);
			continue;
		}
		try {
			const models = await withTimeout(
				vscode.lm.selectChatModels({ vendor: candidate.vendor, id: candidate.modelId }),
				MODEL_LOOKUP_TIMEOUT_MS,
				`${candidate.vendor}/${candidate.modelId}: timed out looking up the model`
			);
			const model = models.find((candidateModel) =>
				candidateModel.vendor === candidate.vendor && candidateModel.id === candidate.modelId);
			if (!model) {
				attempts.push(`${candidate.vendor}/${candidate.modelId}: model unavailable`);
				continue;
			}

			const text = options?.agentTools
				? await runModelWithTools(model, messages, justification, options.agentTools, token)
				: await withTimeout((async () => {
					const response = await model.sendRequest(messages, { justification }, token);
					let collected = '';
					for await (const fragment of response.text) {
						if (token.isCancellationRequested) {
							break;
						}
						collected += fragment;
						if (collected.length >= MAX_RESPONSE_CHARS) {
							collected = `${collected.slice(0, MAX_RESPONSE_CHARS)}\n[Response truncated]`;
							break;
						}
					}
					return collected;
				})(), MODEL_RESPONSE_TIMEOUT_MS, `${candidate.vendor}/${candidate.modelId}: timed out waiting for a response`);

			if (text.trim()) {
				const usedFallback = !primary || candidate.vendor !== primary.vendor || candidate.modelId !== primary.modelId;
				return { text: text.trim(), model, candidate, usedFallback };
			}
			attempts.push(`${candidate.vendor}/${candidate.modelId}: empty response`);
		} catch (error) {
			if (token.isCancellationRequested) {
				break;
			}
			const code = error instanceof vscode.LanguageModelError ? error.code : error instanceof Error ? error.name : 'UnknownError';
			const message = error instanceof Error ? error.message : '';
			attempts.push(`${candidate.vendor}/${candidate.modelId}: ${code}${message ? ` — ${message}` : ''}`);
			// Copilot out of monthly credit (v0.0.18): skip it for a while instead of paying its round trip on every message.
			if (candidate.vendor === 'copilot' && /quota|credit limit/i.test(`${code} ${message}`)) {
				copilotQuotaUntil = Date.now() + COPILOT_QUOTA_SKIP_MS;
			}
		}
	}
	return { attempts };
}

/** Every other installed provider's models, discovered on demand. This is the expensive,
 * last-resort fallback stage: each vendor's lookup is time-boxed and failures are skipped
 * individually so one broken provider extension can't block (or hang) discovery of the rest. */
async function discoverAllInstalledModels(providers: Map<string, Set<string>>, deadline?: number): Promise<FallbackModel[]> {
	const candidateMap = new Map<string, FallbackModel>();
	for (const vendor of providers.keys()) {
		if (deadline !== undefined && Date.now() > deadline) {
			break;
		}
		try {
			const models = await withTimeout(
				vscode.lm.selectChatModels({ vendor }),
				MODEL_LOOKUP_TIMEOUT_MS,
				`${vendor}: timed out listing models`
			);
			for (const model of models
				.filter((candidate) => candidate.vendor === vendor)
				.sort((modelA, modelB) => modelA.name.localeCompare(modelB.name))) {
				candidateMap.set(`${model.vendor}/${model.id}`, { vendor: model.vendor, modelId: model.id });
			}
		} catch {
			// Skip a vendor whose model listing fails or times out; the rest can still be tried.
			continue;
		}
	}
	return [...candidateMap.values()];
}

function withoutCandidates(candidates: readonly FallbackModel[], exclude: ReadonlySet<string>): FallbackModel[] {
	return candidates.filter((candidate) => !exclude.has(`${candidate.vendor}/${candidate.modelId}`));
}

function chatHistoryMessages(context: vscode.ChatContext): vscode.LanguageModelChatMessage[] {
	const messages: vscode.LanguageModelChatMessage[] = [];
	for (const turn of context.history) {
		if (turn instanceof vscode.ChatRequestTurn) {
			messages.push(vscode.LanguageModelChatMessage.User(turn.prompt));
		} else if (turn instanceof vscode.ChatResponseTurn) {
			const text = turn.response
				.map((part) => (part instanceof vscode.ChatResponseMarkdownPart ? part.value.value : ''))
				.join('');
			if (text.trim()) {
				messages.push(vscode.LanguageModelChatMessage.Assistant(text));
			}
		}
	}
	return messages;
}

// Hard ceiling on how long `@bridge` will keep trying fallback candidates before giving up and
// reporting failure. Without this, several slow-but-not-hung candidates tried one after another
// (each legitimately taking up to MODEL_RESPONSE_TIMEOUT_MS) could still add up to minutes of
// silent "Thinking" with nothing on screen — this bounds the worst case and the `onAttempt`
// progress callback keeps the user informed of what is happening in the meantime.
// 90 s (v0.0.18, was 45 s): a slow or empty free model used to eat the whole budget before the next one was tried.
const CHAT_HANDLER_DEADLINE_MS = 90000;
const MAX_DISCOVERED_CANDIDATES = 6;

/* ------------------------------------------------------------------ ASC Studio jobs (v0.0.14) */
const ASCS_AGENT_REL = path.join('LocalAI', 'aiSolar', 'design-auto', 'scripts', 'ascs-agent', 'ascs_agent.py');
const ASCS_AGENT_TIMEOUT_MS = 10 * 60 * 1000;

async function exists(p: string): Promise<boolean> {
	try {
		await fs.access(p);
		return true;
	} catch {
		return false;
	}
}

/** ascs_agent.py: setting → <drive>:\LocalAI\aiSolar\design-auto\scripts\ascs-agent (laptop F:, home server C:). */
async function findAscsAgent(): Promise<{ script: string; python: string } | undefined> {
	const cfg = vscode.workspace.getConfiguration('copilotAgentBridge');
	const candidates: string[] = [];
	const configured = cfg.get<string>('ascsAgentScript', '').trim();
	if (configured) {candidates.push(configured);}
	for (const drive of 'FDEGCH') {candidates.push(`${drive}:\\${ASCS_AGENT_REL}`);}
	for (const script of candidates) {
		if (!(await exists(script))) {continue;}
		const root = path.resolve(path.dirname(script), '..', '..');
		const venv = path.join(root, '.venv', 'Scripts', 'python.exe');
		const python = cfg.get<string>('ascsPython', '').trim() || ((await exists(venv)) ? venv : 'python');
		return { script, python };
	}
	return undefined;
}

interface AscsRun {
	ok: boolean;
	result?: Record<string, any>;
	lines: string[];
	error?: string;
}

function runAscsAgent(agent: { script: string; python: string }, args: string[], onLine: (line: string) => void, token: vscode.CancellationToken): Promise<AscsRun> {
	return new Promise((resolve) => {
		const child = cp.spawn(agent.python, ['-I', agent.script, ...args], {
			cwd: path.dirname(agent.script),
			env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
			windowsHide: true,
		});
		const lines: string[] = [];
		let result: Record<string, any> | undefined;
		let buffer = '';
		let stderr = '';
		const onData = (chunk: Buffer) => {
			buffer += chunk.toString('utf8');
			let nl: number;
			while ((nl = buffer.indexOf('\n')) >= 0) {
				const line = buffer.slice(0, nl).replace(/\r$/, '');
				buffer = buffer.slice(nl + 1);
				if (line.startsWith('@@RESULT ')) {
					try { result = JSON.parse(line.slice(9)); } catch { /* reported below */ }
				} else if (line.trim()) {
					lines.push(line);
					onLine(line);
				}
			}
		};
		child.stdout.on('data', onData);
		child.stderr.on('data', (c: Buffer) => { stderr += c.toString('utf8'); });
		const timer = setTimeout(() => child.kill(), ASCS_AGENT_TIMEOUT_MS);
		const cancel = token.onCancellationRequested(() => child.kill());
		child.on('error', (e) => { clearTimeout(timer); cancel.dispose(); resolve({ ok: false, lines, error: e.message }); });
		child.on('close', () => {
			clearTimeout(timer);
			cancel.dispose();
			if (buffer.trim()) {onData(Buffer.from('\n'));}
			if (!result) {
				resolve({ ok: false, lines, error: stderr.trim().split(/\r?\n/).slice(-6).join('\n') || 'ไม่มีผลลัพธ์จาก ascs_agent.py' });
				return;
			}
			resolve({ ok: !!result.ok, result, lines, error: result.error });
		});
	});
}

function sevTh(sev: string): string {
	return sev === 'FAIL' ? '❌ ไม่ผ่าน' : sev === 'WARN' ? '⚠️ เตือน' : 'ℹ️ ข้อมูล';
}

function fileLink(p: string): string {
	return `[${path.basename(p)}](${vscode.Uri.file(p).toString()})`;
}

function renderAscsResult(intent: AscsIntent, run: AscsRun): string {
	const r = run.result ?? {};
	const out: string[] = [];
	if (!run.ok) {
		out.push(`**ทำงานใน ASC Studio ไม่สำเร็จ:** ${run.error ?? 'ไม่ทราบสาเหตุ'}`);
		if (run.lines.length) {out.push('', 'ขั้นที่ทำไปแล้ว:', ...run.lines.map((l) => `- ${l.replace(/^[·\s]+/, '')}`));}
		return out.join('\n');
	}
	if (r.cmd === 'list') {
		out.push('**งานใน ASC Studio (ล่าสุดก่อน)**', '');
		for (const p of (r.projects ?? []).slice(0, 15)) {out.push(`- ${p.name} — \`${p.path}\``);}
		return out.join('\n');
	}
	if (r.open) {
		const eq = (r.open.equipment ?? []).map((e: any) => `${e.label}${e.deviceId ? ` (${String(e.deviceId).split(':').pop()?.replace('|', ' ')})` : ''}`).join(' · ');
		out.push(`### เปิดงาน **${r.open.project}** แล้ว`, `อาคาร ${r.open.counts.buildings} · อุปกรณ์ ${r.open.counts.equipment} · เส้นทางสาย ${r.open.counts.routes}`, eq ? `อุปกรณ์: ${eq}` : '', `ไฟล์งาน: \`${r.open.file}\``, '');
	} else if (r.project) {
		out.push(`### งาน **${r.project}**`, '');
	}
	if (r.check) {
		const s = r.check.summary;
		out.push(`**ผลตรวจแบบ (ก่อนแก้):** ไม่ผ่าน ${s.fail} · เตือน ${s.warn} · ข้อมูล ${s.info}`, '');
	}
	if (r.fix) {
		const f = r.fix;
		out.push(`**เติมค่าตามมาตรฐานในโปรแกรม:** เตือน ${f.before.warn} → ${f.after.warn} · ไม่ผ่าน ${f.before.fail} → ${f.after.fail}`);
		for (const st of f.steps ?? []) {out.push(`- ${st.kept ? '✅' : '↩️ ย้อนคืน (ผลตรวจแย่ลง)'} ${st.step}: ${st.detail}`);}
		if (f.saved) {out.push('', `บันทึกแล้ว (ส่งออกเป็นโฟลเดอร์ใหม่ ไม่ทับงานเดิม): ${f.saved}`);}
		const decide = (f.remaining ?? []).filter((x: any) => x.kind === 'decide');
		const noField = (f.remaining ?? []).filter((x: any) => x.kind === 'no-field');
		if (decide.length) {
			out.push('', `**ต้องให้ลุงพีตัดสินใจ/ใส่ข้อมูลหน้างาน (${decide.length} ข้อ)** — โปรแกรมไม่มีค่ามาตรฐานให้เติมเอง`);
			decide.forEach((x: any, i: number) => out.push(`${i + 1}. ${sevTh(x.sev)} ${x.msg}${x.remedy ? ` → ${x.remedy}` : ''}`));
		}
		if (noField.length) {
			const uniq = [...new Set(noField.map((x: any) => x.msg))];
			out.push('', `**โปรแกรมยังไม่มีช่องให้กรอก (${noField.length} ข้อ)** — ต้องแก้โค้ด ASC Studio ไม่ใช่ข้อมูลงาน`);
			uniq.forEach((m) => out.push(`- ${m}`));
		}
		out.push('');
	} else if (r.check) {
		const items = (r.check.findings ?? []).filter((x: any) => x.sev !== 'INFO');
		items.slice(0, 25).forEach((x: any, i: number) => out.push(`${i + 1}. ${sevTh(x.sev)} ${x.msg}`));
		if (items.length) {out.push('', 'สั่ง "แก้ข้อมูลตามมาตรฐาน" เพื่อให้ผมเติมค่าที่โปรแกรมรองรับ', '');}
	}
	if (r.check_after) {
		const s = r.check_after.summary;
		out.push(`**ผลตรวจหลังแก้:** ไม่ผ่าน ${s.fail} · เตือน ${s.warn} · ข้อมูล ${s.info}`, '');
	}
	if (r.construct) {
		out.push(`**เปิดหน้าแบบก่อสร้างแล้ว** ในหน้าต่าง ASC Studio ของผู้ช่วย`, `ภาพหน้าจอ: ${fileLink(r.construct.screenshot)}`);
	} else if (r.shot_open) {
		out.push(`ภาพหน้าจอ: ${fileLink(r.shot_open)}`);
	}
	return out.filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n');
}

async function handleAscsIntent(intent: AscsIntent, prompt: string, stream: vscode.ChatResponseStream, token: vscode.CancellationToken): Promise<vscode.ChatResult> {
	const agent = await findAscsAgent();
	if (!agent) {
		const message = `ไม่พบ ascs_agent.py (ค้นที่ <ไดรฟ์>:\\${ASCS_AGENT_REL}) — ตั้งค่า copilotAgentBridge.ascsAgentScript`;
		stream.markdown(message);
		await logBridge({ kind: 'ascs', prompt, ok: false, error: message });
		return { errorDetails: { message } };
	}
	const args = ascsAgentArgs(intent);
	stream.progress('กำลังสั่งงาน ASC Studio…');
	const run = await runAscsAgent(agent, args, (line) => stream.progress(line.replace(/^[·\s]+/, '')), token);
	stream.markdown(renderAscsResult(intent, run));
	await logBridge({ kind: 'ascs', prompt, args, ok: run.ok, error: run.error, summary: run.result?.check_after?.summary ?? run.result?.check?.summary });
	return run.ok ? {} : { errorDetails: { message: run.error ?? 'ascs_agent failed' } };
}

/* ------------------------------------------------------------------ piBot in the ASC Studio window (v0.0.18) */
const AGENT_CDP_PORT = 9339;

/** Is the ASC Studio window that the assistant can drive (Edge debug port 9339) open right now? */
function agentWindowOpen(): Promise<boolean> {
	return new Promise((resolve) => {
		const req = http.get({ host: '127.0.0.1', port: AGENT_CDP_PORT, path: '/json/version', timeout: 800 }, (res) => { res.resume(); resolve(res.statusCode === 200); });
		req.on('timeout', () => { req.destroy(); resolve(false); });
		req.on('error', () => resolve(false));
	});
}

function renderPibotResult(cmd: PibotCommand, run: AscsRun): string {
	if (!run.ok) {
		return `**สั่งงาน ASC Studio ไม่สำเร็จ**\n\n${run.error ?? 'ไม่ทราบสาเหตุ'}`;
	}
	const r = (run.result?.say ?? run.result?.card ?? run.result?.press ?? {}) as Record<string, any>;
	const out: string[] = [];
	if (cmd.kind === 'say') {out.push(`ส่งเข้า **piBot** ในหน้าต่าง ASC Studio แล้ว: \`${cmd.text}\``);}
	if (cmd.kind === 'apply') {out.push('กด **Apply** บนการ์ดข้อเสนอล่าสุดแล้ว');}
	if (cmd.kind === 'dismiss') {out.push('กด **ไม่ใช้** บนการ์ดข้อเสนอล่าสุดแล้ว');}
	if (cmd.kind === 'press') {out.push(`กดปุ่ม **${r.button}** ในหน้าต่าง "${r.dialog}" แล้ว`);}
	const replies = (r.replies ?? []) as string[];
	if (replies.length) {
		out.push('', '**piBot ตอบ:**', ...replies.map((t) => '> ' + t.replace(/\n+/g, ' · ')));
	}
	if (r.pending) {
		out.push('', '⏸ **มีการ์ดข้อเสนอรอยืนยัน** (ยังไม่ได้เปลี่ยนงาน) — ตอบ `@bridge ทำเลย` เพื่อกด Apply · `@bridge ไม่ใช้` เพื่อทิ้ง · หรือกดเองในหน้าต่าง ASC Studio');
	}
	const dlg = (r.dialog && typeof r.dialog === 'object' ? r.dialog : r.after) as { title?: string; buttons?: string[] } | null | undefined;
	if (dlg && dlg.title) {
		out.push('', `🪟 **หน้าต่าง "${dlg.title}" เปิดรออยู่** — ปุ่ม: ${(dlg.buttons ?? []).map((b) => `\`${b}\``).join(' · ')}`, 'ตอบ `@bridge กด <ชื่อปุ่ม>` หรือกดเองในหน้าต่าง ASC Studio');
	}
	if (r.screenshot) {out.push('', `ภาพหน้าจอ: ${fileLink(String(r.screenshot))}`);}
	return out.join('\n');
}

async function handlePibotCommand(cmd: PibotCommand, prompt: string, stream: vscode.ChatResponseStream, token: vscode.CancellationToken): Promise<vscode.ChatResult> {
	const agent = await findAscsAgent();
	if (!agent) {
		const message = `ไม่พบ ascs_agent.py (ค้นที่ <ไดรฟ์>:\\${ASCS_AGENT_REL}) — ตั้งค่า copilotAgentBridge.ascsAgentScript`;
		stream.markdown(message);
		await logBridge({ kind: 'pibot', prompt, ok: false, error: message });
		return { errorDetails: { message } };
	}
	stream.progress(cmd.kind === 'say' ? 'กำลังส่งคำสั่งเข้า piBot ในหน้าต่าง ASC Studio (ไม่ใช้โควตา AI)…' : 'กำลังกดปุ่มในหน้าต่าง ASC Studio…');
	const run = await runAscsAgent(agent, pibotAgentArgs(cmd), (line) => stream.progress(line.replace(/^[·\s]+/, '')), token);
	stream.markdown(renderPibotResult(cmd, run));
	const r = (run.result?.say ?? run.result?.card ?? run.result?.press ?? {}) as Record<string, any>;
	await logBridge({ kind: 'pibot', prompt, cmd: cmd.kind, text: cmd.text, ok: run.ok, error: run.error, pending: r.pending, replies: (r.replies ?? []).map((t: string) => t.slice(0, 160)) });
	return run.ok ? {} : { errorDetails: { message: run.error ?? 'ascs_agent failed' } };
}

/* ------------------------------------------------------------------ ASC Studio knowledge base (v0.0.16) */
const KB_REL = path.join('LocalAI', 'aiSolar', 'design-auto', 'public', 'kb', 'kb.json');
let kbCache: { file: string; mtimeMs: number; index: KbIndex } | undefined;

/** kb.json: setting copilotAgentBridge.kbPath → <drive>:\LocalAI\aiSolar\design-auto\public\kb\kb.json · reloaded when the file changes (npm run kb:build). */
async function loadKb(): Promise<KbIndex | undefined> {
	const configured = vscode.workspace.getConfiguration('copilotAgentBridge').get<string>('kbPath', '').trim();
	const candidates = [...(configured ? [configured] : []), ...[...'FDEGCH'].map((d) => `${d}:\\${KB_REL}`)];
	for (const file of candidates) {
		try {
			const st = await fs.stat(file);
			if (kbCache && kbCache.file === file && kbCache.mtimeMs === st.mtimeMs) {return kbCache.index;}
			const data = JSON.parse(await fs.readFile(file, 'utf8')) as KbData;
			kbCache = { file, mtimeMs: st.mtimeMs, index: new KbIndex(data) };
			return kbCache.index;
		} catch {
			/* try next drive */
		}
	}
	return undefined;
}

/** Every model failed: say so in Thai, say what still works without AI, then the raw attempts (v0.0.18). */
function noModelMessage(attempts: readonly string[]): string {
	const quota = attempts.some((a) => /quota|credit limit|หมดโควตา/i.test(a));
	return [
		'**ตอนนี้ไม่มีโมเดล AI ที่ตอบได้**' + (quota ? ' — Copilot หมดโควตารายเดือน และโมเดลฟรีสำรองตอบไม่ทัน/เชื่อมต่อไม่ได้' : ''),
		'',
		'ยังใช้ได้โดยไม่ต้องมี AI:',
		'- สั่งงาน ASC Studio ผ่าน piBot: `@bridge ใน ascs ส่งออกทั้งหมด` · `@bridge ใน ascs ใส่ ระยะร่น = 2 ในข้อมูลโครงการ` (เปิดหน้าต่าง "ASC Studio (ผู้ช่วยคุมได้)" อยู่ = พิมพ์คำสั่งได้เลย)',
		'- ตรวจ/เติมข้อมูล/แบบก่อสร้าง: `@bridge ตรวจแบบ` · `@bridge เปิดงาน <ชื่อ> ตรวจแล้วแก้`',
		'- เปิดโปรแกรม: `@bridge เปิด <ชื่อโปรแกรม>`',
		'',
		'ลองถามใหม่อีกครั้งได้ (โมเดลฟรีบางครั้งช้าชั่วคราว)',
		'',
		'<details><summary>รายละเอียดที่ลอง</summary>',
		'',
		...attempts.map((attempt) => `- ${attempt}`),
		'</details>',
	].join('\n');
}

function createBridgeChatHandler(): vscode.ChatRequestHandler {
	return async (request, context, stream, token) => {
		// "Open X" is handled directly, without any model: free fallback models often refuse to call
		// tools ("I'm an AI, I can't open programs"), and this must keep working even when every
		// model is out of credit.
		// ASC Studio jobs (open project · check equipment · fix to program standards · construction drawings)
		// run the Playwright driver in design-auto directly, for the same reason.
		if (isCapabilityQuestion(request.prompt)) {
			stream.markdown(BRIDGE_CAPABILITIES_MD);
			await logBridge({ kind: 'help', prompt: request.prompt, ok: true });
			return {};
		}
		// piBot in the ASC Studio window (v0.0.18 · ลุงพี 10 Dec 2026): every menu and dialog field, no AI model or credit needed.
		const pibot = parsePibotCommand(request.prompt, await agentWindowOpen());
		if (pibot?.explicit) {
			return handlePibotCommand(pibot, request.prompt, stream, token);
		}
		const ascsIntent = parseAscsIntent(request.prompt);
		if (ascsIntent) {
			return handleAscsIntent(ascsIntent, request.prompt, stream, token);
		}
		if (pibot) {
			return handlePibotCommand(pibot, request.prompt, stream, token);
		}
		const openIntent = parseOpenIntent(request.prompt);
		if (openIntent) {
			const match = bestShortcutMatch(openIntent, await listShortcuts());
			if (match) {
				stream.progress(`กำลังเปิด ${match.name}…`);
				try {
					await launchShortcut(match.path);
					stream.markdown(`เปิด **${path.parse(match.name).name}** ให้แล้วครับ\n\n\`${match.path}\``);
					await logBridge({ kind: 'open', prompt: request.prompt, target: match.path, score: match.score, ok: true });
					return {};
				} catch (error) {
					const message = error instanceof Error ? error.message : String(error);
					stream.markdown(`เปิด **${path.parse(match.name).name}** ไม่สำเร็จ: ${message}\n\n\`${match.path}\``);
					await logBridge({ kind: 'open', prompt: request.prompt, target: match.path, ok: false, error: message });
					return { errorDetails: { message } };
				}
			}
			await logBridge({ kind: 'open-nomatch', prompt: request.prompt, target: openIntent.target });
		}

		// Knowledge base first (ลุงพี 9 Dec 2026: "ต้องอ่านคลังความรู้ด้วย ไม่ใช่เดา").
		stream.progress('กำลังค้นคลังความรู้ ASC Studio…');
		const kb = await loadKb();
		let kbHits: KbHit[] = [];
		let kbMiss: KbHit[] | undefined;
		if (kb) {
			const hits = kb.search(request.prompt, 4);
			const programQ = isProgramQuestion(request.prompt, hits);
			if (confident(hits) || (programQ && hits[0] && hits[0].coverage >= 0.3)) {
				kbHits = usableHits(hits);
			} else if (programQ) {
				// Not in the KB (v0.0.17 · ลุงพี 10 Dec 2026): say so first, then let the model answer —
				// labelled 🌐 "not from the manual". The question is kept in kb-gaps.jsonl for adding to the KB later.
				kbMiss = hits;
				stream.markdown(kbNotFound(hits));
				await logBridge({ kind: 'kb-miss', prompt: request.prompt, near: hits.slice(0, 3).map((h) => h.chunk.id) });
				await logKbGap(request.prompt, hits);
			}
		}
		const kbFooter = (answer: string): string => `\n\n---\n*${kbMiss ? kbMissLabel(kb?.version) : sourceLabel(answer, kbHits, kb?.version)}*`;

		const providers = installedProviders();
		const primary: FallbackModel | undefined = request.model
			? { vendor: request.model.vendor, modelId: request.model.id }
			: undefined;
		const justification = 'Answer this chat message, automatically trying a free fallback model if the primary one is unavailable or out of quota. May call this extension\'s own tools, including running a shell command, to actually carry out the request instead of only describing the steps.';
		const deadline = Date.now() + CHAT_HANDLER_DEADLINE_MS;
		const onAttempt = (candidate: FallbackModel) => stream.progress(`กำลังลอง ${candidate.vendor}/${candidate.modelId}…`);
		const bridgeToolInfos = vscode.lm.tools.filter((tool) => tool.name.startsWith(BRIDGE_TOOL_PREFIX));
		const agentTools: AgentToolContext | undefined = bridgeToolInfos.length
			? {
				tools: bridgeToolInfos.map((tool) => ({ name: tool.name, description: tool.description, inputSchema: tool.inputSchema })),
				toolInvocationToken: request.toolInvocationToken,
				onToolCall: (name) => stream.progress(`กำลังเรียกใช้เครื่องมือ ${name}…`),
			}
			: undefined;
		// There is no "system" role in the chat message API, and the `justification` string above is
		// only shown to the user in a permission prompt — it is never sent to the model. Weaker/free
		// models otherwise tend to just describe the steps in text instead of calling a tool, so the
		// instruction to actually act has to be a real message in the conversation itself.
		const toolInstruction = agentTools
			? [vscode.LanguageModelChatMessage.User(
				'You have tools available, including agent_bridge_run_command, which runs a real shell command on the user\'s own machine and returns its output, ' +
				'and file tools for coding work: agent_bridge_find_files, agent_bridge_search_text and agent_bridge_read_file to look at the workspace, and agent_bridge_edit_file to change a file (the user confirms each edit). ' +
				'For code questions, read the relevant files first instead of guessing their contents. ' +
				'When the user asks you to open an application, run a script, check or change something on their machine, or otherwise take an action, you must call the appropriate tool yourself and report what actually happened — do not just describe the steps for the user to do manually. ' +
				'Only answer in plain text, with no tool call, when the request is a question that does not require taking an action.'
			)]
			: [];
		const kbMessage = kbHits.length && kb ? [vscode.LanguageModelChatMessage.User(kbContextMessage(kbHits, kb.version))]
			: kbMiss ? [vscode.LanguageModelChatMessage.User(kbMissMessage(kbMiss))] : [];
		// Code chat (v0.0.17): files attached with #file / selection, or the open editor when the prompt is about code.
		const codeContext = await codeContextMessages(request);
		if (codeContext.label) {stream.progress(`อ่าน ${codeContext.label}…`);}
		const messages = [...toolInstruction, ...chatHistoryMessages(context), ...kbMessage, ...codeContext.messages, vscode.LanguageModelChatMessage.User(request.prompt)];

		// Staged, cheapest-first: only pay for the expensive "discover every installed model"
		// step if the primary model AND the fixed free-model defaults both failed.
		const tried = new Set<string>();
		const attempts: string[] = [];
		const quotaSkip = primary?.vendor === 'copilot' && Date.now() < copilotQuotaUntil;
		if (quotaSkip) {
			attempts.push('copilot: ข้าม — Copilot หมดโควตารายเดือน (ใช้โมเดลฟรีแทน)');
			stream.progress('Copilot หมดโควตา — ใช้โมเดลฟรีแทน…');
		}
		const cheapStages: FallbackModel[][] = [primary && !quotaSkip ? [primary] : [], [...DEFAULT_FALLBACKS]];
		for (const stage of cheapStages) {
			if (token.isCancellationRequested || Date.now() > deadline) {
				break;
			}
			const remaining = withoutCandidates(stage, tried);
			if (!remaining.length) {
				continue;
			}
			for (const candidate of remaining) {
				tried.add(`${candidate.vendor}/${candidate.modelId}`);
			}
			const result = await tryCandidatesInOrder(remaining, primary, providers, messages, justification, token, { deadline, onAttempt, agentTools });
			if ('text' in result) {
				stream.markdown(result.text);
				stream.markdown(kbFooter(result.text));
				if (result.usedFallback) {
					stream.markdown(`\n*(ตอบโดย \`${result.candidate.vendor}/${result.model.name}\` — โมเดลหลักใช้ไม่ได้ จึงสลับให้อัตโนมัติ)*`);
				}
				await logBridge({ kind: 'model', prompt: request.prompt, model: `${result.candidate.vendor}/${result.candidate.modelId}`, ok: true, reply: result.text.slice(0, 300) });
				return {};
			}
			attempts.push(...result.attempts);
		}

		if (!token.isCancellationRequested && Date.now() <= deadline) {
			const discovered = withoutCandidates(await discoverAllInstalledModels(providers, deadline), tried).slice(0, MAX_DISCOVERED_CANDIDATES);
			if (discovered.length) {
				const result = await tryCandidatesInOrder(discovered, primary, providers, messages, justification, token, { deadline, onAttempt, agentTools });
				if ('text' in result) {
					stream.markdown(result.text);
					stream.markdown(kbFooter(result.text));
					stream.markdown(`\n*(ตอบโดย \`${result.candidate.vendor}/${result.model.name}\` — โมเดลหลักใช้ไม่ได้ จึงสลับให้อัตโนมัติ)*`);
					await logBridge({ kind: 'model', prompt: request.prompt, model: `${result.candidate.vendor}/${result.candidate.modelId}`, ok: true, reply: result.text.slice(0, 300) });
					return {};
				}
				attempts.push(...result.attempts);
			}
		}

		await logBridge({ kind: 'model', prompt: request.prompt, ok: false, attempts, kb: kbHits.map((h) => h.chunk.id) });
		if (kbMiss) {
			stream.markdown(noModelMessage(attempts));
			return { errorDetails: { message: 'ไม่มีโมเดล AI ที่ตอบได้ตอนนี้ — ดูรายละเอียดด้านบน' } };
		}
		if (kbHits.length) {
			// No model left, but the KB has the answer: show it as the program's no-AI mode does.
			stream.markdown(kbDirectAnswer(kbHits));
			stream.markdown(`${kbFooter('[1]')}\n*(ไม่มีโมเดล AI ที่ใช้ได้ตอนนี้ จึงแสดงคำตอบจากคลังความรู้โดยตรง)*`);
			return {};
		}
		stream.markdown(noModelMessage(attempts));
		return { errorDetails: { message: 'ไม่มีโมเดล AI ที่ตอบได้ตอนนี้ — ดูรายละเอียดด้านบน' } };
	};
}

class ListProvidersTool implements vscode.LanguageModelTool<EmptyInput> {
	prepareInvocation(): vscode.PreparedToolInvocation {
		return { invocationMessage: 'Checking installed AI provider extensions' };
	}

	async invoke(
		_options: vscode.LanguageModelToolInvocationOptions<EmptyInput>,
		_token: vscode.CancellationToken
	): Promise<vscode.LanguageModelToolResult> {
		const providers = installedProviders();
		if (!providers.size) {
			return resultText('No installed extension contributes a language model chat provider.');
		}

		const rows = [...providers.entries()]
			.sort(([vendorA], [vendorB]) => vendorA.localeCompare(vendorB))
			.map(([vendor, extensionIds]) => `- ${vendor} (${[...extensionIds].sort().join(', ')})`);
		return resultText(`Installed provider vendors:\n${rows.join('\n')}`);
	}
}

class ListModelsTool implements vscode.LanguageModelTool<ListModelsInput> {
	prepareInvocation(options: vscode.LanguageModelToolInvocationPrepareOptions<ListModelsInput>): vscode.PreparedToolInvocation {
		return { invocationMessage: `Listing models from ${options.input.vendor}` };
	}

	async invoke(
		options: vscode.LanguageModelToolInvocationOptions<ListModelsInput>,
		_token: vscode.CancellationToken
	): Promise<vscode.LanguageModelToolResult> {
		const vendor = options.input.vendor.trim();
		if (!installedProviders().has(vendor)) {
			throw new Error(`Unknown provider vendor "${vendor}". List installed provider extensions first.`);
		}

		const models = await vscode.lm.selectChatModels({ vendor });
		if (!models.length) {
			return resultText(`No models are currently available from ${vendor}.`);
		}

		const rows = models
			.filter((model) => model.vendor === vendor)
			.sort((modelA, modelB) => modelA.name.localeCompare(modelB.name))
			.map((model) => `- ${model.name} | vendor=${model.vendor} | id=${model.id} | family=${model.family} | version=${model.version}`);
		return resultText(`Models from ${vendor}:\n${rows.join('\n')}`);
	}
}

class DelegateTool implements vscode.LanguageModelTool<{ agents: AgentRequest[] }> {
	prepareInvocation(options: vscode.LanguageModelToolInvocationPrepareOptions<{ agents: AgentRequest[] }>): vscode.PreparedToolInvocation {
		let agents: AgentRequest[];
		try {
			agents = parseAgentRequests(options.input);
		} catch {
			return {
				invocationMessage: 'Validating provider-agent requests',
				confirmationMessages: {
					title: 'Review provider-agent requests',
					message: 'The request list is invalid. No task will be sent unless it passes validation.',
				},
			};
		}

		const preview = agents.map((agent, index) => {
			const taskPreview = agent.task.length > 500 ? `${agent.task.slice(0, 500)}…` : agent.task;
			const fallbacks = fallbackCandidates(agent).map((fallback) => `${fallback.vendor}/${fallback.modelId}`).join(', ');
			const fallbackPreview = fallbacks
				? `\nFallback order: ${fallbacks}${agent.allowAutoFallback === false ? '' : '\nThen try every available installed provider/model.'}`
				: agent.allowAutoFallback === false ? '\nAutomatic fallback: disabled' : '\nAutomatic fallback: every available installed provider/model';
			return `${index + 1}. ${agent.role} · ${agent.vendor}/${agent.modelId}\n${taskPreview}${fallbackPreview}`;
		}).join('\n\n');
		return {
			invocationMessage: `Consulting ${agents.length} provider agent${agents.length === 1 ? '' : 's'} with automatic fallback`,
			confirmationMessages: {
				title: `Send ${agents.length} task${agents.length === 1 ? '' : 's'} to AI provider${agents.length === 1 ? '' : 's'}?`,
				message: `Only the task text below will be sent. If the selected model exhausts credits or becomes unavailable, this bridge may automatically retry the listed or discovered fallback models. Providers may run locally or online; do not include secrets or customer data.\n\n${preview}`,
			},
		};
	}

	async invoke(
		options: vscode.LanguageModelToolInvocationOptions<{ agents: AgentRequest[] }>,
		token: vscode.CancellationToken
	): Promise<vscode.LanguageModelToolResult> {
		const agents = parseAgentRequests(options.input);
		const providers = installedProviders();
		const results = await Promise.all(agents.map(async (agent) => {
			const primary: FallbackModel = { vendor: agent.vendor, modelId: agent.modelId };
			const explicitCandidates = [primary, ...fallbackCandidates(agent)];
			const tried = new Set<string>(explicitCandidates.map((candidate) => `${candidate.vendor}/${candidate.modelId}`));
			const messages = [vscode.LanguageModelChatMessage.User(buildAgentPrompt(agent))];
			const justification = `Delegate a ${agent.role} task, with fallback enabled.`;

			let result = await tryCandidatesInOrder(explicitCandidates, primary, providers, messages, justification, token);
			if (!('text' in result) && agent.allowAutoFallback !== false && !token.isCancellationRequested) {
				const discovered = withoutCandidates(await discoverAllInstalledModels(providers), tried);
				if (discovered.length) {
					const discoveredResult = await tryCandidatesInOrder(discovered, primary, providers, messages, justification, token);
					result = 'text' in discoveredResult
						? discoveredResult
						: { attempts: [...result.attempts, ...discoveredResult.attempts] };
				}
			}

			if ('text' in result) {
				const header = result.usedFallback
					? `### ${agent.role} (${result.candidate.vendor}/${result.model.name}) [fallback]`
					: `### ${agent.role} (${result.candidate.vendor}/${result.model.name})`;
				return `${header}\n${result.text}`;
			}
			return `### ${agent.role} (${agent.vendor}/${agent.modelId})\nAll available models failed.\n${result.attempts.map((attempt) => `- ${attempt}`).join('\n')}`;
		}));

		return resultText(results.join('\n\n'));
	}
}

const RUN_COMMAND_TIMEOUT_MS = 30000;
const MAX_COMMAND_OUTPUT_CHARS = 4000;

class RunCommandTool implements vscode.LanguageModelTool<RunCommandInput> {
	prepareInvocation(options: vscode.LanguageModelToolInvocationPrepareOptions<RunCommandInput>): vscode.PreparedToolInvocation {
		const command = options.input.command;
		const cwd = options.input.cwd?.trim();
		return {
			invocationMessage: `Running: ${command}`,
			confirmationMessages: {
				title: 'Run shell command?',
				message: new vscode.MarkdownString(
					`This will run the following command on your machine${cwd ? ` in \`${cwd}\`` : ''}:\n\n\`\`\`\n${command}\n\`\`\``
				),
			},
		};
	}

	async invoke(
		options: vscode.LanguageModelToolInvocationOptions<RunCommandInput>,
		token: vscode.CancellationToken
	): Promise<vscode.LanguageModelToolResult> {
		const command = options.input.command.trim();
		if (!command) {
			throw new Error('"command" must be a non-empty string.');
		}
		const cwd = options.input.cwd?.trim() || vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;

		const truncate = (text: string) =>
			text.length > MAX_COMMAND_OUTPUT_CHARS ? `${text.slice(0, MAX_COMMAND_OUTPUT_CHARS)}\n[output truncated]` : text;

		const outcome = await new Promise<{ stdout: string; stderr: string; exitCode: number | null; failure?: string }>((resolve) => {
			const child = cp.exec(command, { cwd, timeout: RUN_COMMAND_TIMEOUT_MS, maxBuffer: 10 * 1024 * 1024 }, (error, stdout, stderr) => {
				if (token.isCancellationRequested) {
					resolve({ stdout, stderr, exitCode: null, failure: 'Cancelled.' });
					return;
				}
				const exitCode = error && typeof (error as cp.ExecException).code === 'number' ? (error as cp.ExecException).code as number : error ? null : 0;
				resolve({ stdout, stderr, exitCode, failure: error && exitCode === null ? error.message : undefined });
			});
			token.onCancellationRequested(() => child.kill());
		});

		const lines = [
			`Exit code: ${outcome.exitCode ?? 'unknown'}`,
			outcome.stdout.trim() ? `stdout:\n${truncate(outcome.stdout.trim())}` : 'stdout: (empty)',
			outcome.stderr.trim() ? `stderr:\n${truncate(outcome.stderr.trim())}` : 'stderr: (empty)',
		];
		if (outcome.failure) {
			lines.push(`Error: ${outcome.failure}`);
		}
		return resultText(lines.join('\n\n'));
	}
}

export function activate(context: vscode.ExtensionContext): void {
	const logDir = context.globalStorageUri.fsPath;
	bridgeLogFile = path.join(logDir, 'bridge-log.jsonl');
	kbGapFile = path.join(logDir, 'kb-gaps.jsonl');
	void fs.mkdir(logDir, { recursive: true }).catch(() => { bridgeLogFile = undefined; kbGapFile = undefined; });
	context.subscriptions.push(
		vscode.lm.registerTool(PROVIDER_TOOL, new ListProvidersTool()),
		vscode.lm.registerTool(MODELS_TOOL, new ListModelsTool()),
		vscode.lm.registerTool(DELEGATE_TOOL, new DelegateTool()),
		vscode.lm.registerTool(RUN_COMMAND_TOOL, new RunCommandTool()),
		vscode.lm.registerTool('agent_bridge_read_file', new ReadFileTool()),
		vscode.lm.registerTool('agent_bridge_find_files', new FindFilesTool()),
		vscode.lm.registerTool('agent_bridge_search_text', new SearchTextTool()),
		vscode.lm.registerTool('agent_bridge_edit_file', new EditFileTool()),
		vscode.commands.registerCommand('copilotAgentBridge.openKbGaps', async () => {
			if (!kbGapFile || !(await exists(kbGapFile))) {
				void vscode.window.showInformationMessage('ยังไม่มีคำถามที่ไม่พบในคลังความรู้ ASC Studio');
				return;
			}
			await vscode.window.showTextDocument(vscode.Uri.file(kbGapFile));
		}),
		vscode.chat.createChatParticipant(CHAT_PARTICIPANT, createBridgeChatHandler())
	);
}

export function deactivate(): void {}
