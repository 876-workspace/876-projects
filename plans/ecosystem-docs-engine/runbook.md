# Runbook

Orchestrator: Claude (hz-main), session agex_2e0825dba88445e4a8007cf30a601faa (agex_9659ce2d… and agex_83382fa5… were wrongly ended by workers' end hooks; defect 1r-2; workers still attach to agex_9659 through the pid ancestry), Run imprun_4c1975583ab9458492f3debee8bace18, Issue PROJ-250.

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
| 0b | impbrf_d551db53… | agy3-argon | agex_2717c016… | accepted | 9c96cf21 |
| 1 | impbrf_281df528… | wording: orchestrator; wiring: agy3 Neon xhigh | direct agy | wording done; wiring running | |
| 1r | impbrf_565694ee… | agy1-hydrogen | agex_925cf68e… | running | |
| 2 | impbrf_612b3147… | agy3 Neon xhigh (whole phase) → agy3/claude2 Sonnet reviews ×3, Neon fixes ×3 | direct agy (PROJ-265) | accepted | a585b1c4 |
| 3a | impbrf_c9407d5e… | agy2 Neon xhigh (chunk) → agy2 Sonnet review, Neon fix | direct agy (PROJ-265) | accepted (F03 mcp registration, SDK archivedAt types, software.repository filter open) | bbd0cffb |
| 3b | impbrf_d4570afb… | agy2 Neon xhigh → agy3 Sonnet review, Neon fix | direct agy (PROJ-265) | accepted | (next commit) |
| 4 | briefs/04-reader.md | agy1 Opus (quota out) → agy1 Neon xhigh → agy2 Sonnet review, Neon fix | direct agy | accepted (browser check in Phase 8) | f72b83f5 |
| 5 | briefs/05a, 05b | 5a agy1 Neon → agy3 Sonnet review, Neon fix; 5b agy1 Neon | direct agy | 5a accepted (a585b1c4); 5b running | |
| 6 | | | | pending | |
| 7 | | | | pending | |
| 8 | | | | pending | |
| 9 | | | | pending | |

## Incidents

- 2026-11-18 17:10-17:40: no worker could launch. (1) Production machine enrollment returned 500 since the 2026-11-17 deploy (`pg_advisory_xact_lock` via `$queryRaw`). Fixed in 876-projects #140, re-pinned in 876 #970, API hotfix deployed (owner-approved) as dpl_6trAUoBFADnEvzxivsRRacZt9rAB. (2) The CLI waited 2 s for `delegation.start`; fixed in #141 (120 s), `agent-tools:build` rebuilt on hz-main. foxy-boxy needs `git pull` and `pnpm agent-tools:build` in its 876-projects checkout before use.
- 17:45-17:55: more defects, all tracked: MCP `fields` returned {} on single-record reads and agy4 model check used the default account (both fixed, #142); failed launches hold slots, a child crash ended the orchestrator session, session start needs a project and opens a second Run, 80 KB session updates, parent filter empty, daemon stop leaves the process, observer spam, outbox drop, doctor ancestry (Brief 1r). Cursor and Grok MCP installed with `eight76 setup`.
- 18:05-18:15: #143 (failed launches close their Execution) merged, re-pinned in 876 #971 with SDK artifact 1c6fe0f07b813c8b, API deployed (876-projects-gr466mkwe). Claude profiles need full model ids (`claude-sonnet-5-5`); alias rejection is repair 14.
- 18:15-18:25: #144 (Grok MCP name, MCP delegate.start timeout) merged. Orchestrator session ended a second time when a worker exited (defect 2, evidence in 01r brief); now agex_2e0825db…. foxy-boxy: main a438c3f4, agent-tools rebuilt, daemon restarted, `eight76 setup` all, doctor clean, profiles agy4-sonnet / agy1-hydrogen / claude-sonnet / claude2-sonnet added.
- Launcher profiles added on hz-main: `agy4-sonnet` (claude-sonnet-4-6, HOME=/root/agy4-home), `agy1-hydrogen` (gemini-4-hydrogen-xhigh).

## Handoff (2026-11-18 18:58, orchestrator Claude on hz-main)

State:
- Merged to 876-projects main and deployed (API 876-projects-bvksup17s): #140 enrollment, #141 delegate timeout, #142 fields/agy account model check, #143 ended launches close, #144 Grok MCP name + MCP delegate timeout, #145 no default worker cap (20), #146 Brief 1r items 1-9. 876 monorepo re-pins #970 and #971 merged; **#972 open (pins e7c0c64d) - owner must merge** (auto-merge was blocked).
- hz-main agent tools rebuilt from this branch; daemon restarted 18:53. foxy-boxy on main a438c3f4 (needs `git pull && pnpm agent-tools:build` again for #145/#146).
- Accepted: 0a spec (`research/docs-engine-spec.md`), 0b inventory (`research/inventory.md`), Phase 1 wording (charter block in both AGENTS.md, planning skill, planning-folder guidance), 1r items 1-9.
- Uncommitted in the tree, unreviewed: Phase 2 partial (agy4 attempt: `apps/api/prisma/schema/delivery.prisma`, migration `20261118180000_run_cleanup_receipt`, `http/errors.ts`, `delivery.plan-import.ts`, `delivery.repository.ts`) and Phase 3a partial (crashed: `modules/docs/docs.archive*.ts`, docs controller/routes/schemas, `docs.prisma`, migration `20261118182000_docs_page_archive`). Other sessions' files: `plans/mcp-tool-surface/**`, `scripts/agent-tools/fleet-reap.sh` - never commit.

Blocker: workers launched from the old orchestrator conversation end `startup_failed` (observer registration refused: authorization / "runtime session binding is invalid"), because that conversation's hook presence is tied to ended session agex_9659 and MCP-started sessions have no heartbeat or matching harness binding. Brief 1r items 10-15 (presence for MCP-started sessions, children view, task updates, field-named errors, model aliases, delegate error output) are not done.

Resume in a FRESH orchestrator session (hooks give it correct presence):
1. Check presence (`projects_context`), record the owner's authorization if missing.
2. Launch Brief 1r-2 (items 10-15 of `briefs/01r-876-repairs.md`) on agy1-hydrogen.
3. Relaunch Phase 2 (Brief `ede-02-run-finalize-r2`, claude2-sonnet) and 3a (agy2-argon) on the same Briefs with the partial edits; then 3b, Phase 1 wiring (Brief `ede-01-ecosystem-policy-wiring`), Phases 4-9 per the table above.
4. Open question for the owner: `delegation.maxDepth` default 2 (fallback 5) came from the same unauthorized brief as the worker cap.

- 2026-11-18 20:10: #972 merged by orchestrator on owner instruction. Owner delegated the maxDepth choice: keep default 2 (orchestrator -> worker -> sub-worker); deeper nesting only burns usage. No code change.
- 2026-11-18 21:45: Brief 1r items 10-15 (agex_63f0f94f, agy1-hydrogen) accepted with orchestrator fixes: cross-Run delegation tokens (D09), Grok MCP name in registration/sync, hermetic MCP identity tests. Committed aa570e71 on this branch; merged to main as 876-projects #147 (e3819721). Monorepo re-pin 876 #973 open - owner must merge (merge blocked by permission check); then prebuilt API deploy per plans/preferences-and-planning-records/briefs/final-hosted-fix-handoff.md (vercel.mjs build api, deploy --prebuilt --archive=tgz --scope efesto1). Not deployed yet.
- Phase 2 (agex_32878b15, lost) and 3a (agex_8deb21d6, exit 3) died: Argon weekly quota exhausted on agy2 and agy3 until 2026-11-25. Partial edits remain uncommitted in the tree. Defects filed as PROJ-251..258, 260, 261 (label dogfood).

- 2026-11-19 00:03: Neon trial (owner request). Phase 2 whole on agy3 Neon xhigh, 3a chunk on agy2 Neon xhigh; Opus orchestrator reviews critically; if quality is below Opus, Opus implements and Neon fixes with detailed fix Briefs. Baseline Gemini weekly used: agy2 7.2% (5h 0%), agy3 0.1% (5h 0.5%). agy4 profiles removed (account retired). Launched agy directly because delegate.start fails (PROJ-265). Reports go to reports/*-neon-report.md.

- 2026-11-19 ~02:30: Neon trial result. Neon xhigh writes complete, honest work; misses edge, safety and performance cases that one Sonnet review catches (two to three rounds on deletion-safety code). Cost: 3a chunk ~6% weekly / 19% of 5h Gemini; Phase 2 whole ~9% weekly / 29% of 5h. agy Opus is banned (owner rule); agy1-3 Claude quota is exhausted until ~2026-11-25, so reviews moved to claude2 Sonnet. agy4 retired.
