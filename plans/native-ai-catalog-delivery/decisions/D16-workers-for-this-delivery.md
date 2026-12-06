# Workers for this delivery

## Context

Owner, 2026-12-06: the paid subscriptions available are Codex (GPT Terra) and Antigravity pro accounts `agy2` and `agy3` (Gemini Neon); Claude Sonnet runs on `claude2` and `claude3`. `agy` and `agy4` are free accounts with Gemini Hydrogen, used for research and routine documentation. This plan was written by one orchestrator; another orchestrator runs it.

## Decision

| Phase | Worker | Why |
| --- | --- | --- |
| 1 Catalog schema for families, plans, prices and harness options | Codex `gpt-6.1-terra` high | Migration and Prisma relations |
| 2 models.dev sync | Codex `gpt-6.1-terra` high | Core data path, transactions, merge rules |
| 3 Observation matching, OpenRouter and effort in model names | Claude `claude-sonnet-5-5` high on claude2 | Resolver and backfill logic, many tests |
| 4 Harness-only seed and removal of the code catalog | Gemini `gemini-4-neon` high on agy3 | Mechanical refactor across many consumers |
| 5 Launch by account, model and effort | Codex `gpt-6.1-terra` high | CLI resolution core |
| 6 Profiles removed from the CLI, MCP and routing policy | Claude `claude-sonnet-5-5` high on claude3 | Many consumers, migration command |
| 7 List prices and API-equivalent cost | Codex `gpt-6.1-terra` high | Money calculations |
| 8 Shared and private AI plans | Claude `claude-sonnet-5-5` high on claude2 | Schema plus seed research |
| 9 Catalog search in the API, SDK, MCP and CLI | Gemini `gemini-4-neon` high on agy2 | Well-specified API work |
| 10 Catalog pages, model picker and hover card | Claude `claude-sonnet-5-5` high on claude2 | UI |
| 11 Brand icons from models.dev | Gemini `gemini-4-neon` high on agy3 | Script and asset work |
| 12 AI reports by family, effort and cost | Gemini `gemini-4-neon` xhigh on agy2 | Report queries and pages |
| 13 Catalog administration | Claude `claude-sonnet-5-5` high on claude3 | UI and admin flows |
| 14 Documentation | Gemini `gemini-4-neon` high on agy3, or `gemini-4-hydrogen` on agy or agy4 | Docs |

Launch command shape, once Phase 6 is merged: `eight76 delegate --brief <id> --model <model> --effort <effort> --account <account>`. Before that, the existing profiles work: `codex-terra-high`, `claude2-sonnet-high`, `claude3-sonnet-high`, `agy2-neon`, `agy3-neon`, `agy2-neon-xhigh`, `agy3-neon-xhigh`, `agy4-hydrogen`, `agy1-hydrogen`.

Fallback when a worker's account runs out: Codex phases go to Sonnet high on claude2 or claude3; Neon phases go to the other agy pro account, then Sonnet high. Never Opus. Never the main `claude` account. A worker out of quota writes a partial report; the phase continues from it with a continuation Brief (`NNa-...`), never by reusing the phase Brief.

## Rationale

Owner's available accounts, with the hardest and money-related work on Terra high, UI on Sonnet, and well-specified work on Neon.

## Consequences

At most two workers of this plan at once, on disjoint files (runbook).
