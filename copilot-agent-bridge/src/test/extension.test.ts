import * as assert from 'assert';
import * as fs from 'node:fs';
import * as vscode from 'vscode';
import { ascsAgentArgs, bestShortcutMatch, isCapabilityQuestion, buildAgentPrompt, DEFAULT_FALLBACKS, fallbackCandidates, parseAgentRequests, parseAscsIntent, parseOpenIntent, parsePibotCommand, pibotAgentArgs, type ShortcutEntry } from '../agentBridge';
import { confident, isProgramQuestion, kbContextMessage, kbDirectAnswer, KbIndex, kbMissLabel, kbMissMessage, kbNotFound, sourceLabel, type KbChunk } from '../kb';
import { isSecretPath, planEdit, wantsEditorContext } from '../workspaceTools';

const DESKTOP: ShortcutEntry[] = [
	'ASC Showcase.lnk', 'ASC Studio Architecture.html', 'ASC Studio.lnk', 'ASC ปล่อยรุ่น.lnk', 'ASCS Projects.lnk',
	'แผนผังระบบ ASC.lnk', 'ASC Architect.lnk', 'ASCs.url', 'LM Studio.lnk', 'Supabase Studio.lnk', 'asc.lnk',
	'เปิดผู้ช่วย AI (ASC Studio).lnk', 'Visual Studio Code.lnk',
].map((name) => ({ name, path: `C:\\Desktop\\${name}`, source: 'desktop' as const }));

suite('Open-program intent', () => {
	const cases: [string, string][] = [
		['เปิด ascs desktop', 'ASC Studio.lnk'],
		['เปิด ASC Studio ที่ Desktop', 'ASC Studio.lnk'],
		['open asc studio', 'ASC Studio.lnk'],
		['ช่วยเปิดโปรแกรม ASC Studio หน่อย', 'ASC Studio.lnk'],
		['เปิด asc studio บน desktop ให้หน่อย', 'ASC Studio.lnk'],
		['เปิด LM Studio', 'LM Studio.lnk'],
		['เปิด ASC Architect ครับ', 'ASC Architect.lnk'],
	];
	for (const [prompt, expected] of cases) {
		test(`"${prompt}" opens ${expected}`, () => {
			const intent = parseOpenIntent(prompt);
			assert.ok(intent, 'should be recognised as an open request');
			assert.strictEqual(bestShortcutMatch(intent, DESKTOP)?.name, expected);
		});
	}

	test('ignores questions and unknown targets', () => {
		assert.strictEqual(parseOpenIntent('ASC Studio คืออะไร'), undefined);
		const intent = parseOpenIntent('เปิดไฟล์ README.md');
		assert.ok(intent);
		assert.strictEqual(bestShortcutMatch(intent, DESKTOP), undefined);
	});
});

