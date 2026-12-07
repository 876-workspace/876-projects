# Harness model sources

Evidence for harness model bindings and reasoning effort levels in `sdk/src/ai-catalog/seed/harness-models.ts` (Decision D01). Each section records the official documentation URLs opened directly, the date read, and verbatim quoted model lists and effort specifications.

---

## Claude Code (`claude-code`)

- **URLs read:**
  - `https://code.claude.com/docs/en/model-config` (Markdown at `https://code.claude.com/docs/en/model-config.md`)
  - `https://platform.claude.com/docs/en/about-claude/models/overview` (Markdown at `https://platform.claude.com/docs/en/models/overview.md`)
- **Date read:** 2026-12-07
- **Quoted model list & alias resolution:**
  - `code.claude.com/docs/en/model-config.md`:
    > "| Provider | `opus` | `sonnet` | `haiku` |"
    > "| Anthropic API | Opus 5.5 | Sonnet 5.5 | Haiku 5.5 |"
    > "| Claude Platform on AWS | Opus 5.5 | Sonnet 4.6 | Haiku 4.5 |"
    > "| Claude Models on Google Cloud (Anthropic managed) | Opus 5.5 | Sonnet 5.5 | Haiku 4.5 |"
    > "| Amazon Bedrock | Opus 5.5 | Sonnet 4.5 | Haiku 4.5 |"
    > "| Mantle alone | Opus 5.5 | Sonnet 5 | Haiku 4.5 |"
    > "| Google Cloud's Agent Platform, Microsoft Foundry | Opus 5.5 | Sonnet 5.5 | Haiku 4.5 |"
    > "Unless you set `ANTHROPIC_DEFAULT_FABLE_MODEL`, the `fable` alias resolves to Fable 5 in Claude apps gateway sessions and to Fable 5.2 everywhere else."
    > "**Fable 5.1 or Fable 5**: select it by model ID. On the Anthropic API, run `/model claude-fable-5-1` or `/model claude-fable-5`, or launch with `claude --model claude-fable-5-1`."
  - `platform.claude.com/docs/en/models/overview.md`:
    > "Claude API ID: `claude-fable-5-2`, `claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5`"
- **Quoted effort levels & defaults:**
  - `code.claude.com/docs/en/model-config.md`:
    > "The available effort levels depend on the model. Models not listed here do not support effort:"
    > "| Model | Levels |"
    > "| Fable models | `low`, `medium`, `high`, `xhigh`, `max` |"
    > "| Opus 5.5, Sonnet 5.5, Haiku 5.5, Opus 5, Sonnet 5, Opus 4.8, and Opus 4.7 | `low`, `medium`, `high`, `xhigh`, `max` |"
    > "| Opus 4.6 and Sonnet 4.6 | `low`, `medium`, `high`, `max` |"
    > "The model's default effort: Fable 5.2, Opus 5.5, Sonnet 5.5, and Haiku 5.5 default to `medium`, and Opus 4.7 defaults to `xhigh`. Other models in the effort levels table default to `high`."
    > "The `/effort` slider also has an **Ultracode** toggle. Ultracode is a Claude Code setting rather than a model effort level..."
- **Changes applied to seed:**
  - Fixed `claude-sonnet-5-5` default effort from `high` to `medium`.
  - Added explicit defaults on `claude-haiku-5-5` (`medium`), `claude-fable-5-2` (`medium`), and `claude-fable-5-1` (`high`).
  - Added bindings for the remaining active models explicitly documented in Claude Code's effort/alias tables: `claude-fable-5`, `claude-opus-5`, `claude-sonnet-5`, `claude-opus-4-8`, `claude-opus-4-7` (default `xhigh`), `claude-opus-4-6` (no `xhigh`), `claude-sonnet-4-6` (no `xhigh`), and `claude-haiku-4-5` (no effort support).

---

## Codex (`codex-cli`)

- **URLs read:**
  - `https://developers.openai.com/codex/models` → redirected to `https://learn.chatgpt.com/docs/models` (Markdown at `https://learn.chatgpt.com/docs/models.md`)
  - `https://learn.chatgpt.com/docs/agent-configuration/speed.md`
  - `https://learn.chatgpt.com/docs/config-file/config-reference.md`
