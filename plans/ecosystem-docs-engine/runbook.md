# Runbook

Orchestrator: Claude (hz-main), session agex_83382fa51dc9478e9f72871499b5d54e (first session agex_9659ce2d… was wrongly ended by 876; defect 1r-2), Run imprun_4c1975583ab9458492f3debee8bace18, Issue PROJ-250.

## Routes (D10, D11)
- Implementation: agy4 `claude-sonnet-4-6`, one worker at a time, full Brief per phase. When agy4 is depleted: claude / claude2 Sonnet medium, or Opus low.
- Research: agy `gemini-4-hydrogen-xhigh`, prompt starts with `/swarm`.
- Inventory, small backend chunks, docs writing: agy1-3 `gemini-4-argon-high`, one small Brief per chunk.
- Launch only with `eight76 delegate --brief <id> ...`. Workers never commit.

## Order
1. Now, in parallel: 0a (agy1 Hydrogen), 0b (agy3 Argon), 2 (agy4 Sonnet), 3a (agy2 Argon), 3b (after 3a, agy2 Argon).
2. Orchestrator writes Phase 1 wording while they run; Phase 1 wiring Brief to agy4 after Phase 2.
3. After 0a is accepted: Phase 4 then 5 then 6 (Claude routes, UI on Opus low).
4. Phase 7 (Gemini writers per application, code first), Phase 8, Phase 9, finalize.

## Review (every worker)
Execution Report → `git status`/`git diff` limited to Owns paths → rerun the Brief's proving commands → commit as orchestrator, or a fix Brief.

## Status

| Phase | Brief id | Route | Execution | Status | Commit |
|---|---|---|---|---|---|
| 0a | impbrf_371a9e66… | agy1-hydrogen | agex_e9503355… | accepted | 9c4f… (spec) |
| 0b | impbrf_d551db53… | agy3-argon | agex_2717c016… | running | |
| 1 | — | orchestrator (wording) | — | wording done, uncommitted; wiring Brief after Phase 2 | |
| 1r | impbrf_565694ee… | agy1-hydrogen | agex_925cf68e… | running | |
| 2 | impbrf_612b3147… | agy4-sonnet | agex_8f4d6526… | running | |
| 3a | impbrf_c9407d5e… | agy2-argon | | queued after 0a/0b | |
| 3b | impbrf_d4570afb… | agy2-argon | | after 3a | |
| 4 | | | | pending | |
| 5 | | | | pending | |
| 6 | | | | pending | |
| 7 | | | | pending | |
| 8 | | | | pending | |
| 9 | | | | pending | |

## Incidents

- 2026-11-18 17:10-17:40: no worker could launch. (1) Production machine enrollment returned 500 since the 2026-11-17 deploy (`pg_advisory_xact_lock` via `$queryRaw`). Fixed in 876-projects #140, re-pinned in 876 #970, API hotfix deployed (owner-approved) as dpl_6trAUoBFADnEvzxivsRRacZt9rAB. (2) The CLI waited 2 s for `delegation.start`; fixed in #141 (120 s), `agent-tools:build` rebuilt on hz-main. foxy-boxy needs `git pull` and `pnpm agent-tools:build` in its 876-projects checkout before use.
- 17:45-17:55: more defects, all tracked: MCP `fields` returned {} on single-record reads and agy4 model check used the default account (both fixed, #142); failed launches hold slots, a child crash ended the orchestrator session, session start needs a project and opens a second Run, 80 KB session updates, parent filter empty, daemon stop leaves the process, observer spam, outbox drop, doctor ancestry (Brief 1r). Cursor and Grok MCP installed with `eight76 setup`.
- Launcher profiles added on hz-main: `agy4-sonnet` (claude-sonnet-4-6, HOME=/root/agy4-home), `agy1-hydrogen` (gemini-4-hydrogen-xhigh).
