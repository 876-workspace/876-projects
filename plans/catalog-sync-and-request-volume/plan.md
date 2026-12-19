# AI catalog sync and Projects request volume

Issues: PROJ-986, PROJ-987. Branch: `fix/catalog-sync-and-request-volume`. Related 876 plan: `plans/worker-cpu-and-typecheck` (CORE-118..120). Deploy: the orchestrator ships the Projects API and Cloud once after merge.

## Why

Cloudflare CPU is ~7,700 CPU-s/day; `876-projects-api` is 60% of it (56,617 requests, 4,535 CPU-s in 24 h). Separately, the hourly AI catalog sync has failed every run since the move to Workers, so new models (Gemini Helium) never appear.

## Phases

| Phase | Brief | Issue | Worker |
| --- | --- | --- | --- |
| Phase 1 | briefs/01-catalog-sync-on-workers.md | PROJ-986 | Codex Sol medium |
| Phase 2 | briefs/02-request-volume.md | PROJ-987 | Codex Sol medium |

| Phase 3 | briefs/03-stable-agent-order.md | PROJ-988 | claude3 Sonnet medium |
| Phase 4 | briefs/04-launch-models-from-catalog.md | PROJ-989 | Codex Sol medium |
| Phase 5 | briefs/05-database-load-per-request.md | PROJ-990 | Codex Sol medium |

Order: Phase 1, Phase 3 and Phase 5 run first; Phase 4 after Phase 1; Phase 2 after Phase 5.
