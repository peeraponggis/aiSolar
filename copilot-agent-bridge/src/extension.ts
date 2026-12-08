import * as vscode from 'vscode';
import { buildAgentPrompt, DEFAULT_FALLBACKS, fallbackCandidates, parseAgentRequests, type AgentRequest, type FallbackModel } from './agentBridge';

const MAX_RESPONSE_CHARS = 8000;
const PROVIDER_TOOL = 'agent_bridge_list_providers';
const MODELS_TOOL = 'agent_bridge_list_models';
const DELEGATE_TOOL = 'agent_bridge_delegate';
const CHAT_PARTICIPANT = 'copilotAgentBridge.bridge';

type EmptyInput = Record<string, never>;
interface ListModelsInput {
	vendor: string;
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
	token: vscode.CancellationToken
): Promise<CandidateAttemptSuccess | CandidateAttemptFailure> {
	const attempts: string[] = [];
	for (const candidate of candidates) {
		if (token.isCancellationRequested) {
			break;
		}
		if (!providers.has(candidate.vendor) && candidate.vendor !== 'copilot') {
			attempts.push(`${candidate.vendor}/${candidate.modelId}: provider unavailable`);
			continue;
		}
		try {
			const models = await vscode.lm.selectChatModels({ vendor: candidate.vendor, id: candidate.modelId });
			const model = models.find((candidateModel) =>
				candidateModel.vendor === candidate.vendor && candidateModel.id === candidate.modelId);
			if (!model) {
				attempts.push(`${candidate.vendor}/${candidate.modelId}: model unavailable`);
				continue;
			}

			const response = await model.sendRequest(messages, { justification }, token);
			let text = '';
			for await (const fragment of response.text) {
				if (token.isCancellationRequested) {
					break;
				}
				text += fragment;
				if (text.length >= MAX_RESPONSE_CHARS) {
					text = `${text.slice(0, MAX_RESPONSE_CHARS)}\n[Response truncated]`;
					break;
				}
			}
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
		}
	}
	return { attempts };
}

/** Builds the ordered candidate list for an automatic-fallback chat turn: the model currently
 * selected in the UI, then the free-model defaults, then every other discovered installed model. */
async function chatFallbackCandidates(
	primary: FallbackModel | undefined,
	providers: Map<string, Set<string>>
): Promise<FallbackModel[]> {
	const candidateMap = new Map<string, FallbackModel>();
	if (primary) {
		candidateMap.set(`${primary.vendor}/${primary.modelId}`, primary);
	}
	for (const fallback of DEFAULT_FALLBACKS) {
		candidateMap.set(`${fallback.vendor}/${fallback.modelId}`, fallback);
	}
	for (const vendor of providers.keys()) {
		const models = await vscode.lm.selectChatModels({ vendor });
		for (const model of models
			.filter((candidate) => candidate.vendor === vendor)
			.sort((modelA, modelB) => modelA.name.localeCompare(modelB.name))) {
			candidateMap.set(`${model.vendor}/${model.id}`, { vendor: model.vendor, modelId: model.id });
		}
	}
	return [...candidateMap.values()];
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

function createBridgeChatHandler(): vscode.ChatRequestHandler {
	return async (request, context, stream, token) => {
		const providers = installedProviders();
		const primary: FallbackModel | undefined = request.model
			? { vendor: request.model.vendor, modelId: request.model.id }
			: undefined;
		const candidates = await chatFallbackCandidates(primary, providers);
		const messages = [...chatHistoryMessages(context), vscode.LanguageModelChatMessage.User(request.prompt)];

		const result = await tryCandidatesInOrder(
			candidates,
			primary,
			providers,
			messages,
			'Answer this chat message, automatically trying a free fallback model if the primary one is unavailable or out of quota.',
			token
		);

		if ('text' in result) {
			stream.markdown(result.text);
			if (result.usedFallback) {
				stream.markdown(`\n\n---\n*(ตอบโดย \`${result.candidate.vendor}/${result.model.name}\` — โมเดลหลักใช้ไม่ได้ จึงสลับให้อัตโนมัติ)*`);
			}
			return {};
		}

		stream.markdown(`ลองทุกโมเดลที่มีแล้วไม่สำเร็จเลย:\n${result.attempts.map((attempt) => `- ${attempt}`).join('\n')}`);
		return { errorDetails: { message: 'All candidate models failed.' } };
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
			const fallbacks = fallbackCandidates(agent);
			const explicitCandidates = [
				{ vendor: agent.vendor, modelId: agent.modelId },
				...fallbacks,
			];
			const candidateMap = new Map<string, { vendor: string; modelId: string }>();
			for (const candidate of explicitCandidates) {
				candidateMap.set(`${candidate.vendor}/${candidate.modelId}`, candidate);
			}

			if (agent.allowAutoFallback !== false) {
				const vendorIds = new Set([
					'ollama-bridge',
					agent.vendor,
					...fallbacks.map((fallback) => fallback.vendor),
					...providers.keys(),
				]);
				for (const vendor of vendorIds) {
					if (!providers.has(vendor)) {
						continue;
					}
					const models = await vscode.lm.selectChatModels({ vendor });
					for (const model of models
						.filter((candidate) => candidate.vendor === vendor)
						.sort((modelA, modelB) => modelA.name.localeCompare(modelB.name))) {
						candidateMap.set(`${model.vendor}/${model.id}`, { vendor: model.vendor, modelId: model.id });
					}
				}
			}

			const candidates = [...candidateMap.values()];
			const primary = { vendor: agent.vendor, modelId: agent.modelId };
			const result = await tryCandidatesInOrder(
				candidates,
				primary,
				providers,
				[vscode.LanguageModelChatMessage.User(buildAgentPrompt(agent))],
				`Delegate a ${agent.role} task, with fallback enabled.`,
				token
			);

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

export function activate(context: vscode.ExtensionContext): void {
	context.subscriptions.push(
		vscode.lm.registerTool(PROVIDER_TOOL, new ListProvidersTool()),
		vscode.lm.registerTool(MODELS_TOOL, new ListModelsTool()),
		vscode.lm.registerTool(DELEGATE_TOOL, new DelegateTool()),
		vscode.chat.createChatParticipant(CHAT_PARTICIPANT, createBridgeChatHandler())
	);
}

export function deactivate(): void {}