- **Date read:** 2026-12-07
- **Quoted model list & retirements:**
  - `learn.chatgpt.com/docs/models.md`:
    > "GPT-6.2 Astra and GPT-6.2 Sol are now available in ChatGPT Work and Codex on supported plans and clients."
    > Featured model cards:
    > - `gpt-6.2-astra` ("Codex: App and CLI", "Default context in Codex: 272,000 tokens", up to 1M)
    > - `gpt-6.2-sol` ("Codex: App and CLI", "Default context in Codex: 500,000 tokens", up to 1M)
    > - `gpt-6-astra` ("Codex CLI: true")
    > - `gpt-6.1-sol` ("Codex CLI: true", "default context window of 500,000 tokens in Codex")
    > - `gpt-6.1-terra` ("Codex CLI: true", "GPT-6.1 Terra requires Codex CLI 0.159.0 or later. To use it, run `codex -m gpt-6.1-terra`.")
    > - `gpt-6-luna` ("Codex CLI: true")
    > - `gpt-6-sol` ("Replace `gpt-5.4` with `gpt-6-sol`", also listed in Fast mode below)
    > Retirements:
    > "On December 2, 2026, Codex removed GPT-5.6 Sol and GPT-5.6 Terra from the model picker for most users."
    > "Effective October 14, 2026, at noon PDT (19:00 UTC), GPT-5.5 retires from Codex for users signed in with ChatGPT."
    > "GPT-5.3-Codex-Spark retired on September 14, 2026, and is no longer available in the ChatGPT desktop app, Codex CLI, or IDE extension."
    > "The `gpt-5.4` and `gpt-5.4-mini` models retired from Codex with ChatGPT sign-in on August 31, 2026."
    > "The `gpt-5.2` and `gpt-5.3-codex` models are already deprecated in Codex when you sign in with ChatGPT."
- **Quoted effort levels & speed tiers:**
  - `learn.chatgpt.com/docs/models.md`:
    > "**Light** in the ChatGPT desktop app, ChatGPT Work on the web, and IDE extension, or **Low** in the CLI, suits quick, well-scoped tasks. **Medium** balances speed and depth for tasks that need more planning. **High** and **Extra High** suit difficult work with multiple steps, sources, or tradeoffs."
    > "**Max** gives the selected model more time to reason about a single task... **Ultra** uses subagents to handle separate parts of a complex task in parallel... GPT-6 Luna supports reasoning efforts up to **Max**, but not **Ultra**."
    > "For GPT-6 Astra, start with **Light** (`low` in configuration)."
  - `learn.chatgpt.com/docs/config-file/config-reference.md`:
    > `model_reasoning_effort`: "Reasoning effort advertised by the selected model, such as `low`, `medium`, `high`, `xhigh`, `max`, or `ultra`. Available levels depend on the model and client."
    > `service_tier`: "Preferred service tier for new turns. Use `fast` or another tier advertised by the active model; `fast` maps to the request value `priority`."
    > (`reasoning_mode` is not present in `config-reference.md`.)
  - `learn.chatgpt.com/docs/agent-configuration/speed.md`:
    > "Fast mode supports GPT-6.2 Astra and GPT-6.2 Sol. You can also use it with GPT-6.1 Sol, GPT-6.1 Terra, GPT-6 Astra, GPT-6 Sol, and GPT-6 Luna."
    > "On GPT-6.2 Astra and GPT-6.2 Sol, Ultrafast generates tokens at up to 4.5 times the speed of Standard on the same model... GPT-6 Astra and GPT-6.1 Sol also support Ultrafast on Pro $500 and eligible Enterprise and Edu plans."
- **Changes applied to seed:**
  - Added `gpt-6-sol` (`low..max` effort, `standard`/`priority` service tier).
  - Replaced non-existent `reasoning_mode` (`standard`/`pro`) on `gpt-6.2-astra` and `gpt-6-astra` with `service_tier` (`standard`, `priority`, `ultrafast`), matching `speed.md` and `config-reference.md`.
  - Updated `service_tier` on `gpt-6.2-sol` and `gpt-6.1-sol` to `['standard', 'priority', 'ultrafast']`; added `service_tier: ['standard', 'priority']` to `gpt-6-luna`.
  - Kept `ultra` out of canonical `reasoning.effort` options (per repo invariant and Codex docs defining Ultra as a multi-agent subagent mode).

