# Public AI model catalog data sources

## Question

What schemas, identifiers, pricing structures, reasoning controls, change-detection mechanisms, rate limits, licenses, and subscription-provider records do the live public endpoints and repositories for `models.dev`, OpenRouter, Vercel AI Gateway, and Hugging Face provide as of `2026-12-06`?

## Findings

All endpoints and source files below were fetched live on `2026-12-06`. None of the public catalog read endpoints required an API key.

### Cross-source summary

| Aspect                    | `models.dev` (v1 & experimental v2)                                                                                                                       | OpenRouter                                                                                                                                 | Vercel AI Gateway                                                                                                              | Hugging Face Hub API                                                                                         |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| Primary catalog endpoints | `/api.json`, `/models.json`, `/catalog.json`; v2 `/experimental/v2.0/index.json`, `/experimental/v2.0/providers/{id}.json`, `/experimental/v2.0/api.json` | `/api/v1/models`, `/api/v1/models/{author}/{slug}/endpoints`                                                                               | `/v1/models`, `/v1/models/{creator}/{model}/endpoints`                                                                         | `/api/models/{repo}` (pricing separate at `router.huggingface.co/v1/models`)                                 |
| Key required              | No                                                                                                                                                        | No (optional key filters account-hidden models and adds presets)                                                                           | No (`?include_availability` requires key)                                                                                      | No (`HF_TOKEN` raises rate limit)                                                                            |
| Change detection          | Strong `ETag` (`304` on `If-None-Match`), v2 per-provider 16-hex SHA-256 `hash` + `bytes`; no `Last-Modified`                                             | None on `/api/v1/models` or `/endpoints` (no `ETag` or `Last-Modified`; `age` + `cache-control` only)                                      | None on `/v1/models` or `/endpoints` (no `ETag` or `Last-Modified`; `age` + `x-vercel-cache` only)                             | Weak `ETag` (`304` on `If-None-Match`), body `sha` and `lastModified`; no `Last-Modified` HTTP header        |
| Canonical model pointer   | Lab `<lab>/<model>` IDs in `models.json`; provider offerings carry `canonical_model_id` (v1) / `canonical_id` (v2) when using `base_model`                | `id`, `canonical_slug`, `hugging_face_id`, `alias_target.slug`                                                                             | `id` (`<owner>/<model>`), `owned_by`; no `canonical_id` or `hugging_face_id`                                                   | `id` (`<org>/<repo>`), `author`, `cardData.base_model`, `tags` (`base_model:*`), `?expand[]=baseModels`      |
| Pricing unit & structure  | USD per 1M tokens (or per unit in v2); v1 `cost` + `tiers`; v2 per-modality `cost` + `overrides` + `multipliers` + `web_search`                           | USD per token/unit as decimal strings; `pricing.overrides` (context & UTC windows); `:batch` variant models                                | USD per token/unit as decimal strings; `*_tiers`, `service_tiers`, `fast`, `regional`, `peak_pricing`, `-batch` variant models | None on `/api/models/{repo}` (`router.huggingface.co/v1/models` exposes USD per 1M tokens per provider)      |
| Reasoning shape           | v1 `reasoning` + `reasoning_options` (`toggle`, `effort`, `budget_tokens`); v2 `capabilities.reasoning` adds `default`                                    | `reasoning` object (`mandatory`, `default_enabled`, `supports_max_tokens`, `supported_efforts`, `default_effort`) + `supported_parameters` | `reasoning_options` array (`toggle`, `effort`, `budget_tokens`; no `default`), `interleaved`, `tags`, `supported_parameters`   | None structured (chat template/tags only)                                                                    |
| Data & logo license       | Data & SDK `MIT`; SVG logos in repo with no separate trademark license                                                                                    | Proprietary Terms of Service; no catalog open-data license or logo endpoint found                                                          | Proprietary Terms of Service; no catalog open-data license or logo endpoint found                                              | Per-repo `cardData.license` / `tags`; Hub API & site governed by HF Terms of Service; no logo endpoint found |

---

### `models.dev` (`anomalyco/models.dev` and `@opencode-ai/models`)

The canonical repository is `anomalyco/models.dev` (`default_branch: dev`; `https://github.com/sst/models.dev` redirects to `https://github.com/anomalyco/models.dev`). Source records are TOML files under `models/<lab>/<model>.toml`, `providers/<provider>/provider.toml`, `providers/<provider>/models/.../*.toml`, and `labs/<lab>/` (`lab.toml`, `logo.svg`).

#### Endpoints and npm package behavior

- `https://models.dev/api.json`: v1 provider-scoped catalog. Returns `327` providers and `9,883` models by default (omitting `type = "decision"` per `packages/core/src/filter.ts`). With `?type=all` (`https://models.dev/api.json?type=all`), returns `329` providers and `9,979` models. Also supports comma-separated `?type=<t1>,<t2>`.
- `https://models.dev/models.json`: v1 provider-agnostic canonical lab metadata keyed by `<lab>/<model>`. Returns `684` models by default and `696` with `?type=all` (the `12` omitted models are `decision` models).
- `https://models.dev/catalog.json`: single payload `{ "providers": ..., "models": ... }` combining `api.json` and `models.json` with the same `?type=` filtering.
- `https://models.dev/experimental/v2.0/index.json`: lightweight v2 shard manifest (`{ "version": 1, "providers": { ... } }`). Returns `331` providers by default, or `334` providers with `?include=openai-codex,openai-chatgpt,google-ai-plan`.
- `https://models.dev/experimental/v2.0/providers/{id}.json`: individual v2 `ProviderV2` shard for provider `{id}` (includes all model types; ignores query strings; unknown `{id}` returns HTTP `404` `{"error":"Provider not found"}`).
- `https://models.dev/experimental/v2.0/api.json`: full v2 catalog. Includes all model types by default (`331` providers / `10,743` models; `334` providers / `10,765` models with `?include=openai-codex,openai-chatgpt,google-ai-plan`).
- No v2 `models.json` or `catalog.json` exists: requests to `/experimental/v2.0/models.json` and `/experimental/v2.0/catalog.json` return HTTP `302` redirecting to `/`.
- `https://models.dev/logos/{provider}.svg` and `https://models.dev/logos/labs/{lab}.svg`: static SVGs (validated by `packages/core/src/logo.ts`), falling back to `https://models.dev/logos/default.svg` on 404.
- `@opencode-ai/models` (`0.0.156` on npm, built from `packages/sdk/`): exports `.` (`Models.make()`, v1 HTTP client), `./effect` (Effect `HttpClient` wrapper), and `./snapshot` (`{ providers, models, generatedAt }`). Published daily by `.github/workflows/publish-sdk.yml` (`23 5 * * *`). Its bundled snapshot (`generatedAt: "2026-12-05T05:25:04.161Z"`) contains `329` providers and `696` models — it reflects the v1 `generateCatalog()` output, so it **does not** target `/experimental/v2.0/*` and **excludes** `v2_only = true` models and all three subscription providers (`openai-codex`, `openai-chatgpt`, `google-ai-plan`). The HTTP client performs plain `GET` requests with no built-in `ETag`/`If-None-Match` caching.

#### 1. Top-level fields per provider and per model

**v1 `api.json` provider object (`Provider` in `packages/core/src/schema.ts`):**

| Field    | Type                    | Required                                                                                      | Example value (observed)                                   |
| -------- | ----------------------- | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `id`     | `string`                | Yes                                                                                           | `"anthropic"`                                              |
| `name`   | `string`                | Yes                                                                                           | `"Anthropic"`                                              |
| `npm`    | `string`                | Yes                                                                                           | `"@ai-sdk/anthropic"`                                      |
| `env`    | `string[]`              | Yes                                                                                           | `["ANTHROPIC_API_KEY"]`                                    |
| `doc`    | `string`                | Yes                                                                                           | `"https://docs.anthropic.com/en/docs/about-claude/models"` |
| `api`    | `string`                | Conditional (OpenAI-compatible, OpenRouter, Merge Gateway; optional on Anthropic/OpenAI/Kiro) | `"https://openrouter.ai/api/v1"` (`openrouter`)            |
| `models` | `Record<string, Model>` | Yes                                                                                           | `{ "claude-opus-4-6": { ... } }`                           |

**v1 `api.json` model object (`Model` / `ModelShape` in `packages/core/src/schema.ts`):**

