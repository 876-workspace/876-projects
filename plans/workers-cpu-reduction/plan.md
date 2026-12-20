# Cloudflare Workers CPU reduction

Goal: Cloudflare Workers CPU reduction (PROJ). Issues: PROJ-1078, PROJ-1079. Branches: `fix/workers-cpu-reduction` (876-projects), `fix/projects-module-grant-cache` (876). Deploy: once, after both merge (Projects API, then the 876 Workers that bundle the provider).

## Why

The account used ~38M CPU ms from 2026-12-18 to 2026-12-20 against 30M a month. With no agents working it still burns ~190 CPU-s per hour (~137M ms a month). Workers Observability for 2026-12-20 08:00–09:00 UTC (idle):

| Cost | Calls/h | CPU-s/h | Share |
| --- | --- | --- | --- |
| Daemon orphan check: `GET /delivery/agent-sessions?state=live&limit=200` | 118 | 62.5 | 51% |
| Core `GET /modules/entitlements` from the 876 provider's 60 s module grant cache | 65 | 26.1 | 21% |
| Other daemon polling (commands, heartbeat, fleet, agent configuration) | ~1,100 | ~30 | ~25% |

Both daemons also ran CLI build `8b3cb440a` (2026-12-14), without the request-volume work from PR #459. Any CLI build after PR #468 fails its machine heartbeat (`Invalid facts.runtimes`) because the live Projects API was deployed two minutes before #468, so the machine shows offline. That is why powerhouse was rolled back to `8b3cb440a`. Both daemons stay on `8b3cb440a` until the single deploy of current main, then move to the current build.

## Phases

| Phase | Brief | Issue | Worker |
| --- | --- | --- | --- |
| Phase 1 | briefs/01-daemon-orphan-check.md | PROJ-1078 | claude3 Sonnet medium (Codex at limit) |
| Phase 2 | briefs/02-module-grant-cache.md | PROJ-1079 | Codex DeepSeek flash |

The phases touch different repositories and run in parallel.

## Success measure

Idle hourly CPU at most half of ~190 CPU-s, measured with `workersInvocationsAdaptive` sum cpuTimeUs per hour after deploy.

## Out of scope

876-api startup (cold start) CPU; the next step if the target is missed.