---

## Antigravity (`antigravity`)

- **URLs read:**
  - `https://antigravity.google/docs/models/`
  - `https://antigravity.google/docs/cli/commands/effort/`
  - `https://antigravity.google/docs/sdk/models/`
- **Date read:** 2026-12-07
- **Quoted model list & thinking levels:**
  - `antigravity.google/docs/models/`:
    > "| Model | Free & Google AI Plus | Google AI Pro | Google AI Ultra | Enterprise |"
    > "| Gemini 4 Neon | ❌ | ✅† | ✅ | ✅ |"
    > "| Gemini 4 Carbon | ❌ | ✅† | ✅ | ✅ |"
    > "| Gemini 4 Hydrogen | ✅ | ✅ | ✅ | ✅ |"
    > "| Orchestrator | ❌ | ✅† | ✅ | ✅‡ |"
    > "| Gemini 4 Argon | ❌ | ❌ | ❌ | ✅ |"
    > "| Gemini 3.8 Flash | ❌ | ❌ | ❌ | ✅ |"
    > "| Gemini 3.7 Flash | ❌ | ❌ | ❌ | ✅ |"
    > "| Gemini 3.6 Flash | ❌ | ❌ | ❌ | ✅ |"
    > "| Gemini 3.1 Pro | ❌ | ❌ | ❌ | ✅ |"
    > "| Claude Sonnet 5.5 (thinking)** | ❌ | ✅** | ✅ | ✅ |"
    > "| Claude Opus 5.5 (thinking)** | ❌ | ✅** | ✅ | ✅ |"
    > Model selector thinking levels:
    > - "Gemini 4 Neon† Medium: Low Medium High Extra"
    > - "Gemini 4 Carbon† Medium: Low Medium High"
    > - "Gemini 4 Hydrogen Medium: Low Medium High Extra"
    > - "Gemini 4 Argon Medium: Low Medium High"
    > - "Gemini 3.8 Flash Medium: Low Medium High"
    > - "Gemini 3.7 Flash Medium: Low Medium High"
    > - "Gemini 3.6 Flash Medium: Low Medium High"
    > - "Gemini 3.1 Pro High: Low High"
    > - "Claude Opus 5.5 Medium: Low Medium High"
    > - "Claude Sonnet 5.5 (Thinking)"
    > "Most adjustable Gemini models offer Low, Medium (default), and High thinking levels. Gemini 4 Neon and Gemini 4 Hydrogen add a fourth level labeled Extra in the model selector, which sets the Extra High reasoning budget (`xhigh` in the Antigravity CLI, such as `--model gemini-4-neon-xhigh` or `--effort xhigh`) when a task needs maximum reasoning depth."
  - `antigravity.google/docs/cli/commands/effort/`:
    > "The CLI recognizes the following effort levels, ordered from lightest to heaviest: `low`, `medium`, `high`, `xhigh`, `max`... Most adjustable models offer `low`, `medium`, and `high`; only some models also expose `xhigh` or `max`."
- **Changes applied to seed:**
  - Fixed `gemini-4-argon` efforts: removed unsupported `xhigh` (now `['low', 'medium', 'high']`).
  - Added Enterprise models from the table: `gemini-3.8-flash` (`low`, `medium`, `high`), `gemini-3.7-flash` (`low`, `medium`, `high`), `gemini-3.6-flash` (`low`, `medium`, `high`), and `gemini-3.1-pro-preview` (`low`, `high`).
- **Not added:** `Orchestrator` (`gemini-pro-orchestrator`, a composite planner+executor mode not in the model seed) and `Nano Banana 2` (non-customizable internal image tool model).

---

## Gemini CLI (not in harness seed — not added)

- **URLs read:**
  - `https://geminicli.com/docs/cli/model/`
  - `https://raw.githubusercontent.com/google-gemini/gemini-cli/main/docs/cli/model.md`