| Field                | Type                                                                                                           | Required                                      | Example value (observed)                                                                                                         |
| -------------------- | -------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `id`                 | `string`                                                                                                       | Yes                                           | `"claude-opus-4-6"`                                                                                                              |
| `canonical_model_id` | `string`                                                                                                       | Optional (present when `base_model` is used)  | `"nvidia/nemotron-3.5-super-vl-120b-a12b"` (`openrouter`)                                                                        |
| `type`               | `enum` (`chat`, `image`, `video`, `embedding`, `reranking`, `decision`, `transcription`, `speech`, `realtime`) | Optional                                      | `"speech"` (`nvidia/nvidia/magpie-tts-zeroshot`)                                                                                 |
| `name`               | `string`                                                                                                       | Yes                                           | `"Claude Opus 4.6"`                                                                                                              |
| `description`        | `string`                                                                                                       | Yes                                           | `"High-end Claude for difficult coding, planning, and slower expert reasoning"`                                                  |
| `family`             | `ModelFamily`                                                                                                  | Optional                                      | `"claude-opus"`                                                                                                                  |
| `attachment`         | `boolean`                                                                                                      | Yes                                           | `true`                                                                                                                           |
| `reasoning`          | `boolean`                                                                                                      | Yes                                           | `true`                                                                                                                           |
| `reasoning_options`  | `ReasoningOption[]`                                                                                            | Conditional (required when `reasoning: true`) | `[{"type":"toggle"},{"type":"effort","values":["low","medium","high","max"]},{"type":"budget_tokens","min":1024}]`               |
| `tool_call`          | `boolean`                                                                                                      | Yes                                           | `true`                                                                                                                           |
| `interleaved`        | `true \| { field: "reasoning_content" \| "reasoning_details" }`                                                | Optional                                      | `{"field":"reasoning_content"}` (`hpc-ai` `zai-org/glm-5.2`)                                                                     |
| `structured_output`  | `boolean`                                                                                                      | Optional                                      | `true`                                                                                                                           |
| `temperature`        | `boolean`                                                                                                      | Optional                                      | `true`                                                                                                                           |
| `knowledge`          | `DateString` (`YYYY-MM` or `YYYY-MM-DD`)                                                                       | Optional                                      | `"2025-05-31"`                                                                                                                   |
| `release_date`       | `DateString`                                                                                                   | Yes                                           | `"2026-02-04"`                                                                                                                   |
| `last_updated`       | `DateString`                                                                                                   | Yes                                           | `"2026-03-13"`                                                                                                                   |
| `modalities`         | `{ input: Modality[], output: Modality[] }`                                                                    | Yes                                           | `{"input":["text","image","pdf"],"output":["text"]}`                                                                             |
| `open_weights`       | `boolean`                                                                                                      | Yes                                           | `false`                                                                                                                          |
| `limit`              | `{ context: number, input?: number, output: number }`                                                          | Yes                                           | `{"context":1000000,"output":128000}`                                                                                            |
| `status`             | `"alpha" \| "beta" \| "deprecated"`                                                                            | Optional                                      | `"deprecated"` (`digitalocean` `arcee-trinity-large-thinking`)                                                                   |
| `cost`               | `OutputCost`                                                                                                   | Optional                                      | `{"input":5,"output":25,"cache_read":0.5,"cache_write":6.25}`                                                                    |
| `experimental`       | `{ modes?: Record<string, { cost?, provider?: { body?, headers? } }> }`                                        | Optional                                      | `{"modes":{"priority":{"cost":{"input":2.7,"output":8.1,"cache_read":0.3375},"provider":{"body":{"service_tier":"priority"}}}}}` |
| `provider`           | `{ npm?, api?, shape?, body?, headers? }`                                                                      | Optional                                      | `{"api":"https://ai.api.nvidia.com/v1/genai/black-forest-labs/flux.1-kontext-dev"}`                                              |

**v1 `models.json` model object (`ModelMetadata` in `packages/core/src/schema.ts`):**

| Field               | Type                                                         | Required | Example value (observed)                                                                                                                                |
| ------------------- | ------------------------------------------------------------ | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                | `string` (`<lab>/<model>`)                                   | Yes      | `"anthropic/claude-opus-4-6"`                                                                                                                           |
| `type`              | `ModelType`                                                  | Optional | `"image"` (omitted for standard chat models)                                                                                                            |
| `name`              | `string`                                                     | Yes      | `"Claude Opus 4.6"`                                                                                                                                     |
| `description`       | `string`                                                     | Yes      | `"High-end Claude for difficult coding, planning, and slower expert reasoning"`                                                                         |
| `family`            | `ModelFamily`                                                | Optional | `"claude-opus"`                                                                                                                                         |
| `attachment`        | `boolean`                                                    | Optional | `true`                                                                                                                                                  |
| `reasoning`         | `boolean`                                                    | Optional | `true`                                                                                                                                                  |
| `tool_call`         | `boolean`                                                    | Optional | `true`                                                                                                                                                  |
| `structured_output` | `boolean`                                                    | Optional | `true` (schema-defined; optional)                                                                                                                       |
| `temperature`       | `boolean`                                                    | Optional | `true`                                                                                                                                                  |
| `knowledge`         | `DateString`                                                 | Optional | `"2025-05-31"`                                                                                                                                          |
| `release_date`      | `DateString`                                                 | Optional | `"2026-02-05"`                                                                                                                                          |
| `last_updated`      | `DateString`                                                 | Optional | `"2026-03-13"`                                                                                                                                          |
| `modalities`        | `{ input: Modality[], output: Modality[] }`                  | Optional | `{"input":["text","image","pdf"],"output":["text"]}`                                                                                                    |
| `open_weights`      | `boolean`                                                    | Optional | `false`                                                                                                                                                 |
| `limit`             | `{ context: number, input?: number, output?: number }`       | Optional | `{"context":1000000,"output":128000}`                                                                                                                   |
| `license`           | `string`                                                     | Optional | `"Apache-2.0"` (`reflection/beam-1.0-501b-a23b`)                                                                                                        |
| `links`             | `ModelLink[]` (`{ label?, url, type? }`)                     | Optional | `[{"label":"Model card","url":"https://huggingface.co/reflection/Beam-1.0-501B-A23B","type":"model_card"}]`                                             |
| `weights`           | `ModelWeights[]` (`{ label?, url, format?, quantization? }`) | Optional | `[{"label":"Hugging Face (FP8)","url":"https://huggingface.co/reflection/Beam-1.0-501B-A23B-FP8","quantization":"fp8"}]`                                |
| `benchmarks`        | `BenchmarkResult[]`                                          | Optional | `[{"name":"SWE-Bench Pro","score":51.9,"metric":"resolve rate","dataset":"public","source":"https://labs.scale.com/leaderboard/swe_bench_pro_public"}]` |

**v2 `experimental/v2.0/index.json` top-level & provider index entry (`CatalogIndexV2`, `ProviderIndexEntryV2` in `packages/core/src/schema-v2.ts`):**

- Top-level: `version` (`1`) and `providers` (`Record<string, ProviderIndexEntryV2>`).
- Per-provider index entry:

| Field         | Type                        | Required | Example value (observed on `anthropic`)                    |
| ------------- | --------------------------- | -------- | ---------------------------------------------------------- |
| `id`          | `string`                    | Yes      | `"anthropic"`                                              |
| `name`        | `string`                    | Yes      | `"Anthropic"`                                              |
| `doc`         | `string`                    | Yes      | `"https://docs.anthropic.com/en/docs/about-claude/models"` |
| `env`         | `string[]`                  | Yes      | `["ANTHROPIC_API_KEY"]`                                    |
| `hash`        | `string` (`^[0-9a-f]{16}$`) | Yes      | `"d407889ef5d0fdbd"`                                       |
| `bytes`       | `integer`                   | Yes      | `27569`                                                    |
| `model_count` | `integer`                   | Yes      | `16`                                                       |
| `types`       | `ModelTypeV2[]`             | Yes      | `["chat"]`                                                 |

**v2 `experimental/v2.0/providers/{id}.json` provider & model objects (`ProviderV2`, `ModelV2` in `packages/core/src/schema-v2.ts`):**