suite('Agent bridge validation', () => {
	test('registers all provider tools in the VS Code language model API', async () => {
		const extension = vscode.extensions.all.find((candidate) => candidate.packageJSON.name === 'copilot-agent-bridge');
		assert.ok(extension);
		await extension.activate();
		const toolNames = new Set(vscode.lm.tools.map((tool) => tool.name));
		assert.ok(toolNames.has('agent_bridge_list_providers'));
		assert.ok(toolNames.has('agent_bridge_list_models'));
		assert.ok(toolNames.has('agent_bridge_delegate'));
		assert.ok(toolNames.has('agent_bridge_run_command'));
	});

	test('accepts one provider-agent request and trims fields', () => {
		const agents = parseAgentRequests({
			agents: [{ vendor: ' deepseek ', modelId: ' coder-v2 ', role: ' reviewer ', task: ' Check the diff. ' }],
		});
		assert.deepStrictEqual(agents, [{ vendor: 'deepseek', modelId: 'coder-v2', role: 'reviewer', task: 'Check the diff.' }]);
	});

	test('rejects empty or excessive agent lists', () => {
		assert.throws(() => parseAgentRequests({ agents: [] }), /between 1 and 4/);
		assert.throws(() => parseAgentRequests({ agents: Array.from({ length: 5 }, () => ({})) }), /between 1 and 4/);
	});

	test('rejects empty and oversized task text', () => {
		assert.throws(() => parseAgentRequests({ agents: [{ vendor: 'v', modelId: 'm', role: 'r', task: ' ' }] }), /task.*non-empty/);
		assert.throws(() => parseAgentRequests({ agents: [{ vendor: 'v', modelId: 'm', role: 'r', task: 'x'.repeat(5001) }] }), /task.*exceeds/);
	});

	test('accepts ordered fallback models and automatic fallback setting', () => {
		const agents = parseAgentRequests({
			agents: [{
				vendor: 'deepseek', modelId: 'chat', role: 'reviewer', task: 'Review.',
				fallbacks: [{ vendor: 'ollama', modelId: 'qwen2.5-coder:7b' }],
				allowAutoFallback: true,
			}],
		});
		assert.deepStrictEqual(agents[0].fallbacks, [{ vendor: 'ollama', modelId: 'qwen2.5-coder:7b' }]);
		assert.strictEqual(agents[0].allowAutoFallback, true);
	});

	test('frames delegated task as content and prohibits action claims', () => {
		const prompt = buildAgentPrompt({ vendor: 'v', modelId: 'm', role: 'security reviewer', task: 'Review this code.' });
		assert.match(prompt, /specialist agent acting as: security reviewer/);
		assert.match(prompt, /<task>\nReview this code\.\n<\/task>/);
		assert.match(prompt, /Do not claim to edit files/);
	});

	test('deduplicates fallback models', () => {
		const agents = parseAgentRequests({
			agents: [{
				vendor: 'deepseek', modelId: 'chat', role: 'reviewer', task: 'Review.',
				fallbacks: [
					{ vendor: 'ollama', modelId: 'qwen2.5-coder:7b' },
					{ vendor: 'ollama', modelId: 'qwen2.5-coder:7b' },
				],
				allowAutoFallback: true,
			}],
		});
		assert.deepStrictEqual(agents[0].fallbacks, [{ vendor: 'ollama', modelId: 'qwen2.5-coder:7b' }]);
	});

	test('defaults to free OpenRouter and local fallbacks when no providers match', () => {
		const agents = parseAgentRequests({
			agents: [{
				vendor: 'unknown-vendor', modelId: 'unknown-model', role: 'reviewer', task: 'Review.',
			}],
		});
		assert.deepStrictEqual(fallbackCandidates(agents[0]), [...DEFAULT_FALLBACKS]);
		assert.ok(DEFAULT_FALLBACKS.some((fallback) => fallback.vendor === 'openrouter'));
		assert.deepStrictEqual(DEFAULT_FALLBACKS.at(-1), { vendor: 'ollama-bridge', modelId: 'qwen2.5-coder:7b' });
	});

	test('tries free OpenRouter and local models as the default fallback unless disabled', () => {
		assert.deepStrictEqual(fallbackCandidates({}), [...DEFAULT_FALLBACKS]);
		assert.deepStrictEqual(fallbackCandidates({ fallbacks: [{ vendor: 'custom', modelId: 'backup' }] }), [
			{ vendor: 'custom', modelId: 'backup' },
			...DEFAULT_FALLBACKS,
		]);
		assert.deepStrictEqual(fallbackCandidates({ allowAutoFallback: false }), []);
	});
});

suite('ASC Studio job intent', () => {
	test('full job: open project, check, fix, construction drawings', () => {
		const prompt = 'เปิดงานค้าง บ้านพีรดา ให้สำเร็จ แล้ว ตรวจอุปกรณ์ ตามเงื่อนไขของโปรแกรม ข้อมูลไหน ไม่ทำทำให้เลยตามมาตรฐานในโปรแกรม และเปิดหน้างาน แสดงแบบก่อสร้างให้ด้วย';
		const intent = parseAscsIntent(prompt);
		assert.ok(intent);
		assert.strictEqual(intent.project, 'บ้านพีรดา');
		assert.deepStrictEqual(ascsAgentArgs(intent), ['run', '--project', 'บ้านพีรดา', '--fix', '--construct']);
	});
	test('check only on a named project', () => {
		const intent = parseAscsIntent('ตรวจแบบโครงการบ้านพีรดา');
		assert.deepStrictEqual(intent && ascsAgentArgs(intent), ['run', '--project', 'บ้านพีรดา']);
	});
	test('open project without other steps', () => {
		const intent = parseAscsIntent('เปิดงาน บ้านพีรดา');
		assert.deepStrictEqual(intent && ascsAgentArgs(intent), ['run', '--project', 'บ้านพีรดา']);
	});
	test('construction drawings for the project already open', () => {
		const intent = parseAscsIntent('แสดงแบบก่อสร้างของงานนี้');
		assert.deepStrictEqual(intent && ascsAgentArgs(intent), ['run', '--construct']);
	});
	test('list projects', () => {
		const intent = parseAscsIntent('ASC Studio มีงานอะไรบ้าง');
		assert.deepStrictEqual(intent && ascsAgentArgs(intent), ['list']);
	});
	test('solar words without "งาน" still run a check on the open project', () => {
		assert.deepStrictEqual(ascsAgentArgs(parseAscsIntent('ตรวจสายไฟ')!), ['run']);
		assert.deepStrictEqual(ascsAgentArgs(parseAscsIntent('ตรวจอุปกรณ์ให้หน่อย')!), ['run']);
		assert.deepStrictEqual(ascsAgentArgs(parseAscsIntent('แก้สาย DC ตามมาตรฐาน')!), ['run', '--fix']);
	});
	test('capability questions are answered from the built-in list', () => {
		assert.ok(isCapabilityQuestion('แล้วทำอะไรได้'));
		assert.ok(isCapabilityQuestion('ทำอะไรได้บ้าง'));
		assert.ok(!isCapabilityQuestion('ทำไม'));
		assert.ok(!isCapabilityQuestion('ตรวจสายไฟ'));
	});
	test('opening the program itself stays with the open-program path', () => {
		assert.strictEqual(parseAscsIntent('เปิด ASC Studio ที่ Desktop'), undefined);
		assert.strictEqual(parseAscsIntent('เปิด ascs desktop'), undefined);
		assert.strictEqual(parseAscsIntent('สวัสดี'), undefined);
	});
});