- **Date read:** 2026-12-07
- **Quoted model list:**
  - `raw.githubusercontent.com/google-gemini/gemini-cli/main/docs/cli/model.md`:
    > "| Option | Description | Models |"
    > "| Auto (Gemini 3) | Let the system choose the best Gemini 3 model for your task. | `gemini-3-pro-preview`, `gemini-3-flash-preview` |"
    > "| Auto (Gemini 2.5) | Let the system choose the best Gemini 2.5 model for your task. | `gemini-2.5-pro`, `gemini-2.5-flash` |"
    > "| Manual | Select a specific model. | Any available model. |"
    > "Use **Pro** models for complex tasks and reasoning, **Flash** models for high speed results, or the (recommended) **Auto** setting to choose the best model for your tasks."
- **Seed status:** `gemini-cli` is intentionally absent from `SEED_HARNESSES` (treated as a legacy historical-only harness in `sdk/src/shared/ai-branding/identity.ts`). Per Brief instructions ("Do not add harnesses or models that are not in the model seed"), `gemini-cli` was not added to the seed and is listed under "Not added" in the report.

---

## Cursor (`cursor`, docs now at Grok Build `docs.grok.com`)

- **URLs read:**
  - `https://cursor.com/docs/models` → redirected to `https://docs.grok.com/build/agents-window/models-and-pricing` (Markdown at `https://docs.grok.com/build/agents-window/models-and-pricing.md`)
  - `https://docs.grok.com/build/agents-window/help/models-and-usage/available-models.md`
  - Individual model reference pages under `https://docs.grok.com/build/agents-window/models/<slug>.md`:
    `grok-4-7`, `grok-4-6`, `grok-4-5`, `cursor-composer-2-5`, `claude-fable-5-2`, `claude-haiku-5-5`, `claude-opus-5-5`, `claude-sonnet-5-5`, `gemini-3-1-pro`, `gemini-3-8-flash`, `gemini-4-argon`, `gemini-4-carbon`, `gemini-4-hydrogen`, `gemini-4-neon`, `gpt-6-astra`, `gpt-6-luna`, `gpt-6-sol`, `gpt-6-1-sol`, `gpt-6-1-terra`, `gpt-6-2-astra`, `gpt-6-2-sol`, `muse-wonder`
- **Date read:** 2026-12-07
- **Quoted model list:**
  - `docs.grok.com/build/agents-window/models-and-pricing.md`:
    > "### Included models"
    > "The pool covers Grok 4.7, Grok 4.6, Grok 4.5, and Composer 2.5."
    > "### Model pricing" (active third-party models):
    > - "Claude Fable 5.2 (Anthropic)" (`claude-fable-5-2`)
    > - "Claude Haiku 5.5 (Anthropic)" (`claude-haiku-5-5`)
    > - "Claude Opus 5.5 (Anthropic)" (`claude-opus-5-5`)
    > - "Claude Sonnet 5.5 (Anthropic)" (`claude-sonnet-5-5`)
    > - "Gemini 3.1 Pro (Google)" (`gemini-3.1-pro`)
    > - "Gemini 3.8 Flash (Google)" (`gemini-3.8-flash`)
    > - "Gemini 4 Argon (Google)" (`gemini-4-argon`)
    > - "Gemini 4 Carbon (Google)" (`gemini-4-carbon`)
    > - "Gemini 4 Hydrogen (Google)" (`gemini-4-hydrogen`)
    > - "Gemini 4 Neon (Google)" (`gemini-4-neon`)
    > - "GPT-6 Astra (OpenAI)" (`gpt-6-astra`)
    > - "GPT-6 Luna (OpenAI)" (`gpt-6-luna`)
    > - "GPT-6 Sol (OpenAI)" (`gpt-6-sol`)
    > - "GPT-6.1 Sol (OpenAI)" (`gpt-6.1-sol`)
    > - "GPT-6.1 Terra (OpenAI)" (`gpt-6.1-terra`)
    > - "GPT-6.2 Astra (OpenAI)" (`gpt-6.2-astra`)
    > - "GPT-6.2 Sol (OpenAI)" (`gpt-6.2-sol`)
    > - "Muse Wonder (Meta)" (`muse-wonder-1.0`)
    > ("### Older models" — "These third-party models no longer appear in the model list" — excluded from active bindings.)
