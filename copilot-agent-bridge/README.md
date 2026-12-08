# Copilot Agent Bridge

VS Code extension tools that let Copilot Agent mode consult chat models contributed by installed provider extensions.

## Tools

- `agentBridgeProviders` lists installed extensions that contribute language model chat providers.
- `agentBridgeModels` lists models for one provider vendor.
- `delegateToProviderAgents` sends up to four explicit tasks to selected models concurrently.

Use the first two tools to discover exact vendor and model IDs, then ask Copilot to delegate independent review or analysis tasks. The coordinator receives each result and decides what to do next.

## Data Handling

The extension reads provider IDs from installed extension manifests and model metadata from the VS Code Language Model API. It does not read workspace files, provider settings, API keys, or credentials. Delegation sends only the `task` text passed by Copilot to the selected provider model. A confirmation preview is shown before requests are sent; providers may run locally or online. Results are returned to Copilot and are not saved by this extension.

Do not delegate secrets, customer data, or unrelated project content.

## Requirements

- VS Code 1.139 or later.
- At least one enabled extension contributing `languageModelChatProviders`.

Providers that do not contribute that API, including Claude Code and Continue in the current setup, require a separate supported adapter.

## Development

```powershell
npm install
npm run compile
npm test
```

## Continuous fallback

Each delegation can include an ordered `fallbacks` array. When the primary model fails or exhausts credits/quota, the bridge automatically tries explicit fallbacks first, then free models added through the **AI Free VSCode for Copilot Chat** extension (vendor `free-ai-vscode`, e.g. `custom:openrouter/qwen/qwen3.8-27b:free`, `custom:openrouter/nvidia/nemotron-3-ultra-550b-a55b:free`), then local `ollama-bridge/qwen2.5-coder:7b`, and finally other available installed providers/models. Set `allowAutoFallback` to `false` to disable automatic fallback discovery; explicit fallbacks are still tried.

The free fallback models require the **AI Free VSCode for Copilot Chat** extension (`appsganin.free-ai-vscode`), configured with `freeAI.custom.providers` (OpenRouter, Google Gemini, Groq — see VS Code user `settings.json`) and each provider's API key set once via its **"AI Free VSCode — Open Settings"** command (keys are stored in VS Code SecretStorage, never in settings.json). Keys come from `F:\LocalAI\model.md`.

```json
{
  "agents": [{
    "vendor": "deepseek",
    "modelId": "deepseek-chat",
    "role": "reviewer",
    "task": "Review the change.",
    "fallbacks": [{ "vendor": "ollama", "modelId": "qwen2.5-coder:7b" }],
    "allowAutoFallback": true
  }]
}
```
