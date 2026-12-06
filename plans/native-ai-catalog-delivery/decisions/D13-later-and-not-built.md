# What this delivery builds, what waits, and what is not built

## Context

The owner asked for a well-rounded feature without unnecessary parts. Research on comparable products is in `research/ai-catalog-features.md` (Gemini Hydrogen, 2026-12-06) and the data sources in `research/ai-catalog-data-sources.md`.

## Decision

Built now (Phases 1 to 14):

- Families as records; models.dev sync with snapshot; OpenRouter fast lane; Hugging Face lookup; automatic observation matching with backfill; effort inside model names.
- Launch by model and effort; profiles removed; routing policy by model.
- List prices with history; API-equivalent cost on executions, Runs, Issues, Goals and reports; fast-mode tier.
- Shared and private plans with included families.
- Catalog search (developer, family, model, capability filters, alias and effort parsing) in API, SDK, MCP and CLI.
- Catalog pages: models list, model page (specifications, prices by provider, harnesses, effort levels, organization usage), developer and family pages, harnesses list, plans list; model picker; model hover card wherever a model name shows.
- Brand icons from models.dev for developers and providers.
- Reports by developer, family tree, model, effort, harness, provider and cost; Run usage card; platform-wide AI metrics.
- Catalog administration: observations inbox, sync status and history, family overrides, manual model fields.
- From the features research: cost and token rollups over delegated child executions; "API-equivalent" and "excludes N unpriced" labels; cache hit rate and cache saving; "New" and "Deprecated" badges in the picker; requested-versus-ran effort on executions; a banner for models in use that are deprecated or retire within 30 days.

Later (each gets its own Issue when this delivery merges):

- Live token capture per harness beyond what the daemon's usage collector already sends (one Issue per harness: Claude Code, Codex, Antigravity, OpenCode).
- Context-window use in the live view.
- Subscription value per account (subscription price against API-equivalent usage).
- Service-tier multipliers (priority, flex, batch) from models.dev v2.
- Catalog change feed and notifications (new model from a followed developer, price change, deprecation of a model in use).
- Model comparison view.
- Splitting one session's usage across models it switched between, and a "switched model" marker on continued executions.
- Subscription quota and reset pace shown before launch (the fleet usage view already shows quota).
- Run cost outlier and runaway-loop warnings, and project budget alerts.
- Reasoning-token share and effort right-sizing hints (several harnesses fold reasoning tokens into output tokens, so the data is not reliable yet).

Not built:

- Benchmarks and leaderboards; model recommendations or automatic routing by observed quality.
- Hosting inference, proxying requests, or storing model weights.
- A hosted 876 catalog service for other installations (D18).
- Organization-private models and fine-tunes.
- Per-request traces, stored prompts and completions, evaluation datasets, and a model playground: these belong to observability tools, not to delivery tracking.

## Rationale

Every "now" item uses data the catalog or executions already hold. Every "later" item needs harness telemetry that does not exist yet, or a second source of data.

## Alternatives considered

- Build the comparison view and notifications now: useful, but they depend on the pages and sync history settling first.

## Consequences

Phase 14 (documentation) lists the later items, and the orchestrator creates their Issues at finalize.