- **Quoted effort levels per model page:**
  - `grok-4-7.md` & `grok-4-6.md`: "supports four effort levels: xhigh, high (default), medium, and low."
  - `grok-4-5.md`: "supports three effort levels: high (the default), medium, and low."
  - `claude-fable-5-2.md`: "The effort setting controls depth: low, medium, high, extra high, and max. Start with high."
  - `claude-opus-5-5.md`: "Grok Build recommends using the high thinking variant for the strongest results."
  - `claude-sonnet-5-5.md`: "Its score climbs from 35.8% at low effort to 55.5% at max... default high effort."
  - `claude-haiku-5-5.md`: "The first Haiku with effort levels. With thinking on, its CursorBench score climbs from 30.9% at low effort to 48.4% at max."
  - `gemini-3-8-flash.md`: "Three effort levels: high (the default), medium, and low."
  - `gemini-4-argon.md`: "supports four effort levels: high, medium (the default), low, and minimal."
  - `gemini-4-carbon.md`: "supports three effort levels: high, medium (the default), and low."
  - `gemini-4-hydrogen.md`: "supports four effort levels: xhigh, high (the default), medium, and low."
  - `gemini-4-neon.md`, `gemini-3-1-pro.md`: thinking capable; explicit per-tier effort list not stated on the page.
  - `gpt-6-astra.md`, `gpt-6-1-sol.md`, `gpt-6-2-astra.md`, `gpt-6-2-sol.md`: "supports five reasoning effort levels: `low`, `medium` (default), `high`, `xhigh`, and `max`."
  - `gpt-6-luna.md`, `gpt-6-sol.md`, `gpt-6-1-terra.md`: "supports six reasoning effort levels: `none`, `low`, `medium` (default), `high`, `xhigh`, and `max`."
  - `muse-wonder.md`: "Six effort levels: minimal, low, medium, high (the default), extra high, and max."
- **Changes applied to seed:**
  - Added 21 active bindings for `cursor` (`routeKey: 'native'`, `sourceKey: 'cursor'`).
- **Not added:** `composer-2.5` (not present in `models-dev.snapshot.json.gz`).

---

## GitHub Copilot (`github-copilot`)

- **URLs read:**
  - `https://docs.github.com/en/copilot/reference/ai-models/supported-models`
  - `https://docs.github.com/en/copilot/how-tos/copilot-cli/use-copilot-cli/choose-a-model`
  - `https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-command-reference`
- **Date read:** 2026-12-07
- **Quoted model list (`Supported AI models in Copilot`, all GA):**
  - `docs.github.com/en/copilot/reference/ai-models/supported-models`:
    > - OpenAI: `GPT-5.3-Codex`, `GPT-5.4 nano`, `GPT-5.6 Luna`, `GPT-5.6 Sol`, `GPT-6 Astra`, `GPT-6 Luna`, `GPT-6 Sol`, `GPT-6.1 Sol`, `GPT-6.1 Terra`, `GPT-6.2 Astra`, `GPT-6.2 Sol`
    > - Anthropic: `Claude Fable 5`, `Claude Fable 5.1`, `Claude Fable 5.2`, `Claude Haiku 4.5`, `Claude Haiku 5.5`, `Claude Opus 4.8` (annual plans only after Nov 16, 2026 retirement), `Claude Opus 5.5`, `Claude Sonnet 4.6` (annual plans only after Sep 1, 2026 retirement), `Claude Sonnet 5`, `Claude Sonnet 5.5`
    > - Google: `Gemini 3.8 Flash`, `Gemini 4 Argon`, `Gemini 4 Carbon`, `Gemini 4 Hydrogen`, `Gemini 4 Neon`
    > - Microsoft: `MAI-Code-1.1-Flash`, `MAI Code 2`, `MAI Code 2 Flash`
    > - Moonshot AI: `Kimi K3`
    > - xAI: `Grok 4.5`, `Grok 4.6`, `Grok 4.7`
- **Quoted configurable reasoning & CLI effort levels:**
  - `docs.github.com/en/copilot/reference/ai-models/supported-models` (`Models with extended capabilities` — `Configurable reasoning` supported):
    > `Claude Sonnet 4.6`, `Claude Opus 4.8`, `Claude Opus 5.5`, `Claude Sonnet 5`, `Claude Sonnet 5.5`, `Claude Haiku 5.5`, `Claude Fable 5`, `Claude Fable 5.1`, `Claude Fable 5.2`, `GPT-5.3-Codex`, `GPT-5.6 Luna`, `GPT-5.6 Sol`, `GPT-6 Astra`, `GPT-6 Luna`, `GPT-6 Sol`, `GPT-6.1 Sol`, `GPT-6.1 Terra`, `GPT-6.2 Astra`, `GPT-6.2 Sol`, `Kimi K3`, `MAI Code 2`, `MAI Code 2 Flash`
  - `docs.github.com/en/copilot/reference/copilot-cli-reference/cli-command-reference`:
    > "`--effort=LEVEL, --reasoning-effort=LEVEL` | Set the reasoning effort level (`low`, `medium`, `high`, `xhigh`, `max`). `max` is the highest-depth tier for Anthropic models."