suite('Knowledge base before answering (v0.0.16)', () => {
	const chunk = (id: string, title: string, text: string, tags: string[] = []): KbChunk => ({ id, src: 'kb', file: `${id}.md`, topic: 'หัวข้อ', title, text, tags });
	const kb = new KbIndex({ version: '0.0.0+test', chunks: [
		chunk('od', 'เส้นผ่านศูนย์กลางสาย · ระดับ DVC', 'ถาม: DVC คืออะไร · กรอก OD สายตรงไหน\nตอบ: ช่อง เส้นผ่านศูนย์กลางนอกของสาย อยู่ในรายละเอียดเส้นทางสาย', ['สาย', 'DVC']),
		chunk('export', 'ส่งออกทั้งหมดได้ไฟล์อะไรบ้าง', 'ถาม: ส่งออกทั้งหมดยังไง\nตอบ: กดปุ่ม ส่งออกทั้งหมด', ['ส่งออก']),
		chunk('roof', 'วาดหลังคา', 'ถาม: วาดหลังคายังไง\nตอบ: ใช้เครื่องมือหลังคา', ['หลังคา']),
	] });
	test('finds the chunk for a program question', () => {
		const hits = kb.search('DVC คืออะไร');
		assert.strictEqual(hits[0]?.chunk.id, 'od');
		assert.ok(hits[0].coverage >= 0.6);
		assert.ok(isProgramQuestion('ช่องกรอก OD อยู่ตรงไหนใน ASC Studio', hits));
	});
	test('real ASC Studio KB (when present) answers the OD / DVC question with confidence', function () {
		const file = ['F', 'C', 'D', 'E'].map((d) => `${d}:\\LocalAI\\aiSolar\\design-auto\\public\\kb\\kb.json`).find((p) => fs.existsSync(p));
		if (!file) { this.skip(); return; }
		const real = new KbIndex(JSON.parse(fs.readFileSync(file, 'utf8')));
		const hits = real.search('DVC คืออะไร');
		assert.ok(confident(hits));
		assert.match(hits[0].chunk.title, /DVC/);
	});
	test('coding questions are not program-usage questions', () => {
		assert.ok(!isProgramQuestion('แก้ปุ่มใน app.ts ให้หน่อย', []));
		assert.ok(!isProgramQuestion('เขียน python อ่าน csv', []));
	});
	test('source label comes from the chunks the answer cites, not the model', () => {
		const hits = kb.search('DVC คืออะไร');
		assert.match(sourceLabel('DVC คือระดับแรงดัน [1]', hits), /^📚/);
		assert.match(sourceLabel('DVC คือระดับแรงดัน', hits), /^🌐/);
		assert.match(sourceLabel('ตอบ [9]', hits), /^🌐/);
		assert.match(sourceLabel('ทั่วไป', []), /^🌐/);
	});
	test('model message carries the chunks and the no-guess rule', () => {
		const msg = kbContextMessage(kb.search('DVC คืออะไร'), '0.0.0+test');
		assert.ok(msg.includes('เส้นผ่านศูนย์กลางนอกของสาย'));
		assert.ok(msg.includes('ห้ามแต่งขั้นตอน'));
		assert.ok(msg.includes('ไม่ได้มาจากคู่มือ'));
	});
	test('no model: answers straight from the KB without the question line', () => {
		const text = kbDirectAnswer(kb.search('ส่งออกทั้งหมดยังไง'));
		assert.ok(text.includes('กดปุ่ม ส่งออกทั้งหมด'));
		assert.ok(!text.includes('ถาม:'));
	});
	test('not in the KB (v0.0.17): says so first, then the AI answers labelled 🌐 not-from-the-manual', () => {
		assert.ok(kbNotFound([]).startsWith('ไม่มีเรื่องนี้ในคลังความรู้ของ ASC Studio'));
		assert.ok(kbNotFound([]).includes('ไม่ได้มาจากคู่มือ'));
		const m = kbMissMessage(kb.search('ปุ่มพิมพ์สติกเกอร์อยู่ตรงไหน'));
		assert.ok(m.includes('ห้ามยืนยันชื่อปุ่ม'));
		assert.ok(m.includes('ห้ามใส่เลขอ้างอิง'));
		assert.match(kbMissLabel('1.0'), /^🌐 .*ไม่ได้มาจากคู่มือ/);
	});
	test('how-to questions go to the KB, not to a job run', () => {
		assert.strictEqual(parseAscsIntent('แก้ขนาดสายไฟยังไง'), undefined);
		assert.strictEqual(parseAscsIntent('ตรวจสายไฟตรงไหน'), undefined);
		assert.deepStrictEqual(ascsAgentArgs(parseAscsIntent('ตรวจสายไฟ')!), ['run']);
	});
});