- Provider top-level keys (`ProviderV2`): `id`, `name`, `doc`, `env`, `models` (`npm` and `api` move from provider level into each model's `api.<protocol>` map).
- Model top-level keys (`ModelV2`):

| Field              | Type                                                                                                                                                                                                             | Required                                                 | Example value (observed)                                                                                                                                                                                                                                                                                                                                               |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`               | `string`                                                                                                                                                                                                         | Yes                                                      | `"claude-opus-4-6"`                                                                                                                                                                                                                                                                                                                                                    |
| `canonical_id`     | `string`                                                                                                                                                                                                         | Optional                                                 | `"openai/gpt-5.5-instant"` (`openai` `chat-latest`)                                                                                                                                                                                                                                                                                                                    |
| `type`             | `ModelTypeV2` (`chat`, `image`, `video`, `embedding`, `reranking`, `decision`, `transcription`, `speech`, `realtime`, `extraction`, `audio`)                                                                     | Yes                                                      | `"chat"`                                                                                                                                                                                                                                                                                                                                                               |
| `name`             | `string`                                                                                                                                                                                                         | Yes                                                      | `"Claude Opus 4.6"`                                                                                                                                                                                                                                                                                                                                                    |
| `description`      | `string`                                                                                                                                                                                                         | Yes                                                      | `"High-end Claude for difficult coding, planning, and slower expert reasoning"`                                                                                                                                                                                                                                                                                        |
| `family`           | `ModelFamily`                                                                                                                                                                                                    | Optional                                                 | `"claude-opus"`                                                                                                                                                                                                                                                                                                                                                        |
| `open_weights`     | `boolean`                                                                                                                                                                                                        | Yes                                                      | `false`                                                                                                                                                                                                                                                                                                                                                                |
| `knowledge`        | `DateString`                                                                                                                                                                                                     | Optional                                                 | `"2025-05-31"`                                                                                                                                                                                                                                                                                                                                                         |
| `release_date`     | `DateString`                                                                                                                                                                                                     | Yes                                                      | `"2026-02-04"`                                                                                                                                                                                                                                                                                                                                                         |
| `last_updated`     | `DateString`                                                                                                                                                                                                     | Yes                                                      | `"2026-03-13"`                                                                                                                                                                                                                                                                                                                                                         |
| `deprecation_date` | `DateString`                                                                                                                                                                                                     | Optional (in schema; 0 live occurrences on `2026-12-06`) | Not observed in live payload                                                                                                                                                                                                                                                                                                                                           |
| `status`           | `"alpha" \| "beta" \| "deprecated"`                                                                                                                                                                              | Optional                                                 | `"deprecated"` (`digitalocean` `arcee-trinity-large-thinking`)                                                                                                                                                                                                                                                                                                         |
| `modalities`       | `{ input: InputModalityV2[], output: OutputModalityV2[] }` (MIME types)                                                                                                                                          | Yes                                                      | `{"input":["text","image/jpeg","image/png","image/gif","image/webp","application/pdf"],"output":["text"]}`                                                                                                                                                                                                                                                             |
| `capabilities`     | `CapabilitiesV2` (`tools`, `reasoning`, `cache`, `structured_output`, `temperature`, `top_p`, `top_k`, `system_updates`, `effort_updates`, `store`, `stream_usage`, `prompt_cache_key`, `service_tier`, `batch`) | Yes                                                      | `{"tools":{"supported":true},"reasoning":{"supported":true,"toggle":true,"effort":["low","medium","high","max"],"budget":{"min":1024}},"cache":{"explicit":{"ttl":["5m","1h"],"max_breakpoints":4,"targets":["tools","system","messages"],"min_tokens":4096}},"structured_output":true,"temperature":true,"system_updates":false,"effort_updates":false,"batch":true}` |
| `limit`            | `LimitV2` (`context?`, `input?`, `output?`, `request_bytes?`, `image?`, `pdf?`)                                                                                                                                  | Optional                                                 | `{"context":1000000,"output":128000}`                                                                                                                                                                                                                                                                                                                                  |
| `cost`             | `CostV2`                                                                                                                                                                                                         | Optional                                                 | See pricing section                                                                                                                                                                                                                                                                                                                                                    |
| `api`              | `Record<ApiProtocolV2, ApiEntryV2>` (ordered; first entry is default)                                                                                                                                            | Yes                                                      | `{"messages":{"base_url":"https://api.anthropic.com/v1","sdk":{"aisdk":"@ai-sdk/anthropic","opencodeai":"@opencode/ai/providers/anthropic"},"capabilities":{"tools":{"strict":true,"choice":["auto","none","required","tool"],"search":true,"updates":[]}}}}`                                                                                                          |
| `recommended_api`  | `ApiProtocolV2`                                                                                                                                                                                                  | Yes                                                      | `"messages"`                                                                                                                                                                                                                                                                                                                                                           |
| `experimental`     | `{ modes?: Record<string, ExperimentalModeV2>, ... }`                                                                                                                                                            | Optional                                                 | `{"modes":{"fast":{"service_tier":"priority","body":{"service_tier":"priority"}}}}`                                                                                                                                                                                                                                                                                    |
| `metadata`         | `Record<string, JsonValue>`                                                                                                                                                                                      | Optional (in schema; 0 live occurrences on `2026-12-06`) | Not observed in live payload                                                                                                                                                                                                                                                                                                                                           |

Notes on authored TOML fields stripped during JSON generation: `schema = 2`, `v2_only`, `base_model`, `base_model_omit`, `labs/<lab>/lab.toml` (website-only; `labs/` holds `86` directories while `models/` holds `136` lab directories), and `legacy_shape` / `legacy_interleaved`.

#### 2. Family, developer (lab), and canonical identity

- **Family:** `family` is a flat slug string from `ModelFamilyValues` in `packages/core/src/family.ts` (`878` lines, no parent-child tree). Per `AGENTS.md`, `family` encodes lab product line + size tier + type (e.g. `claude-opus`, `gemini-flash-lite`, `minimax-h-lite`) without version numbers.
- **Developer (lab):** Expressed as the directory prefix `<lab>` in `models/<lab>/<model>.toml` and in `models.json` keys (`anthropic/claude-opus-4-6`). Lab display names/descriptions (`labs/<lab>/lab.toml`) are website-only and absent from v1/v2 APIs.
- **Canonical identity & offering link:** Non-first-party provider TOMLs (and first-party alias TOMLs such as `openai/chat-latest`) set `base_model = "<lab>/<model>"` (plus optional `base_model_omit`). Generators emit that pointer as `canonical_model_id` in v1 `api.json` (`8,793 / 9,979` models) and `canonical_id` in v2 `providers/{id}.json` (`9,555 / 10,765` models). First-party standalone models (such as `anthropic/claude-opus-4-6` on `anthropic`) omit `base_model`, so they have no `canonical_id` / `canonical_model_id` field; their own `<provider>/<model>` matches the lab `<lab>/<model>` except where provider ID and metadata lab dir differ (for example provider `zai` vs lab `zhipuai`, provider `llama` vs lab `meta`, mapped in `packages/core/src/sync/providers/openrouter.ts`).

#### 3. Pricing shape

- **v1 (`api.json`):** `cost` uses USD per 1M tokens: `input`, `output`, optional `reasoning`, `cache_read`, `cache_write`, `input_audio`, `output_audio`. Context bands appear in `tiers` (`[{ tier: { type: "context", size }, ...Cost }]`) and legacy `context_over_200k` (deprecated; single-tier >=200k compatibility copy). Service tiers/modes use `experimental.modes.<mode>.cost`.
- **v2 (`experimental/v2.0`):** `cost` (`CostV2`) splits by modality (`text`, `image`, `audio`, `video`), each with `input` and `output` (`unit` defaults to `"token"` = USD per 1M tokens; `"character"` = USD per 1M characters; `"image"`, `"megapixel"`, `"second"`, `"minute"` = USD per 1 unit):
  - `text.input`: `{ price, cache?: { read, write (number or TTL map e.g. {"5m": 6.25, "1h": 10}), storage, explicit }, overrides?: [{ when, price?, cache? }] }`.
  - `text.output`: `{ price, reasoning?, overrides?: [{ when, price?, reasoning? }] }`.
  - `web_search`: `{ price, overrides? }` in USD per 1,000 searches (`10` on Anthropic `claude-opus-4-6`).
  - Context tiers: `overrides` with `when = { context = { gt = 100000 } }` (translated from v1 `tiers`).
  - Service tiers, regional pricing, time windows, and batch: `multipliers` (`[{ when: CostWhenV2, factor: number | object }]`). Supported `when` keys (`CostConditionKeyV2Values`): `context`, `duration`, `megapixels`, `input_images`, `service_tier` (`flex`, `priority`, `fast`, `ultrafast`, `standby`), `region`, `date`, `utc_days`, `utc_hours`, `holiday`, `thinking`, `resolution`, `quality`, `aspect_ratio`, `generate_audio`, `mode`, `input_video`, `fps`, `steps`, `search_context_size`, `speaker_labels`, `keyterms_prompt`, `domain`, `websocket`, `style`, `voice_control`, `batch`, plus boolean `all`/`any`/`not`. Example: Anthropic `claude-opus-4-6` has `{ when: { region: { equals: "us" } }, factor: { text: 1.1 } }` and `{ when: { batch: { equals: true } }, factor: { text: 0.5 } }` (accompanied by `capabilities.batch: true`). Object factors (`{ text: 0.5 }`) leave `web_search` unscaled.
- **Sync behavior (`packages/core/src/sync/`):** Central runner `packages/core/src/sync/index.ts` orchestrates 64 provider sync modules via `.github/workflows/sync-models.yml` every 6 hours (`17 */6 * * *`), folding OpenRouter `:batch` and Vercel `-batch` models into `capabilities.batch` + `[[cost.multipliers]]` via `packages/core/src/sync/batch.ts`. Note `packages/core/src/sync/providers/huggingface.ts` reads `https://router.huggingface.co/v1/models` (not `huggingface.co/api/models/{repo}`), deriving `base_model` via `CANONICAL_ORG_PREFIXES`, suffix stripping (`-bf16`, `-fp8`, `-nvfp4`, MoE param pairs), and `models/` `[[weights]]` URL matching.

#### 4. Reasoning shape

- **v1:** `reasoning: boolean` paired with `reasoning_options: ReasoningOption[]` (required when `reasoning === true`, forbidden when `false`):
  - `{ type: "toggle" }`
  - `{ type: "effort", values: Array<null | "none" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max" | "default"> }` (`null` represents explicit off in v1, mapped to `"default"` in `toReasoningSupportV2`)
  - `{ type: "budget_tokens", min?: number, max?: number }` (`min: -1` means dynamic/unbounded)
  - `interleaved?: true | { field: "reasoning_content" | "reasoning_details" }`
  - No structured default field exists in v1.
- **v2:** `capabilities.reasoning` (`ReasoningSupportV2`): `{ supported: false }` or `{ supported: true, default?: { type: "toggle", value: boolean } | { type: "effort", value: ReasoningEffortV2 } | { type: "budget", value: number }, toggle?: true, effort?: ReasoningEffortV2[], budget?: { min?: number, max?: number } }`. Also exposes `capabilities.effort_updates: boolean` (mid-conversation effort changes) and `api.<protocol>.compatibility.reasoning_field` (`"reasoning" | "reasoning_content" | "reasoning_text" | "reasoning_details"`).

#### 5. Change detection, rate limits, and auth

- **Key needed:** No for any endpoint (`Access-Control-Allow-Origin: *`).
- **Headers observed (`2026-12-06`):** `cache-control: public, max-age=0, must-revalidate`, strong quoted `etag` (e.g. `"5d3990c1fd29fd443d595948557ca0da"` on `v2.0/index.json`, `"d407889ef5d0fdbd2ac6295bcdcf556d"` on `v2.0/providers/anthropic.json`), `server: cloudflare`, `cf-cache-status: HIT`. **No `Last-Modified` header** is sent.
- **Conditional requests:** Sending `If-None-Match` with the `ETag` returned HTTP `304` on both `/experimental/v2.0/index.json` and `/experimental/v2.0/providers/anthropic.json`. `HEAD` is supported (`packages/function/src/worker.ts`).
- **Per-provider hashes:** `/experimental/v2.0/index.json` includes `hash` (first 16 lowercase hex chars of SHA-256 of the exact UTF-8 bytes of `providers/{id}.json`, computed by `buildProviderShardsV2` in `packages/core/src/shards-v2.ts`), `bytes`, and `model_count`.
- **Rate limits:** None documented in `README.md` or `packages/function/src/worker.ts`, and no `RateLimit` headers were returned. Cloudflare Worker assets calls abort with HTTP `503` + `Retry-After: 60` if the assets binding exceeds its 5s deadline (`ASSET_DEADLINE_MS`).

#### 6. License of data and logos

- **Data & SDK code:** `MIT` (`https://github.com/anomalyco/models.dev/blob/dev/LICENSE`, `packages/sdk/LICENSE`, `@opencode-ai/models` npm `package.json`).
- **Logos:** Repository SVG files live under `providers/*/logo.svg` and `labs/*/logo.svg` inside the MIT-licensed repository (`packages/core/src/logo.ts` validates plain SVG markup). **No separate logo or trademark license notice was found** in `LICENSE`, `README.md`, `AGENTS.md`, or `packages/web/`; depicted provider/lab brand marks remain third-party trademarks.

#### 7. Subscription providers in `models.dev` v2

- **How to request:** Hidden from default `/experimental/v2.0/index.json` and `/experimental/v2.0/api.json` (`OPT_IN_PROVIDERS` in `packages/core/src/provider-view.ts`). Include them via `?include=openai-codex,openai-chatgpt,google-ai-plan` (comma-separated or repeated `include` query parameters; unknown IDs are ignored). Individual shards `/experimental/v2.0/providers/openai-codex.json`, `/experimental/v2.0/providers/openai-chatgpt.json`, and `/experimental/v2.0/providers/google-ai-plan.json` are directly accessible without `?include`. Never exposed on v1 endpoints (`/api.json?include=openai-codex` ignores `include`, and `@opencode-ai/models` omits them).
- **What they contain (`2026-12-06`):** All models across all three providers carry `v2_only = true` in TOML, have `canonical_id` pointing to the underlying lab model (`openai/*` or `google/*`), and publish **`cost` prices of `0`** (`price: 0`, plus `cache.read: 0` on OpenAI Codex/ChatGPT) because usage bills against the user's OAuth-backed subscription plan rather than per token:
  1. `openai-codex` (`"OpenAI Codex (ChatGPT plan)"`, `doc: "https://developers.openai.com/codex"`, `env: ["CHATGPT_ACCESS_TOKEN"]`, `9` models, `types: ["chat", "image"]`): `gpt-5.6-luna`, `gpt-6-astra`, `gpt-6-luna`, `gpt-6-sol`, `gpt-6.1-sol`, `gpt-6.1-terra`, `gpt-6.2-astra`, `gpt-6.2-sol` (on `api.responses` at `base_url: "https://chatgpt.com/backend-api/codex"`, with `tools.freeform: ["text","lark","regex"]`, `reasoning.effort: ["low","medium","high","xhigh","max"]`, `experimental.modes.fast` / `ultrafast`), plus `gpt-image-2` (`type: "image"`, `api.images`).
  2. `openai-chatgpt` (`"OpenAI (Sign in with ChatGPT)"`, `doc: "https://developers.openai.com/siwc/token-sharing-open-source"`, `env: ["CHATGPT_ACCESS_TOKEN"]`, `8` models, `types: ["chat"]`): same 8 GPT chat models served via `api.responses` at `base_url: "https://api.openai.com/v1"`, with `system_updates: true`, `effort_updates: true`, `tools.strict: true`, `tools.updates: ["add","remove","replace"]`, and `"none"` included in `reasoning.effort` on several models (`gpt-5.6-luna`, `gpt-6-luna`, `gpt-6-sol`, `gpt-6.1-terra`).
  3. `google-ai-plan` (`"Google AI Ultra plan"`, `doc: "https://one.google.com/ai"`, `env: ["GOOGLE_AI_PLAN_ACCESS_TOKEN"]`, `5` models, `types: ["chat"]`): `gemini-3.5-flash-lite`, `gemini-4-carbon`, `gemini-4-hydrogen`, `gemini-4-neon`, `gemini-flash-lite-latest`, served via `api.interactions` at `base_url: "https://generativelanguage.googleapis.com/v1beta"` and `path: "/interactions:createPerUserQuota"` (explicitly omitting batch and explicit caching), with `reasoning.default` populated (e.g. `{"type":"effort","value":"high"}` on `gemini-4-hydrogen`).

---

### OpenRouter (`/api/v1/models` and `/api/v1/models/{author}/{slug}/endpoints`)

`GET https://openrouter.ai/api/v1/models` returns text-output models by default (`464` models observed `2026-12-06`; `output_modalities=speech,transcription,embeddings,rerank,image,video` or `decisions` is needed for non-text models). Top-level response keys: `data` (`Model[]`), `total_count` (`464`), `links` (`{"next": null}`).

#### 1. Top-level fields per model and per endpoint

OpenRouter is a multi-provider aggregator, so `/api/v1/models` returns model entries rather than provider objects; provider offerings live under `data.endpoints[]` at `GET https://openrouter.ai/api/v1/models/{author}/{slug}/endpoints`.

**`/api/v1/models` model object (`data[]`):**

| Field                  | Type                                                                                                      | Observed example value                                                                                                                                                                                    |
| ---------------------- | --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                   | `string`                                                                                                  | `"anthropic/claude-opus-4.6"`                                                                                                                                                                             |
| `canonical_slug`       | `string`                                                                                                  | `"anthropic/claude-4.6-opus-20260205"`                                                                                                                                                                    |
| `hugging_face_id`      | `string \| null`                                                                                          | `"Qwen/Qwen4-35B-A3B"` (or `""` / `null` on closed models)                                                                                                                                                |
| `is_open_weight`       | `boolean`                                                                                                 | `false` (`true` on `qwen/qwen4-35b-a3b`)                                                                                                                                                                  |
| `name`                 | `string`                                                                                                  | `"Anthropic: Claude Opus 4.6"`                                                                                                                                                                            |
| `created`              | `number` (Unix seconds)                                                                                   | `1770219050`                                                                                                                                                                                              |
| `description`          | `string`                                                                                                  | `"Opus 4.6 is Anthropic’s strongest model..."`                                                                                                                                                            |
| `context_length`       | `number`                                                                                                  | `1000000`                                                                                                                                                                                                 |
| `architecture`         | `object` (`modality`, `input_modalities`, `output_modalities`, `tokenizer`, `instruct_type`)              | `{"modality":"text+image+file->text","input_modalities":["text","image","file"],"output_modalities":["text"],"tokenizer":"Claude","instruct_type":null}`                                                  |
| `pricing`              | `object`                                                                                                  | `{"prompt":"0.000005","completion":"0.000025","web_search":"0.01","input_cache_read":"0.0000005","input_cache_write":"0.00000625","input_cache_write_1h":"0.00001"}`                                      |
| `top_provider`         | `{ context_length, max_completion_tokens, is_moderated }`                                                 | `{"context_length":1000000,"max_completion_tokens":128000,"is_moderated":true}`                                                                                                                           |
| `per_request_limits`   | `object \| null`                                                                                          | `null` (observed `null` across all 464 models on `2026-12-06`)                                                                                                                                            |
| `supported_parameters` | `string[]`                                                                                                | `["include_reasoning","max_completion_tokens","max_tokens","reasoning","reasoning_effort","response_format","stop","structured_outputs","temperature","tool_choice","tools","top_k","top_p","verbosity"]` |
| `default_parameters`   | `object` (`temperature`, `top_p`, `top_k`, `frequency_penalty`, `presence_penalty`, `repetition_penalty`) | `{}` or `{ "temperature": null, ... }`                                                                                                                                                                    |
| `supported_voices`     | `unknown \| null`                                                                                         | `null` (observed `null` across all 464 models on `2026-12-06`)                                                                                                                                            |
| `knowledge_cutoff`     | `string \| null`                                                                                          | `"2026-06-01"` (`~recursive/flint-latest:free`; often `null`)                                                                                                                                             |
| `expiration_date`      | `string \| null`                                                                                          | `"2027-01-31"` (`mistralai/mistral-medium-3-5`; often `null`)                                                                                                                                             |
| `links`                | `{ details: string }`                                                                                     | `{"details":"/api/v1/models/anthropic/claude-4.6-opus-20260205/endpoints"}`                                                                                                                               |
| `endpoints`            | `string[]` (API paths)                                                                                    | `["/api/v1/chat/completions","/api/v1/completions","/api/v1/messages","/api/v1/responses"]`                                                                                                               |
| `reasoning`            | `object` (optional)                                                                                       | `{"mandatory":false,"default_enabled":false,"supports_max_tokens":true,"supported_efforts":["max","high","medium","low","none"],"default_effort":"high"}`                                                 |
| `alias_target`         | `{ slug: string, name: string }` (optional, on `~` rolling aliases)                                       | `{"slug":"google/gemini-4-hydrogen","name":"Google: Gemini 4 Hydrogen"}`                                                                                                                                  |
| `benchmarks`           | `object` (optional, e.g. `design_arena`, `artificial_analysis`)                                           | `{"artificial_analysis":{"multilingual_index":92,...}}`                                                                                                                                                   |

**`/api/v1/models/{author}/{slug}/endpoints` response (`data` + `data.endpoints[]`):**

- `data` keys: `id`, `name`, `created`, `description`, `architecture`, `endpoints`.
- Note: `deepseek/deepseek-r1/endpoints` returned `endpoints: []` on `2026-12-06` (likely retired/unserved directly under that slug), while `anthropic/claude-opus-4.6/endpoints` returned `5` endpoints and `qwen/qwen4-35b-a3b/endpoints` returned `10` endpoints.
- Each `endpoints[]` entry (provider offering) has keys:

| Field                                                                                                                 | Type                                 | Observed example value (`PrimeIntellect \| qwen/qwen4-35b-a3b-20261203` or `OpenAI \| openai/gpt-6.2-astra-pro-20261117`)                                                        |
| --------------------------------------------------------------------------------------------------------------------- | ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`                                                                                                                | `string`                             | `"PrimeIntellect \| qwen/qwen4-35b-a3b-20261203"`                                                                                                                                |
| `model_id`                                                                                                            | `string`                             | `"qwen/qwen4-35b-a3b"`                                                                                                                                                           |
| `model_name`                                                                                                          | `string`                             | `"Qwen: Qwen4 35B A3B"`                                                                                                                                                          |
| `provider_name`                                                                                                       | `string`                             | `"PrimeIntellect"`                                                                                                                                                               |
| `tag`                                                                                                                 | `string`                             | `"primeintellect/flex"`                                                                                                                                                          |
| `service_tier`                                                                                                        | `string \| null`                     | `"flex"` (`null` when default)                                                                                                                                                   |
| `quantization`                                                                                                        | `string`                             | `"fp8"` (`"unknown"` on closed models)                                                                                                                                           |
| `context_length`                                                                                                      | `number`                             | `1048576`                                                                                                                                                                        |
| `max_completion_tokens`                                                                                               | `number \| null`                     | `65536`                                                                                                                                                                          |
| `max_prompt_tokens`                                                                                                   | `number \| null`                     | `922000` (`OpenAI \| openai/gpt-6.2-astra-pro-20261117`)                                                                                                                         |
| `pricing`                                                                                                             | `object`                             | `{"prompt":"0.00000003","completion":"0.00000018","input_cache_read":"0.0000000015","discount":0}` (plus `input_cache_write`, `input_cache_write_1h`, `web_search`, `overrides`) |
| `supported_parameters`                                                                                                | `string[]`                           | `["reasoning","include_reasoning","temperature",...]`                                                                                                                            |
| `supports_tool_choice`                                                                                                | `{ none, auto, required, function }` | `{"none":true,"auto":true,"required":true,"function":true}`                                                                                                                      |
| `status`                                                                                                              | `number`                             | `0`                                                                                                                                                                              |
| `uptime_last_5m` / `30m` / `1d`                                                                                       | `number \| null`                     | `100` / `100` / `99.9290276792051`                                                                                                                                               |
| `latency_last_30m`                                                                                                    | `number \| null`                     | `null`                                                                                                                                                                           |
| `throughput_last_30m`                                                                                                 | `number \| null`                     | `null`                                                                                                                                                                           |
| `supports_implicit_caching`                                                                                           | `boolean`                            | `true`                                                                                                                                                                           |
| `native_tools`                                                                                                        | `Record<string, { type: string }>`   | `{"openrouter:web_search":{"type":"web_search_20260209"}}`                                                                                                                       |
| `supports_voice_cloning` / `supports_multiple_audio_references` / `supports_image_reference` / `supports_diarization` | `boolean`                            | `false`                                                                                                                                                                          |

#### 2. Family, developer (lab), and canonical identity

- **Family & developer:** No explicit `family` or `developer` field is returned. Author/lab is only implied by the `<author>/` prefix of `id` (which can reflect host naming such as `x-ai/`, `z-ai/`, `mistralai/`, `qwen/`) and `name` (`"Anthropic: Claude Opus 4.6"`).
- **Canonical identity & pointers:**
  - `id`: OpenRouter's routable slug (`"anthropic/claude-opus-4.6"`, `"~google/gemini-hydrogen-latest"`, or variant suffixes `:free`, `:tee`, `:batch`).
  - `canonical_slug`: OpenRouter's dated/canonical slug (`"anthropic/claude-4.6-opus-20260205"`, `"qwen/qwen4-35b-a3b-20261203"`).
  - `hugging_face_id`: Hugging Face repo ID on open-weight models (`"Qwen/Qwen4-35B-A3B"`), `""` or `null` on closed models. `is_open_weight` gives explicit boolean status.
  - `alias_target`: `{ slug, name }` on `~` rolling router aliases.
  - Each `endpoints[]` item points back to the OpenRouter model via `model_id` and `tag` / `provider_name`.

#### 3. Pricing shape

- **Base rates:** Decimal strings in USD **per token** (or per image/audio unit/web search), e.g. `prompt: "0.000005"` ($5/1M tokens), `completion: "0.000025"` ($25/1M), `image`, `image_output`, `audio`, `audio_output`, `internal_reasoning`, `web_search` (`"0.01"` = $0.01 per search = $10 per 1,000 searches). Note `"-1"` is a sentinel for dynamic routers/unavailable stubs (`openrouter/auto`, deprecated routes).
- **Cache read/write:** `input_cache_read`, `input_cache_write` (5m default), `input_cache_write_1h` (1h TTL), `input_audio_cache`.
- **Context tiers & time overrides:** `pricing.overrides` array on model and endpoint objects, e.g. on `openai/gpt-6.2-astra-pro`: `[{"min_prompt_tokens":272000,"prompt":"0.000016","completion":"0.00006","input_cache_read":"0.0000008","input_cache_write":"0.00002"}]` (also supports UTC window keys `utc_days`, `utc_start`, `utc_end` per `models.dev`'s `openrouter.ts` sync schema).
- **Service-tier multipliers:** No top-level multiplier map on `/api/v1/models`; instead, `/endpoints` exposes per-endpoint `service_tier` (`"flex"`, `null`, etc.) and `pricing.discount` (plus per-endpoint `pricing`).
- **Batch:** Exposed as separate `<id>:batch` entries in `/api/v1/models` (e.g. `google/gemini-4-neon:batch`) with discounted `pricing` strings.

#### 4. Reasoning shape

- `supported_parameters` advertises parameter names (`"reasoning"`, `"reasoning_effort"`, `"include_reasoning"`).
- Newer structured `reasoning` object (observed across models):
  - `mandatory`: `boolean` (`true` = always on, `false` = switchable)
  - `default_enabled`: `boolean` (optional, e.g. `false` on `anthropic/claude-opus-4.6`, `true` on `qwen/qwen4-35b-a3b`)
  - `supports_max_tokens`: `boolean` (optional `true`, indicates reasoning token budget support; no numeric min/max bounds are published)
  - `supported_efforts`: `string[]` (observed values across catalog: `"max"`, `"xhigh"`, `"high"`, `"medium"`, `"low"`, `"minimal"`, `"none"`, ordered high-to-low)
  - `default_effort`: `string` (`"minimal"`, `"low"`, `"medium"`, `"high"`, `"xhigh"`, `"max"`)

#### 5. Change detection, rate limits, and auth

- **Key needed:** No for `/api/v1/models` and `/api/v1/models/{author}/{slug}/endpoints` (`Access-Control-Allow-Origin: *`). Note `models.dev`'s `openrouter.ts` documents that passing an `OPENROUTER_API_KEY` filters `/api/v1/models` by account provider/data-policy settings (hiding some public models and `:batch` routes).
- **Headers observed (`2026-12-06`):**
  - `/api/v1/models`: `cache-control: public, max-age=120, stale-while-revalidate=3600, stale-if-error=3600`, `age: 7`, `cf-cache-status: HIT`. **No `ETag` and no `Last-Modified` header.**
  - `/endpoints`: `cache-control: private, no-store`. **No `ETag` and no `Last-Modified` header.**
- **Rate limits (`https://openrouter.ai/docs/api_reference/limits`):** Paid inference endpoints have no platform-level RPM/daily cap (limited by credits/upstream providers). Unauthenticated/free-variant and key-management limits return HTTP `429` with `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset` (and `Retry-After` when upstream providers supply one); free variants (`:free`) are capped at `20` RPM and `50` requests/day (`1,000`/day with >=10 purchased credits). Per-IP burst and DDoS limits apply globally.

#### 6. License of data and logos

- **Data:** No open-data license found. Governed by OpenRouter Terms of Service (`https://openrouter.ai/terms`), which prohibit automated scraping outside documented API use and state that each underlying model's terms apply to outputs.
- **Logos:** Not found in `/api/v1/models` or `/endpoints`.

---

### Vercel AI Gateway (`https://ai-gateway.vercel.sh/v1/models`)

`GET https://ai-gateway.vercel.sh/v1/models` returned `531` models on `2026-12-06` (`{ "object": "list", "data": [...] }`). Per `https://vercel.com/docs/ai-gateway/sdks-and-apis/rest-api`, passing `?include_availability` with an `Authorization: Bearer <AI_GATEWAY_API_KEY>` adds `model_eligibility` and account availability metadata, and `GET https://ai-gateway.vercel.sh/v1/models/{creator}/{model}/endpoints` (also public, no auth) returns per-provider endpoint details.

#### 1. Top-level fields per model (and per provider/endpoint)

On `GET /v1/models`, every entry is a model object in `data[]` (no separate provider object list):

| Field                      | Type                                                                                                                                 | Observed example value (`anthropic/claude-opus-4.6` or noted model)                                                                |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| `id`                       | `string`                                                                                                                             | `"anthropic/claude-opus-4.6"`                                                                                                      |
| `object`                   | `string` (`"model"`)                                                                                                                 | `"model"`                                                                                                                          |
| `created`                  | `number`                                                                                                                             | `1755815280` (same constant timestamp across all public catalog rows per Vercel docs; do not use for sorting)                      |
| `released`                 | `number` (Unix seconds)                                                                                                              | `1770249600`                                                                                                                       |
| `owned_by`                 | `string`                                                                                                                             | `"anthropic"`                                                                                                                      |
| `name`                     | `string`                                                                                                                             | `"Claude Opus 4.6"`                                                                                                                |
| `description`              | `string`                                                                                                                             | `"Opus 4.6 is the world’s best model for coding and professional work..."`                                                         |
| `context_window`           | `number`                                                                                                                             | `1000000`                                                                                                                          |
| `max_tokens`               | `number`                                                                                                                             | `128000`                                                                                                                           |
| `type`                     | `string` (`embedding`, `evaluation`, `extraction`, `image`, `language`, `realtime`, `reranking`, `speech`, `transcription`, `video`) | `"language"`                                                                                                                       |
| `tags`                     | `string[]`                                                                                                                           | `["tool-use","reasoning","vision","file-input","explicit-caching","web-search","structured-output"]`                               |
| `modalities`               | `{ input: string[], output: string[] }`                                                                                              | `{"input":["text","image","pdf"],"output":["text"]}`                                                                               |
| `supported_specifications` | `string[]` (optional)                                                                                                                | `["v2","v3","v4"]` (AI SDK spec versions)                                                                                          |
| `supported_parameters`     | `string[]` (optional)                                                                                                                | `["max_tokens","temperature","stop","tools","tool_choice","reasoning","include_reasoning","response_format","structured_outputs"]` |
| `temperature`              | `boolean` (optional)                                                                                                                 | `true` (`false` on `openai/gpt-5`)                                                                                                 |
| `reasoning_options`        | `ReasoningOption[]` (optional)                                                                                                       | `[{"type":"toggle"},{"type":"effort","values":["none","low","medium","high","max"]},{"type":"budget_tokens"}]`                     |
| `interleaved`              | `true \| { field: string }` (optional)                                                                                               | `true` or `{"field":"reasoning_content"}`                                                                                          |
| `knowledge`                | `string` (optional)                                                                                                                  | `"2025-05-31"`                                                                                                                     |
| `deprecated_at`            | `number` (Unix ms, optional)                                                                                                         | `1798675200000` (`fish-audio/s1`)                                                                                                  |
| `regions`                  | `string[]` (optional)                                                                                                                | `["eu","us"]`                                                                                                                      |
| `zdr`                      | `string`                                                                                                                             | `"all"` (`"none"` on `bfl/flux-2-flex`)                                                                                            |
| `no_training`              | `string`                                                                                                                             | `"all"`                                                                                                                            |
| `video_capabilities`       | `object` (optional, on video models)                                                                                                 | `{"supported_operations":["text-to-video"],"supported_resolutions":["480p","720p","1080p"],...}`                                   |
| `pricing`                  | `object`                                                                                                                             | See pricing section                                                                                                                |

Companion `GET /v1/models/{creator}/{model}/endpoints` (`anthropic/claude-opus-4.6` checked `2026-12-06`) returns `{ data: { id, name, created, released, description, knowledge, architecture, reasoning, endpoints } }`, where each `endpoints[]` entry includes `name`, `model_name`, `provider_name`, `context_length`, `max_completion_tokens`, `max_prompt_tokens`, `pricing`, `has_zdr`, `has_no_training`, `headquarters_country`, `tags`, `inference_regions`, `quantization`, `supported_parameters`, `status`, `uptime_last_15m`/`1h`/`1d`, `latency_last_1h` (`p50`/`p95`), `throughput_last_1h` (`p50`/`p95`), and `supports_implicit_caching`.

#### 2. Family, developer (lab), and canonical identity

- **Family:** Not present as a field (`models.dev`'s `vercel.ts` infers family by regex matching `id` + `name`).
- **Developer (lab):** Expressed via `owned_by` (`"anthropic"`, `"openai"`, `"google"`, `"alibaba"`, `"bfl"`) and the `<creator>/` prefix of `id`.
- **Canonical identity & pointers:** Only Vercel's own `<creator>/<model>` `id` is provided. There is **no** `canonical_id`, `canonical_slug`, `base_model`, or `hugging_face_id` field (open-weights models are only tagged `"open-weights"` in `tags`).

#### 3. Pricing shape

Prices are decimal strings in USD **per token** for token rates (or per search/unit as noted; `web_search` `"10"` and `maps_search` `"25"` are USD per 1,000 searches per `models.dev`'s `vercel.ts` and observed `anthropic/claude-opus-4.6` = $10/1k searches):

- **Base & media rates:** `input`, `output`, `audio_input_token_cost`, `audio_output_token_cost`, `image`, `image_dimension_quality_pricing` (`[{ size, cost }]`), `video_duration_pricing` (`[{ resolution, cost_per_second }]`), `video_token_pricing`, `speech_input_character_cost`, `speech_output_cost_per_second`, `transcription_duration_cost_per_second`, `realtime_client_message_cost`, `realtime_session_duration_cost_per_second`, `request`, `web_search`, `maps_search`, `varies_by_provider` (`boolean`).
- **Cache read/write:** `input_cache_read`, `input_cache_write` (strings). Caching kind (`implicit-caching` / `explicit-caching`) is signaled in `tags`.
- **Context tiers:** `input_tiers`, `output_tiers`, `input_cache_read_tiers`, `input_cache_write_tiers` arrays of `{ cost, min, max? }`, e.g. on `alibaba/qwen3.5-plus`: `[{"cost":"0.0000004","min":0,"max":256001},{"cost":"0.0000005","min":256001}]`.
- **Service-tier, regional, and peak multipliers:**
  - `pricing.service_tiers`: object keyed by tier (`priority`, `flex`, etc.) holding per-tier string rates (`input`, `output`, `input_cache_read`, `input_cache_write`), e.g. `openai/gpt-5` and `google/gemini-2.5-flash`.
  - `pricing.fast`: explicit object `{ input, output, input_cache_read, input_cache_write }` (observed on `openai/gpt-5`, `anthropic/claude-opus-4.6` fast models).
  - `pricing.regional`: object keyed by region (`"us"`, `"eu"`) with regional token prices and regional `*_tiers` (observed `1.1x` on Anthropic `us`/`eu`).
  - `pricing.peak_pricing`: `{ multiplier: number, windows: [{ start_minute_utc, end_minute_utc }] }` (observed `multiplier: 2` on `particle/particle-1`).
- **Batch:** Exposed as separate `<id>-batch` entries in `data[]` (e.g. `anthropic/claude-fable-5-batch`).

#### 4. Reasoning shape

- `tags` includes `"reasoning"`; `supported_parameters` includes `"reasoning"`, `"include_reasoning"`.
- `reasoning_options` array uses the same schema shape as `models.dev` v1 (`{ type: "toggle" }`, `{ type: "effort", values: string[] }`, `{ type: "budget_tokens", min?: number, max?: number }`), e.g. `alibaba/qwen3.6-plus` has `[{"type":"toggle"},{"type":"effort","values":["none","minimal","low","medium","high","xhigh","max"]},{"type":"budget_tokens","min":1,"max":131072}]`.
- **No structured default:** Official docs (`https://vercel.com/docs/ai-gateway/models-and-providers/reasoning`) explicitly state: _"The catalog doesn't expose a structured reasoning default."_ (On `/v1/models/{creator}/{model}/endpoints`, `data.reasoning` exposes `{ mandatory, supported_efforts, supports_max_tokens }` like OpenRouter.)
- `interleaved` (`true` or `{"field":"reasoning_content"}`) indicates interleaved thinking replay support.

#### 5. Change detection, rate limits, and auth

- **Key needed:** No for `GET /v1/models` and `GET /v1/models/{creator}/{model}/endpoints` (`Access-Control-Allow-Origin: *`). Required only for `GET /v1/models?include_availability` (which returns `401` without auth and `Cache-Control: private, no-store`).
- **Headers observed (`2026-12-06`):** `cache-control: public`, `age: 217`, `x-vercel-cache: HIT`, `server: Vercel`. **No `ETag` and no `Last-Modified` header.**
- **Rate limits (`https://vercel.com/docs/ai-gateway/rate-limits`):** No numeric public limit is published for `GET /v1/models`; inference free tier imposes lower per-model limits while paid tier removes gateway limits (upstream provider limits apply). `GET /v1/models?include_availability` shares a per-team limit (`429` with `Retry-After: 60`).

#### 6. License of data and logos

- **Data:** No open-data license found. Governed by Vercel Terms of Service (`https://vercel.com/legal/terms`), which reserve Vercel's proprietary rights over the Services and documentation.
- **Logos:** Not found in `/v1/models` or `/endpoints`.

---

### Hugging Face (`https://huggingface.co/api/models/{repo}`)

Tested live on `deepseek-ai/DeepSeek-R1`, `Qwen/Qwen3-235B-A22B`, `Qwen/Qwen3-235B-A22B-FP8`, and `Qwen/Qwen4-35B-A3B`.

#### 1. Top-level fields per model (and per provider)

`GET https://huggingface.co/api/models/{repo}` returns a single repository object (no provider catalog list by default). Passing `?expand[]=baseModels&expand[]=inferenceProviderMapping` returns targeted expansion fields.

| Field              | Type                                                                                     | Observed example value (`deepseek-ai/DeepSeek-R1` or noted repo)                                                          |
| ------------------ | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `_id`              | `string`                                                                                 | `"678dc6fff905d106be796d8a"`                                                                                              |
| `id`               | `string`                                                                                 | `"deepseek-ai/DeepSeek-R1"`                                                                                               |
| `modelId`          | `string`                                                                                 | `"deepseek-ai/DeepSeek-R1"`                                                                                               |
| `author`           | `string`                                                                                 | `"deepseek-ai"`                                                                                                           |
| `sha`              | `string` (Git commit SHA)                                                                | `"56d4cbbb4d29f4355bab4b9a39ccb717a14ad5ad"`                                                                              |
| `createdAt`        | `string` (ISO 8601)                                                                      | `"2025-01-20T03:46:07.000Z"`                                                                                              |
| `lastModified`     | `string` (ISO 8601)                                                                      | `"2025-03-27T04:01:59.000Z"`                                                                                              |
| `private`          | `boolean`                                                                                | `false`                                                                                                                   |
| `gated`            | `boolean \| "auto" \| "manual"`                                                          | `false`                                                                                                                   |
| `disabled`         | `boolean`                                                                                | `false`                                                                                                                   |
| `pipeline_tag`     | `string`                                                                                 | `"text-generation"` (`"image-text-to-text"` on `Qwen/Qwen4-35B-A3B`)                                                      |
| `library_name`     | `string`                                                                                 | `"transformers"`                                                                                                          |
| `tags`             | `string[]`                                                                               | `["transformers","safetensors","deepseek_v3","text-generation","license:mit",...]`                                        |
| `downloads`        | `number`                                                                                 | `1929904`                                                                                                                 |
| `likes`            | `number`                                                                                 | `13711`                                                                                                                   |
| `inference`        | `string` (optional, when Inference Providers enabled)                                    | `"warm"` (`Qwen/Qwen4-35B-A3B`)                                                                                           |
| `usedStorage`      | `number` (bytes)                                                                         | `688628350856`                                                                                                            |
| `cardData`         | `object` (YAML frontmatter of `README.md`)                                               | `{"license":"mit","library_name":"transformers"}` (or `{"base_model":["Qwen/Qwen3-235B-A22B"],...}`)                      |
| `config`           | `object` (`architectures`, `model_type`, `quantization_config`, `tokenizer_config`, ...) | `{"architectures":["DeepseekV3ForCausalLM"],"model_type":"deepseek_v3","quantization_config":{"quant_method":"fp8"},...}` |
| `safetensors`      | `{ parameters: Record<string, number>, total: number }`                                  | `{"parameters":{"BF16":3918786560,"F8_E4M3":680571043840,"F32":15104},"total":684489845504}`                              |
| `transformersInfo` | `{ auto_model, pipeline_tag, processor }`                                                | `{"auto_model":"AutoModelForCausalLM","pipeline_tag":"text-generation","processor":"AutoTokenizer"}`                      |
| `siblings`         | `Array<{ rfilename: string }>`                                                           | `[{"rfilename":".gitattributes"},{"rfilename":"LICENSE"},...]` (`174` files)                                              |
| `spaces`           | `string[]`                                                                               | List of up to `100` referencing Spaces                                                                                    |
| `model-index`      | `unknown \| null`                                                                        | `null`                                                                                                                    |
| `widgetData`       | `Array<Record<string, string>>`                                                          | `[{"text":"Hi, what can you help me with?"},...]`                                                                         |

Optional expanded fields (`?expand[]=baseModels&expand[]=inferenceProviderMapping`):

- `baseModels` (`Qwen/Qwen3-235B-A22B-FP8`): `{"relation":"quantized","models":[{"_id":"680daa4ac41c05ba341b67d1","id":"Qwen/Qwen3-235B-A22B"}]}`.
- `inferenceProviderMapping` (`Qwen/Qwen4-35B-A3B`): object keyed by provider slug (`"featherless-ai"`, `"primeintellect"`), each `{ status, providerId, task, isModelAuthor }`.

(Separately, `GET https://router.huggingface.co/v1/models` returns `{ object, data[] }` with per-provider `context_length`, `pricing`, `throughput`, `supports_tools`, `supports_structured_output`, `quantization`.)

#### 2. Family, developer (lab), and canonical identity

- **Family:** No dedicated `family` field; architecture family appears informally in `config.model_type` (`"deepseek_v3"`, `"qwen3_moe"`) and `tags`.
- **Developer (lab):** `author` (`"deepseek-ai"`, `"Qwen"`), noting third-party quantizers/re-uploaders own their own `author` namespace.
- **Canonical identity & lineage pointers:** `id` / `modelId` (`"<org>/<repo>"`). Derivative/quantized/fine-tuned repos link back to their base checkpoint via `cardData.base_model`, `tags` (`"base_model:Qwen/Qwen3-235B-A22B"`, `"base_model:quantized:Qwen/Qwen3-235B-A22B"`), and `?expand[]=baseModels` (`relation` + upstream `{ _id, id }`).

#### 3. Pricing shape

- **Not present** on `https://huggingface.co/api/models/{repo}`.
- On `https://router.huggingface.co/v1/models`, each `data[].providers[]` item includes `is_free` and `pricing: { input, output, input_cache_read? }` in **USD per 1M tokens** (numbers, e.g. `input: 0.06`, `output: 0.36`, `input_cache_read: 0.003` on `Qwen/Qwen4-35B-A3B`). No context tiers, batch multipliers, or service-tier multipliers were observed there.

#### 4. Reasoning shape

- **Not present** on `https://huggingface.co/api/models/{repo}` (no `toggle`, `effort`, `budget`, or `default` fields; at most `config.tokenizer_config.chat_template` may encode `<think>` tokens).

#### 5. Change detection, rate limits, and auth

- **Key needed:** No for public repos (`HF_TOKEN` needed for gated/private repos and higher rate limits).
- **Headers observed (`2026-12-06`):** Weak `etag: W/"4014-9fTMSFJZVa9wLIrblfrwxYAbaJg"` (verified `If-None-Match` returns HTTP `304`), `x-cache: Miss from cloudfront`. **No `Last-Modified` HTTP header** (use JSON `lastModified` and `sha` for change detection).
- **Rate limits (`https://huggingface.co/docs/hub/rate-limits` and observed headers):** IETF `RateLimit` / `RateLimit-Policy` headers are returned per 5-minute fixed window (`ratelimit: "api";r=499;t=52`, `ratelimit-policy: "fixed window";"api";q=500;w=300`). Built-in Hub API quotas per 5-minute window: Anonymous (per IP) `500`, Free authenticated user `1,000`, PRO `2,500`, Team `3,000`, Enterprise `6,000`, Enterprise Plus `10,000` (or `100,000` with Higher Hub Rate Limits). Exceeding returns HTTP `429`.

#### 6. License of data and logos

- **Model weights/repo license:** Per-repository in `cardData.license` (SPDX identifier such as `"mit"`, `"apache-2.0"`), `cardData.license_link`, `tags` (`"license:mit"`), and `siblings` (`LICENSE`).
- **API & platform:** Governed by Hugging Face Terms of Service (`https://huggingface.co/terms-of-service`), reserving Hugging Face's IP rights in the Website, code, graphics, trademarks, and logo.
- **Logos:** Not found as a catalog endpoint on `/api/models/{repo}`.

---

## Sources

Inspected on `2026-12-06`:

- `models.dev` live API:
  - https://models.dev/api.json
  - https://models.dev/api.json?type=all
  - https://models.dev/models.json
  - https://models.dev/models.json?type=all
  - https://models.dev/catalog.json
  - https://models.dev/experimental/v2.0/index.json
  - https://models.dev/experimental/v2.0/index.json?include=openai-codex,openai-chatgpt,google-ai-plan
  - https://models.dev/experimental/v2.0/api.json
  - https://models.dev/experimental/v2.0/api.json?include=openai-codex,openai-chatgpt,google-ai-plan
  - https://models.dev/experimental/v2.0/providers/anthropic.json
  - https://models.dev/experimental/v2.0/providers/openai.json
  - https://models.dev/experimental/v2.0/providers/openrouter.json
  - https://models.dev/experimental/v2.0/providers/openai-codex.json
  - https://models.dev/experimental/v2.0/providers/openai-chatgpt.json
  - https://models.dev/experimental/v2.0/providers/google-ai-plan.json
  - https://models.dev/logos/anthropic.svg
  - https://models.dev/logos/labs/anthropic.svg
  - https://models.dev/logos/default.svg
- `anomalyco/models.dev` repository (`dev` branch, redirect verified from `https://github.com/sst/models.dev`):
  - https://github.com/anomalyco/models.dev
  - https://github.com/anomalyco/models.dev/blob/dev/README.md
  - https://github.com/anomalyco/models.dev/blob/dev/AGENTS.md
  - https://github.com/anomalyco/models.dev/blob/dev/LICENSE
  - https://github.com/anomalyco/models.dev/blob/dev/sync.md
  - https://github.com/anomalyco/models.dev/blob/dev/packages/core/src/schema.ts
  - https://github.com/anomalyco/models.dev/blob/dev/packages/core/src/schema-v2.ts
  - https://github.com/anomalyco/models.dev/blob/dev/packages/core/src/family.ts
  - https://github.com/anomalyco/models.dev/blob/dev/packages/core/src/filter.ts
  - https://github.com/anomalyco/models.dev/blob/dev/packages/core/src/generate.ts
  - https://github.com/anomalyco/models.dev/blob/dev/packages/core/src/generate-v2.ts
  - https://github.com/anomalyco/models.dev/blob/dev/packages/core/src/shards-v2.ts
  - https://github.com/anomalyco/models.dev/blob/dev/packages/core/src/provider-view.ts
  - https://github.com/anomalyco/models.dev/blob/dev/packages/core/src/logo.ts
  - https://github.com/anomalyco/models.dev/blob/dev/packages/core/src/sync/index.ts
  - https://github.com/anomalyco/models.dev/blob/dev/packages/core/src/sync/batch.ts
  - https://github.com/anomalyco/models.dev/blob/dev/packages/core/src/sync/inherit.ts
  - https://github.com/anomalyco/models.dev/blob/dev/packages/core/src/sync/auto-merge.ts
  - https://github.com/anomalyco/models.dev/blob/dev/packages/core/src/sync/providers/openrouter.ts
  - https://github.com/anomalyco/models.dev/blob/dev/packages/core/src/sync/providers/vercel.ts
  - https://github.com/anomalyco/models.dev/blob/dev/packages/core/src/sync/providers/huggingface.ts
  - https://github.com/anomalyco/models.dev/blob/dev/packages/function/src/worker.ts
  - https://github.com/anomalyco/models.dev/blob/dev/packages/web/src/server.ts
  - https://github.com/anomalyco/models.dev/blob/dev/packages/web/src/render.tsx
  - https://github.com/anomalyco/models.dev/blob/dev/packages/web/script/build.ts
  - https://github.com/anomalyco/models.dev/blob/dev/.github/workflows/sync-models.yml
  - https://github.com/anomalyco/models.dev/blob/dev/.github/workflows/publish-sdk.yml
  - https://github.com/anomalyco/models.dev/blob/dev/providers/openai-codex/provider.toml
  - https://github.com/anomalyco/models.dev/blob/dev/providers/openai-chatgpt/provider.toml
  - https://github.com/anomalyco/models.dev/blob/dev/providers/google-ai-plan/provider.toml
- npm `@opencode-ai/models` (`0.0.156`):
  - https://registry.npmjs.org/@opencode-ai/models
  - https://github.com/anomalyco/models.dev/blob/dev/packages/sdk/README.md
  - https://github.com/anomalyco/models.dev/blob/dev/packages/sdk/package.json
  - https://github.com/anomalyco/models.dev/blob/dev/packages/sdk/src/client.ts
  - https://github.com/anomalyco/models.dev/blob/dev/packages/sdk/src/types.ts
  - https://github.com/anomalyco/models.dev/blob/dev/packages/sdk/src/snapshot.d.ts
  - https://github.com/anomalyco/models.dev/blob/dev/packages/sdk/script/generate.ts
- OpenRouter:
  - https://openrouter.ai/api/v1/models
  - https://openrouter.ai/api/v1/models/anthropic/claude-opus-4.6/endpoints
  - https://openrouter.ai/api/v1/models/deepseek/deepseek-r1/endpoints
  - https://openrouter.ai/api/v1/models/qwen/qwen4-35b-a3b/endpoints
  - https://openrouter.ai/api/v1/models/openai/gpt-6.2-astra-pro/endpoints
  - https://openrouter.ai/docs/api/api-reference/models/list-all-models-and-their-properties
  - https://openrouter.ai/docs/api_reference/limits
  - https://openrouter.ai/terms
- Vercel AI Gateway:
  - https://ai-gateway.vercel.sh/v1/models
  - https://ai-gateway.vercel.sh/v1/models/anthropic/claude-opus-4.6/endpoints
  - https://vercel.com/docs/ai-gateway/sdks-and-apis/rest-api
  - https://vercel.com/docs/ai-gateway/models-and-providers/reasoning
  - https://vercel.com/docs/ai-gateway/models-and-providers/service-tiers
  - https://vercel.com/docs/ai-gateway/rate-limits
  - https://vercel.com/legal/terms
- Hugging Face:
  - https://huggingface.co/api/models/deepseek-ai/DeepSeek-R1
  - https://huggingface.co/api/models/Qwen/Qwen3-235B-A22B
  - https://huggingface.co/api/models/Qwen/Qwen3-235B-A22B-FP8
  - https://huggingface.co/api/models/Qwen/Qwen4-35B-A3B
  - https://huggingface.co/api/models/Qwen/Qwen4-35B-A3B?expand[]=inferenceProviderMapping&expand[]=baseModels
  - https://router.huggingface.co/v1/models
  - https://huggingface.co/docs/hub/api
  - https://huggingface.co/docs/hub/rate-limits
  - https://huggingface.co/terms-of-service

## Recommendation

1. **Use `models.dev` experimental v2 shards + `models.json?type=all` for primary sync; do not rely on `@opencode-ai/models` alone.**
   - Poll `https://models.dev/experimental/v2.0/index.json?include=openai-codex,openai-chatgpt,google-ai-plan` with `If-None-Match` (`ETag`). On `200`, fetch only `/experimental/v2.0/providers/{id}.json` shards whose `hash` changed (`16`-char SHA-256 prefix), and separately poll `https://models.dev/models.json?type=all` (`If-None-Match`) for lab-level `license`, `links`, `weights`, `benchmarks`, and canonical `<lab>/<model>` records.
   - Because `@opencode-ai/models` (`0.0.156`) only wraps v1 endpoints and its bundled `snapshot` omits `v2_only` models and the three subscription providers, use `@opencode-ai/models/snapshot` only as an offline seed fallback for standard non-subscription models (or maintain a thin v2 client/snapshot inside 876 Projects).
2. **Resolve API-equivalent cost for subscription providers through `canonical_id`.**
   - `openai-codex`, `openai-chatgpt`, and `google-ai-plan` all publish `cost` prices of `0` in `models.dev` v2, while pointing `canonical_id` at the underlying lab model (e.g. `openai/gpt-6.2-sol`, `google/gemini-4-hydrogen`).
   - Store the `0` subscription route rate for actual billed spend, and resolve `canonical_id` to the first-party API provider (`openai` / `google`) in `AiModelRoutePricing` to calculate API-equivalent cost for reports.
3. **Use OpenRouter `/api/v1/models` (unauthenticated) as the same-day fast lane.**
   - Fetch `https://openrouter.ai/api/v1/models` without an API key so account privacy/provider filters do not hide new models or `:batch` rows. Fetch `/endpoints` only when resolving per-host routes or checking whether a model has zero live shared endpoints (BYOK-only).
   - Map OpenRouter models to canonical records via `hugging_face_id` or normalized `canonical_slug` / `id`. Convert per-token decimal strings by multiplying by `1,000,000` (and `web_search` by `1,000` if tracking per-1k searches). Ignore `"-1"` sentinel prices, skip `~` rolling aliases as canonical `AiModel`s, and fold `:batch` entries into batch pricing rather than creating duplicate models.
   - Treat `https://ai-gateway.vercel.sh/v1/models` as an optional secondary fast lane when `reasoning_options` (`toggle`/`effort`/`budget_tokens`) or `service_tiers` matter before `models.dev` merges a PR, noting it lacks `canonical_id`, `hugging_face_id`, and `ETag`.
4. **Use Hugging Face `https://huggingface.co/api/models/{repo}` strictly for open-weight identity and lineage lookup.**
   - When an `AiModelObservation` reports an unknown Hugging Face repo ID (or quantized variant), query `/api/models/{repo}?expand[]=baseModels` (with `HF_TOKEN` and `If-None-Match`) to resolve `author`, `cardData.license`, `cardData.base_model` / `baseModels`, and `sha`. Do not expect pricing or reasoning controls from `/api/models/{repo}`; query `router.huggingface.co/v1/models` if HF router inference pricing is needed.
5. **Align `apps/api/prisma/schema/ai-catalog.prisma` with v2 pricing and family structures.**
   - `AiModelRoutePricing` currently has flat columns (`inputPerMillion`, `outputPerMillion`, `cachedInputPerMillion`, `cacheWritePerMillion`, `serviceTier`). Supporting `models.dev` v2's context `overrides` (`> 100k`, `> 200k`, `> 272k`), `1h` cache writes, `reasoning` output rates, `web_search` fees, `batch` / `region` / `service_tier` `multipliers`, and non-token `unit` pricing will require additional structured fields or pricing rows.
   - `models.dev` uses a flat `family` string (`claude-opus`, `gpt-codex`), so multi-level parent hierarchies (`Claude > Claude Opus > Claude Opus 5.5`) must be derived or maintained in 876 Projects rather than read directly from `models.dev`.

## Open questions

1. **Experimental v2 stability:** `/experimental/v2.0/` carries the `experimental` path prefix and `Open<ProviderV2>` explicitly allows new keys and enum values. Should 876 Projects treat v2 as canonical with defensive Zod parsing and v1 fallback, or pin a local fallback snapshot on schema mismatch?
2. **Logo trademark policy:** `models.dev` hosts `providers/*/logo.svg` and `labs/*/logo.svg` under an MIT code repository without a per-brand trademark license. Should 876 Projects mirror those SVGs into its own Storage or fetch/attribute them with trademark review?
3. **Extended pricing storage in `AiModelRoutePricing`:** Should context-band overrides, multi-TTL cache writes (`5m` vs `1h`), `batch` multipliers, and `web_search` fees live in a typed JSON pricing schedule column alongside the flat columns, or as normalized child rows?
4. **Vercel AI Gateway fast lane:** Given OpenRouter's `~6h` `models.dev` sync cadence and lack of `ETag` on both OpenRouter and Vercel, is OpenRouter alone sufficient as the same-day fast lane or should Vercel AI Gateway (`/v1/models`) also be ingested for earlier `reasoning_options` and `service_tiers` coverage?
5. **Family hierarchy source of truth:** Since none of the four public sources publish parent-child model family trees (only flat `family` slugs in `models.dev`), how should parent families (e.g. `Claude -> Claude Opus`) be seeded and maintained when `models.dev` introduces new `family` enum values?