- **Changes applied to seed:**
  - Added all 33 active GA models for `github-copilot` (`routeKey: 'native'`, `sourceKey: 'github-copilot'`), with `reasoning.effort` descriptors on the 22 models marked `Configurable reasoning` (`['low', 'medium', 'high', 'xhigh', 'max']` for Anthropic 5/4.8/Fable models, `['low', 'medium', 'high', 'max']` for `claude-sonnet-4-6`, and `['low', 'medium', 'high', 'xhigh']` for OpenAI, Microsoft MAI Code 2/2 Flash, and Kimi K3).

---

## OpenCode (`opencode`)

- **URLs read:**
  - `https://opencode.ai/docs/models/`
  - `https://opencode.ai/docs/console/models/`
  - `https://opencode.ai/inference/v1/models`
- **Date read:** 2026-12-07
- **Quoted free model list (`opencode-free` route):**
  - `opencode.ai/docs/console/models/` (`Pricing` & `Free models` sections) and `opencode.ai/inference/v1/models`:
    > - `Big Pickle` (`big-pickle`) — Free (stealth model)
    > - `Tinsel Alpha Free` (`tinsel-alpha-free`) — Free (stealth model)
    > - `Tidepool Alpha Free` (`tidepool-alpha-free`) — Free (stealth model)
    > - `Seaglass Alpha Free` (`seaglass-alpha-free`) — Free (stealth model)
    > - `Iceman Free` (`iceman-free`) — Free (stealth model)
    > - `DeepSeek V4.1 Flash Free` (`deepseek-v4.1-flash-free`) — Free
    > - `Flint 40B Free` (`flint-40b-free`) — Free ("Open-weight mixture-of-experts model with about 2.5B active parameters for local coding agents", matches `recursive/flint`)
    > - `Hy4 flash Free` (`hy4-flash-free`) — Free
    > - `MiMo-V2.6-Flash Free` (`mimo-v2.6-flash-free`) — Free
    > - `Nemotron 3.5 Lightning Free` (`nemotron-3.5-lightning-free`) — Free
    > - `Nemotron 3.5 Super VL Free` (`nemotron-3.5-super-vl-free`) — Free
    > - `SubQ Savant 1.4 Free` (`subq-savant-1.4-free`) — Free
    > - `Jev 1.13 Free` (`jev-1.13-free`) — Free (System One decision model)
    > Paid-only / removed from free tier:
    > - `GLM 5.3 Flash` (`glm-5.3-flash`) is now paid ($0.15 / $0.50 per 1M tokens); no free tier entry.
    > - `nemotron-3-ultra-free` is no longer listed in OpenCode Console models or `/inference/v1/models`.
- **Quoted variants & OpenRouter selector format:**
  - `opencode.ai/docs/models/`:
    > "OpenCode lists models from models.dev, provider integrations, and your configuration."
    > "Variants are named options for one model, often used for reasoning effort or token budgets. Add `#variant` when selecting one for a run, session, agent, or command: `opencode run --model openai/gpt-6.1-sol#high ...`"
    > "To replace a model's reasoning variants, describe its reasoning controls in `capabilities.reasoning`, using the models.dev v2 shape. OpenCode builds the variants for the model's package from them."
    > "Model selectors use `provider/model` with an optional `#variant`: `openai/gpt-6.1-sol`, `openai/gpt-6.1-sol#high`, `openrouter/anthropic/claude-sonnet-5.5#high`"