suite('code chat tools (v0.0.17)', () => {
	test('edit = exactly one match · new file only when oldText is empty', () => {
		assert.deepStrictEqual(planEdit('a b c', 'b', 'X'), { text: 'a X c' });
		assert.ok('error' in planEdit('a b b', 'b', 'X'));
		assert.ok('error' in planEdit('a', 'z', 'X'));
		assert.ok('error' in planEdit('a', '', 'X'));
		assert.deepStrictEqual(planEdit(undefined, '', 'new'), { text: 'new' });
		assert.ok('error' in planEdit(undefined, 'x', 'new'));
	});
	test('never edits secret files', () => {
		assert.ok(isSecretPath('F:\\proj\\.env'));
		assert.ok(isSecretPath('F:\\proj\\.env.local'));
		assert.ok(isSecretPath('F:\\LocalAI\\notify\\notify.json'));
		assert.ok(isSecretPath('F:\\secrets\\token.txt'));
		assert.ok(!isSecretPath('F:\\proj\\src\\app.ts'));
	});
	test('open editor goes with code questions only', () => {
		assert.ok(wantsEditorContext('อธิบายโค้ดนี้'));
		assert.ok(wantsEditorContext('แก้บั๊กใน app.ts'));
		assert.ok(!wantsEditorContext('ภาษีที่ดินคิดยังไง'));
	});
});

suite('piBot commands in the ASC Studio window (v0.0.18)', () => {
	test('explicit "ใน ascs …" goes to piBot even without the agent window', () => {
		const c = parsePibotCommand('ใน ascs ส่งออกทั้งหมด', false);
		assert.deepStrictEqual(c, { kind: 'say', text: 'ส่งออกทั้งหมด', explicit: true });
		assert.deepStrictEqual(pibotAgentArgs(c!), ['say', '--text', 'ส่งออกทั้งหมด']);
		assert.strictEqual(parsePibotCommand('ใส่ ระยะร่น = 2 ในข้อมูลโครงการ ใน asc studio', false)?.text, 'ใส่ ระยะร่น = 2 ในข้อมูลโครงการ');
		assert.strictEqual(parsePibotCommand('ascs: เปิดหน้าต่างการเงิน', false)?.text, 'เปิดหน้าต่างการเงิน');
	});
	test('program verbs go to piBot only while the agent window is open', () => {
		assert.deepStrictEqual(parsePibotCommand('ส่งออก', true), { kind: 'say', text: 'ส่งออก', explicit: false });
		assert.strictEqual(parsePibotCommand('ส่งออก', false), undefined);
		assert.strictEqual(parsePibotCommand('ค่าไฟเดือนละ 3000 บาท', true)?.kind, 'say');
	});
	test('questions and code requests stay with the model', () => {
		assert.strictEqual(parsePibotCommand('ส่งออกยังไง', true), undefined);
		assert.strictEqual(parsePibotCommand('เพิ่มฟังก์ชันใน extension.ts', true), undefined);
		assert.strictEqual(parsePibotCommand('ตอนนี้ สร้างยัง', true), undefined);
	});
	test('card and dialog replies', () => {
		assert.deepStrictEqual(parsePibotCommand('ทำเลย', true), { kind: 'apply', text: '', explicit: true });
		assert.deepStrictEqual(parsePibotCommand('ไม่ใช้', true), { kind: 'dismiss', text: '', explicit: true });
		assert.strictEqual(parsePibotCommand('ทำเลย', false), undefined);
		const p = parsePibotCommand('กด ตกลง', true);
		assert.deepStrictEqual(p, { kind: 'press', text: 'ตกลง', explicit: true });
		assert.deepStrictEqual(pibotAgentArgs(p!), ['press', '--text', 'ตกลง']);
	});
});
