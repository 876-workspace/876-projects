# Runbook

Branch: `plan/rex-execution-runtime` on 876-workspace/876-projects. Code phases branch from `main` of the canonical repository (raheemja/876-projects) as their Brief says and open their own pull requests. Checks run on powerhouse.
Before each launch: read the usage with its age (`eight76 usage`), `eight76 fleet board`, `fleet-reap`. Do not ask the owner which worker to use: pick from fresh readings (Codex Sol, then Gemini Neon, then Claude Sonnet high on claude3 or claude2). Claude Duet can take a whole phase from GitHub.

| Phase | Brief | Issue | Worker | Starts after | Status |
| --- | --- | --- | --- | --- | --- |
| Phase 1 | 01-rex-behaviour-trial | PROJ-991 | claude3 Sonnet high, powerhouse | now | running since 18:06 UTC 2026-12-19 (agex_01a28f7ab70b75e9b68db5ecc6c2c771) |
| Phase 2 | 02-rex-runtime-source | PROJ-992 | claude3 Sonnet high (owner, 2026-12-19) | now | launch failed twice offline (PROJ-1005, PROJ-1006); retry when the API is steady |
| Phase 3 | 03-read-only-rex-observer | PROJ-993 | Codex Sol high | Phase 2; PROJ-989 merged | waiting |
| Phase 4 | 04-workers-in-rex-blocks | PROJ-994 | Codex Sol high | Phases 1, 3; PROJ-999 | waiting |
| Phase 5 | 05-rex-worker-recovery | PROJ-995 | Codex Sol high | Phase 4 | waiting; D07 open |
| Phase 6 | 06-rex-on-our-fleet | PROJ-996 | orchestrator | Phase 5 | waiting |
| Phase 7 | 07-live-view-process-and-activity | PROJ-997 | Codex Sol medium; owner for design | Phase 4; PROJ-902; PROJ-822 | waiting |
| Phase 9 | 09-orchestrator-usage-and-fleet-context | PROJ-1002 | Codex Sol medium | Phase 3 | waiting |
| Phase 10 | 10-remove-launcher-process-code | PROJ-1003 | Codex Sol medium | Phase 6 decision | waiting |
| Phase 8 | 08-rex-runtime-documentation | PROJ-998 | Gemini Hydrogen or free model | Phase 10 | waiting |

## Machines

| Machine | Rex | Notes |
| --- | --- | --- |
| powerhouse | 1.0.1, `rex.socket` user service, lingering | installed 2026-12-19 |
| hz-main | 1.0.1, `rex.socket` user service, lingering | installed 2026-12-19; `rex server install` needs `XDG_RUNTIME_DIR=/run/user/0 DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/0/bus` from a non-login shell |

## Related Issues outside the plan's phases

| Issue | Relation |
| --- | --- |
| PROJ-999 | Before Phase 4 |
| PROJ-1004 usage readers fail silently | Phase 9 depends on honest readings |
| PROJ-1005 delegate launches offline workers without full access | Removed by Phases 3 and 10; fix sooner if cheap |
| PROJ-1006 API fails signed-in requests while health passes | Production outage, 2026-12-19 |
| PROJ-989, PROJ-976 | Become recipe checks in Phase 3 |
| PROJ-109, PROJ-112 | Read by Phase 5; closed by Phase 10 if obsolete |
| PROJ-1000, PROJ-1001 | Found while planning; independent |