- **Changes applied to seed:**
  - Removed retired free bindings `opencode/glm-5.3-flash-free` and `opencode/nemotron-3-ultra-free`.
  - Added active free bindings present in the model seed: `opencode/hy4-flash-free` (`hy4-flash`), `opencode/flint-40b-free` (`flint`), and `opencode/subq-savant-1.4-free` (`subq-savant-1.4`).
  - Updated OpenCode OpenRouter route bindings to match `opencode.ai/docs/models/` selector format (`anthropic/claude-sonnet-5.5`, `anthropic/claude-opus-5.5`) and `models.dev` OpenRouter `reasoning_options` variants; added `claude-opus-5-5` and `gpt-6.2-astra`.
- **Not added:** `big-pickle`, `tinsel-alpha-free`, `tidepool-alpha-free`, `seaglass-alpha-free`, `iceman-free`, `jev-1.13-free` (not in `models-dev.snapshot.json.gz`).

---

## Cline (`cline`)

- **URLs read:**
  - `https://docs.cline.bot/getting-started/clinepass.md`
  - `https://docs.cline.bot/getting-started/free-models.md`
  - `https://docs.cline.bot/getting-started/cline-provider.md`
  - `https://docs.cline.bot/api/models.md`
- **Date read:** 2026-12-07
- **Quoted model list:**
  - `docs.cline.bot/getting-started/free-models.md`:
    > "Free model promotions are offered on a rotating, limited-time basis. The specific free models available may change over time." (No static free model list is published on the page.)
  - `docs.cline.bot/getting-started/clinepass.md`:
    > "ClinePass includes the following models, tested and benchmarked for coding agent use:"
    > "| Model | Model ID |"
    > "| DeepSeek V4.1 Flash 1017 | `cline-pass/deepseek-v4.1-flash-1017` |"
    > "| DeepSeek V4.1 Flash | `cline-pass/deepseek-v4.1-flash` |"
    > "| DeepSeek V4 Pro | `cline-pass/deepseek-v4-pro` |"
    > "| GLM 5.3 Flash | `cline-pass/glm-5.3-flash` |"
    > "| GLM 5.3 | `cline-pass/glm-5.3` |"
    > "| Kimi K3.1 Pro | `cline-pass/kimi-k3.1-pro` |"
    > "| Kimi K3 | `cline-pass/kimi-k3` |"
    > "| Muse Spark 1.3 Contributor | `cline-pass/muse-spark-1.3-contributor` |"
    > "| MiniMax M3.1 Flash | `cline-pass/minimax-m3.1-flash` |"
    > "| MiniMax M3 | `cline-pass/minimax-m3` |"
    > "| MiMo V2.6 Pro | `cline-pass/mimo-v2.6-pro` |"
    > "| MiMo V2.6 Flash | `cline-pass/mimo-v2.6-flash` |"
    > "| Qwen3.7 Max | `cline-pass/qwen3.7-max` |"
    > "| Qwen3.7 Plus | `cline-pass/qwen3.7-plus` |"
    > "| Qwen3.8 Max | `cline-pass/qwen3.8-max` |"
    > "**Model deprecations:** Due to capacity constraints and model upgrades, GLM-5.2, Kimi K2.6, Kimi K2.7 Code, and DeepSeek V4 Flash are no longer available on ClinePass."
  - `docs.cline.bot/api/models.md`:
    > "The Cline API gives you access to models from multiple providers through a single endpoint. Model IDs follow the `provider/model-name` format, the same convention used by OpenRouter."
- **Changes applied to seed:**
  - Added all 15 curated ClinePass bindings for `cline` (`routeKey: 'native'`, `sourceKey: 'cline'`).

---

## Junie (`junie` — already seeded in `harness-models.ts`)

- **URLs read:**
  - `https://junie.jetbrains.com/docs/junie-cli-model-selection.html` (page dated `07 December 2026`)
  - `https://junie.jetbrains.com/docs/junie-cli.html`
