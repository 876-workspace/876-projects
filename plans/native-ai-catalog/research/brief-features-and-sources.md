# Research AI catalog features and public model data sources

Issue: PROJ-353 · Plan: Native AI catalog · Research, run in two parts

## Objective

876 Projects is adding a native AI catalog: AI developers, model families, models, providers, harnesses (coding agents such as Claude Code, Codex, Gemini CLI, Antigravity, OpenCode, Cursor) and subscription plans. Every agent execution in Projects will be tied to a canonical model and a reasoning effort, so organizations can see which models did their work, how well, and what it would have cost at API prices. The catalog is fed from models.dev (primary), OpenRouter and Hugging Face.

We want to know which features would make this catalog useful in a project-management and agent-orchestration product without turning it into an AI observability or benchmark site.

## Part A: features (worker 1)

Answer, with sources (URL and the date you read it):

1. Which products show AI model, token, cost or quota information alongside software work? Look at least at: T3 Code, ccusage, Cursor dashboard, GitHub Copilot usage metrics, Linear agents, Devin, Factory, Sourcegraph Amp, OpenRouter activity page, Vercel AI Gateway dashboard, LiteLLM admin UI, Helicone, Langfuse. For each: what model/usage/cost views exist, at what level (request, session, task, project, organization), and which ones users praise or complain about.
2. Which model attributes do those products show on a model card or picker (for example context window, price, reasoning levels, release date, deprecation, open weights, knowledge cutoff, modalities)? Which are shown by default and which only on detail?
3. How do they present "API-equivalent" or "estimated" cost for subscription users, and how do they label it?
4. How do they let a user choose reasoning effort or thinking budget, and how do they display it afterwards?
5. List up to 15 candidate "niceties" for 876 Projects, each with: what the user sees, which data it needs (catalog field or execution field), and an effort guess (small, medium, large). Mark each as "include now", "later" or "do not build", with one line why.

## Part B: data sources (worker 2)

Read the live endpoints and repositories below and report exactly what each provides. Fetch them; do not answer from memory.

- `https://models.dev/api.json`, `https://models.dev/models.json`, `https://models.dev/experimental/v2.0/index.json`, one provider file such as `https://models.dev/experimental/v2.0/providers/anthropic.json`, and the GitHub repository `anomalyco/models.dev` or `sst/models.dev` (whichever is current): `packages/core/src/schema.ts`, `schema-v2.ts`, `packages/core/src/sync/`, the README section on the API and the npm package `@opencode-ai/models`.
- `https://openrouter.ai/api/v1/models` and `https://openrouter.ai/api/v1/models/{author}/{slug}/endpoints` for one model.
- `https://ai-gateway.vercel.sh/v1/models`.
- `https://huggingface.co/api/models/{repo}` for one open-weight model.

For each source report:

1. Every top-level field per model and per provider, with an example value.
2. How a model's family, developer (lab) and canonical identity are expressed, and how a provider's offering points at the canonical model (`base_model`, `canonical_id`, `canonical_slug`, `hugging_face_id` and so on).
3. Pricing shape: base rates, cache read/write, context tiers, service-tier multipliers, batch.
4. Reasoning shape: toggle, effort list, budget, default.
5. Change detection: ETag, Last-Modified, per-provider hashes, rate limits, whether a key is needed.
6. Licence of the data and of the logos.
7. The subscription providers in models.dev v2 (`openai-codex`, `openai-chatgpt`, `google-ai-plan`): what they contain and how to request them.

## Constraints

- Research only. Do not change code. Do not commit.
- Write only the file named in Deliverables.
- Cite every claim with a URL. Say "not found" rather than guess.
- Keep private infrastructure, hostnames and account names out of the report.

## Deliverables

- Worker 1: `plans/native-ai-catalog/research/ai-catalog-features.md`
- Worker 2: `plans/native-ai-catalog/research/ai-catalog-data-sources.md`

Each uses the research report layout: Question, Findings, Sources, Recommendation, Open questions.
