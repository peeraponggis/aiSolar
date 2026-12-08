# Copilot Agent Bridge

VS Code extension tools that let Copilot Agent mode consult chat models contributed by installed provider extensions.

## Tools

- `agentBridgeProviders` lists installed extensions that contribute language model chat providers.
- `agentBridgeModels` lists models for one provider vendor.
- `delegateToProviderAgents` sends up to four explicit tasks to selected models concurrently.
- `agentBridgeRunCommand` runs a single shell command on this machine and returns stdout/stderr/exit code. Always shown to the user for confirmation before running. Only available to the `@bridge` chat participant below (not to delegated sub-agents).

Use the first two tools to discover exact vendor and model IDs, then ask Copilot to delegate independent review or analysis tasks. The coordinator receives each result and decides what to do next.

## `@bridge` chat participant

Type `@bridge <your message>` directly in Copilot Chat instead of a plain message. It sends your message (plus the visible chat history) to whichever model is currently selected in the UI; if that model errors (out of quota, disabled, unavailable), it automatically retries the free-model defaults and then every other installed model, in order, until one answers — so the conversation keeps going without you having to reselect a model by hand. A reply that came from a fallback model says so at the bottom.

"Open X" requests (`@bridge เปิด ASC Studio`, `@bridge open lm studio`) are handled without any model: the bridge matches the name against shortcuts on the Desktop (user, OneDrive, Public) and Start Menu — full name, spacing-insensitive, or abbreviation like "ascs" for ASC Studio — and launches the best match the same way a double-click would. It works even when every model is out of credit. Each `@bridge` request is logged to `%APPDATA%\Code\User\globalStorage\local.copilot-agent-bridge\bridge-log.jsonl`.

`@bridge` can also call this extension's own tools while answering, including `agentBridgeRunCommand` — so it can actually open an app, run a script, or query the system instead of only describing the steps, the same way Copilot's own agent mode does. Every command still goes through VS Code's normal tool-confirmation dialog, showing the exact command before it runs.

This does not change the normal (non-`@bridge`) chat — VS Code's own model selection has no extension hook for automatic mid-conversation failover, so a plain message still stops at the "monthly credit limit" card and needs a manual model switch.

### ASC Studio jobs (0.0.14)

Requests about ASC Studio projects ("เปิดงาน <name>", ตรวจ/แก้/เติม, แบบก่อสร้าง, "มีงานอะไรบ้าง") skip the model and run
`<drive>:\LocalAIiSolar\design-auto\scriptsscs-agentscs_agent.py` with design-auto's `.venv` Python. The script drives
a visible Edge window of ASC Studio through Playwright (same commands as the app's buttons), re-checks after every data change,
undoes changes that make the check worse, saves with the app's "export all" (new folder, the original is untouched) and opens the
construction-drawing set. Settings: `copilotAgentBridge.ascsAgentScript`, `copilotAgentBridge.ascsPython`.

## Data Handling

The extension reads provider IDs from installed extension manifests and model metadata from the VS Code Language Model API. It does not read workspace files, provider settings, API keys, or credentials — the one file it reads is the ASC Studio knowledge base (`<drive>:\LocalAI\aiSolar\design-auto\public\kb\kb.json`, or the `copilotAgentBridge.kbPath` setting), searched locally before every `@bridge` answer so program questions are answered from the knowledge base instead of guessed (📚 / 🌐 label under each answer). Delegation sends only the `task` text passed by Copilot to the selected provider model. A confirmation preview is shown before requests are sent; providers may run locally or online. Results are returned to Copilot and are not saved by this extension.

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

Each delegation can include an ordered `fallbacks` array. When the primary model fails or exhausts credits/quota, the bridge automatically tries explicit fallbacks first, then the free-model defaults (`openrouter/...`, `gemini/gemini-3.5-flash-lite`), then local `ollama-bridge/qwen2.5-coder:7b`, and finally other available installed providers/models. Set `allowAutoFallback` to `false` to disable automatic fallback discovery; explicit fallbacks are still tried.

**The free fallback models use VS Code's own bundled Copilot Chat BYOK providers — not a separate marketplace extension.** VS Code's Copilot Chat extension (bundled with the editor) already declares first-class `openrouter` and `gemini` vendors; set them up once from the chat view: open the model picker (bottom of the chat input) → **Manage Models…** → choose **OpenRouter**, paste the OpenRouter key (`F:\LocalAI\model.md`), then do the same for **Google** (Gemini key). No extension install or `settings.json` editing needed — the key is stored in VS Code's own secret storage.

(Earlier revisions of this project tried routing free models through third-party bridge extensions — `ollama-copilot-bridge`'s "endpoint" slot can't carry an API key, and `appsganin.free-ai-vscode`'s webview had no visible field for a custom provider's key in testing. The native `openrouter`/`gemini` BYOK providers above sidestep both issues and are the supported path.)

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
