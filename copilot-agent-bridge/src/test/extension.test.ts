import * as assert from 'assert';
import * as vscode from 'vscode';
import { buildAgentPrompt, DEFAULT_FALLBACKS, fallbackCandidates, parseAgentRequests } from '../agentBridge';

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