- **Date read:** 2026-12-07
- **Quoted alias table & effort levels:**
  - `junie.jetbrains.com/docs/junie-cli-model-selection.html`:
    > "`JUNIE_EFFORT` / `--effort`: Reasoning effort level for models that support it. Built-in levels: `none`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max`. Supported values depend on the selected model and can include custom efforts defined in a custom model profile."
    > "| Model ID | Provider | Current model |"
    > "| `sonnet` | Anthropic | Claude Sonnet 5.5 |"
    > "| `opus` | Anthropic | Claude Opus 5.5 |"
    > "| `fable` | Anthropic | Claude Fable 5.1 |"
    > "| `gpt` | OpenAI | GPT-6.1 Sol |"
    > "| `gpt-sol` | OpenAI | GPT-6.1 Sol |"
    > "| `gpt-codex` | OpenAI | GPT-5.3 codex |"
    > "| `gpt-astra` | OpenAI | GPT-6 Astra |"
    > "| `gpt-luna` | OpenAI | GPT-6 Luna |"
    > "| `gpt-terra` | OpenAI | GPT-5.6 Terra |"
    > "| `gemini-pro` | Google | Gemini 3.1 Pro Preview |"
    > "| `gemini-flash` | Google | Gemini 3.8 Flash |"
    > "| `grok` | xAI | Grok 4.7 |"
- **Changes applied to seed:**
  - Fixed `fable` alias target from `claude-fable-5-2` to `claude-fable-5-1`.
  - Fixed `gemini-pro` alias target from `gemini-4-neon` to `gemini-3.1-pro-preview`.
  - Fixed `gemini-flash` alias target from `gemini-4-hydrogen` to `gemini-3.8-flash`.
  - Added missing `gpt-sol` alias pointing to `gpt-6.1-sol`.

---

## Amp (`amp` — already seeded in `harness-models.ts`)

- **URLs read:**
  - `https://ampcode.com/docs/markdown/model-selector` (`lastModified: 2026-12-06`)
  - `https://ampcode.com/models`
- **Date read:** 2026-12-07
- **Quoted model selector & featured models:**
  - `ampcode.com/docs/markdown/model-selector`:
    > "Staff Pick is the model the Amp team would choose for most work. Today it is Claude Opus 5.5."
    > "From the CLI and the SDKs, `--model` (or the `model` option) picks the model for a new thread by its ID, written `provider/name`, instead of `--mode`. `--effort` (or `effort`) sets its effort; without it, the thread runs at the model's default effort."
    > "`amp -x \"Review this repository\" --model openai/gpt-6-astra --effort xhigh`"
    > "The selector offers only the effort levels the model supports and marks the recommended one."
  - `ampcode.com/models`:
    > "129 models"
    > Featured Staff Pick & Top Models:
    > - "Staff Pick: `Opus 5.5` (`anthropic/claude-opus-5-5`) `medium`"
    > - "Top Model: `GPT-6 Astra` (`openai/gpt-6-astra`) `medium`"
    > - "Top Model: `GPT-6.1 Sol` (`openai/gpt-6.1-sol`) `medium`"
    > - "Top Model: `GLM-5.3-Flash` (`zhipuai/glm-5.3-flash`) `high`"
    > (Also lists `anthropic/claude-sonnet-5-5`, `anthropic/claude-fable-5-2`, `openai/gpt-6.2-astra`, `openai/gpt-6.2-sol`, `google/gemini-4-neon`, `google/gemini-4-carbon`, `google/gemini-4-hydrogen`, `xai/grok-4.7`, etc.)
- **Changes applied to seed:**
  - Replaced retired Mode Dial binding (`claude-sonnet-5-5` with `harness.mode: ['low', 'medium', 'high', 'ultra']`) with current Model Selector bindings (`provider/name` IDs and `reasoning.effort` with suggested defaults) for Amp's Staff Pick and Top Models (`anthropic/claude-opus-5-5`, `openai/gpt-6-astra`, `openai/gpt-6.1-sol`, `zhipuai/glm-5.3-flash`) plus `anthropic/claude-sonnet-5-5`.

---

## Other harnesses in the seed (not checked in this phase)

Other harnesses present in `sdk/src/ai-catalog/seed/harnesses/` (`codex-app`, `grok-build`, `muse-code`, `qwen-code`, `zcode`, `kimi-code`, `mimo-code`, `mimo-desktop`, `kiro`, `amazon-q-developer`, `vscode`, `chatgpt-web`, `roo-code`, `kilo-code`, `goose`, `hermes-agent`, `zed-agent`, `factory-droid`, `devin`, `aider`, `continue`, `openhands`, `swe-agent`, `warp-agent`, `replit-agent`, `cody`, `command-code`, `t3-code`, `pi`, `openclaw`, `deepseek-harness`) had no seeded model bindings and were outside Step 1's list; they were left unchanged.
