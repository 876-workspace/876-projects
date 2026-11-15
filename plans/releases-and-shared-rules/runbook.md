# Runbook: releases and shared rules

Operations only: who runs which brief on which model, order, lanes on both servers, launch, review, commit, status.
Design is in `plan.md`.

## 0. For the orchestrator taking over

You inherit a complete plan; nothing is implemented. Read in this order: this runbook, `plan.md` (§1–§11, §12a),
`decisions/` (D01–D19), `briefs/00-shared-rules.md`. Do not re-plan: every phase, later phase and split stage has a
brief. Before launching a brief, check its "Read first" and "Confirm first" points against the code as it is then and
correct the brief (not the worker's output) when the code moved.

**State on 2026-11-15**

| Item | State |
| --- | --- |
| Branch | `feature/releases-and-shared-rules` in the main tree `/root/projects/876-projects` (pushed). Monorepo work goes in a worktree `/root/projects/876-releases-wt` on `feat/releases-and-shared-rules` (not created yet). |
| Plan in 876 | Not imported: PROJ-193 (`eight76 plans import` fails on write). Phase 00b fixes it. Until then, Issues listed in §6 track the work. |
| 876 records | Goal "Versions, releases and shared rules" (`ms_e2cf82dc807a406b8f34e41a4a83063e`) in Projects Community (PROJ) with one Issue per main phase (PROJ-193 to PROJ-215, keys in §6); PROJ-216 tracks the later phases and split stages. Move PROJ-198 (monorepo Core work) to the Core Project after Phase 02. |
| User decisions already made | Everything v0 (`0.x.y` software, `0` formats); HTTP routes **stay `/v1/`**; Changesets; SDK/service Project rule (D10); production deploys only from tags; feature-review triage (D19). |
| Waiting on the user | Phase 11 provider settings; production steps of Phase 12 (first `0.1.0`); S0 mirror repositories; S3/S4; any npm publication (`--npm`); Efesto preference values (below). |
| Other agents | Another agent deployed recent Projects and Console updates on 2026-11-15. Check `git worktree list`, `ps` and `/root/bin/worker status` before each wave; never touch another agent's worktree or branch. |
| Gemini Carbon | Not reachable (OpenRouter credit). Use Gemini 4 Hydrogen xhigh for product reviews. |

**First moves, in order**
1. Phase 00b (import fix) → import this folder → record the Plan id in §6.
2. In parallel: Phase 01 (read-only audit), Phase 02 (Projects and entities, Sonnet low subagent), Phase 13 (rule drift,
   claudebox).
3. Release lane and rules lane as in §3.
4. After each main phase: check the later-phase triggers (`briefs/L00-later-phases.md`) and tell the user which became
   true.

**Efesto organization settings to propose to the user** (D17, D19): `releases.notes.approval = public`,
`releases.requireStandardsCheck = true`, `releases.adoptionIssues = open`, `releases.notes.lintMode = warn`,
`releases.readinessChecks = ["verification", "standards"]`, `releases.issueStateOnProduction` = the "Done" state key
(after Issues gain a separate "Merged" state if the user wants Linear's flow). Set them only after the user agrees.

**Rules that apply to you** (from the owner's standing instructions)
- Workers: launch through `/root/bin/worker run NAME CWD --report PATH -- CMD` as a background command; keep the
  `/root/bin/worker-watch` Monitor armed; on exit read the reason, report and diff, never the worker's log.
- Workers get only the shared rules and their brief path. You write every agent-facing text (it is all in `guidance/`
  already; add to it, never let workers invent it).
- Review each brief once, run its checks yourself, record checks as command → result → observed / not-run /
  could-not-run-here, write `## Orchestrator review` in the report, commit by explicit paths with a conventional
  message, **no AI attribution lines**, no Issue keys in commit or PR titles, push the feature branch (fast-forward
  only). Never push or merge `main`, deploy, or publish without the user's word. Open the PR when the work is done.
- Hosts: the main host cannot run `tsc` for web, API or SDK (memory); MCP typecheck is fine. claudebox
  (`ssh -o BatchMode=yes root@2.29.17.221`) is 2 vCPU / 3.7 GB: one worker, no API integration tests, clean up after
  each phase. Sync lanes through GitHub.
- Netlify production deploys cost 15 of 300 monthly credits each; plan deploy steps accordingly.
- New scope or findings become 876 Issues; comments are for discussion only.

## 1. Before anything launches

1. **The other agent.** On 2026-11-15 another agent was deploying recent Projects and Console updates (Community
   checkout on `fix/web-typecheck`, monorepo checkout on `fix/portal-author-config`, fleet worktrees). This run never
   works in `/root/projects/876-projects` or `/root/projects/876` checkouts, never touches their branches, and never
   deploys. Check with `git worktree list` and `ps` before each wave.
2. **Worktrees.**
   - Community: `/root/projects/876-projects-release-plan` (this plan). Implementation branch
     `feature/releases-and-shared-rules` from `origin/main` after the plan is committed.
   - Monorepo: `git -C /root/projects/876 worktree add /root/projects/876-releases-wt -b feat/releases-and-shared-rules origin/main`.
   - claudebox: `git fetch origin && git checkout -B lane-rules origin/feature/releases-and-shared-rules` in
     `/root/projects/876-projects`.
3. **Import.** Upload plan, decisions and briefs to 876 Projects (`eight76 plans import plans/releases-and-shared-rules`
   into PROJ; blocked by PROJ-193 on 2026-11-15), create one Issue per phase with acceptance criteria, Goal "Versions,
   releases and shared rules", and one Issue per deferred idea in D19 with its "brings it back" condition.
4. **Waits.**
   - Phase 11 and the deploy steps of 12 wait until the other agent's deploys are finished **and** the user says go.

## 2. Workers and models

Routing follows the standing order (memories of 2026-11-14). If accounts or limits changed, the current order wins and
this table is updated first.

| Who | Harness / account | Model / effort | Takes |
| --- | --- | --- | --- |
| Backend implementer | Codex | `gpt-6.1-sol`, high | 03b, 04, 06a, 06b, 06d, 06c, 07, 10, 14a, 15, 18 (API), 19 (API) |
| General implementer | `agy2`, `agy3` (alternate, exhaust first), then `agy` | `gemini-4-argon-high` | 01, 03a, 09, 13, 16, 17 |
| UI implementer | `agy` | `claude-sonnet-5-5-medium` (Sonnet high if the user's 2026-11-14 UI rule is in force and quota allows) | 08, 14b, 18 (UI), 19 (page) |
| Data setup | Claude Code subagent (Agent tool) | `sonnet`, effort low (user's choice) | 02 |
| Fixer | `agy` `claude-sonnet-5-5-low`, else Claude Code subagent `sonnet` low; Hydrogen chunks: Sonnet high | | every fix pass |
| Orchestrator | this Claude Code session | Opus 5.5 high | all `guidance/` text, every review, git, migrations, deploy steps of 11 and 12, decisions in 13 |

Launch every worker through `/root/bin/worker run NAME CWD --report PATH -- CMD…` as a `run_in_background` Bash call,
remote as `ssh -n claudebox '/root/bin/worker run …'`. Keep the `worker-watch` Monitor armed. End every `codex exec`
with `< /dev/null`.

## 3. Order and lanes

```
Now (no deploy, no config):   01 (main host, read-only)   02 (subagent, 876 data)   13 (claudebox, read-only)
Release lane (main host):     03a ─▶ 03b ─▶ 06a ─▶ 06b ─▶ 06d ─▶ 06c ─▶ { 07 , 08 , 09 , 10 } ─▶ { 18 , 19 }
Monorepo lane (main host):    04  (after 01)
Rules lane (claudebox):       13 ─▶ 14a ─▶ 14b ─▶ 15
After other agent + go:       11 ─▶ 12 ─▶ 16 ─▶ 17
```

| Pair | Parallel? | Why |
| --- | --- | --- |
| 01, 02, 13 | Yes | Read-only, data-only, read-only |
| 03a ∥ 04 | Yes | Different repositories |
| 03b ∥ 14a | Yes | Delivery module vs guidance module |
| 06a ∥ 14a | Yes | Release module vs guidance module; both add a Prisma migration: **06a's migration is generated first**, 14a has none (JSON field) |
| 07 ∥ 08 ∥ 10 | Two at most on this host | 07 is CLI, 08 is web, 10 is API+MCP; 08 and 10 both touch `sdk/src/types` — 10 waits for 08's SDK types if both change them |
| 15 ∥ 07 | No | Both edit `cli/src/cli.ts`; 15 waits |

Host limits: at most two workers on the main host, one on claudebox; API integration tests run on the main host only;
no `tsc` for web/API/SDK on this host (only MCP fits).

## 4. Launch prompts

Workers read only the shared rules and their brief.

```
Read plans/releases-and-shared-rules/briefs/00-shared-rules.md, then plans/releases-and-shared-rules/briefs/<brief>.md,
and do exactly what the brief says. Write your report to plans/releases-and-shared-rules/reports/<brief stem>-report.md.
Do not commit, push or deploy.
```

Codex: `codex exec -m gpt-6.1-sol -c model_reasoning_effort=high -s workspace-write "<prompt>" < /dev/null`
agy: `HOME=/root/agy2-home agy --dangerously-skip-permissions --model gemini-4-argon-high -p "<prompt>"`
Subagent (02): Agent tool, `model: sonnet`, `effort: low`, prompt = the brief path and the report path only.

## 5. Review, commit, push

1. On exit: read the reason, the report and the diff. Never the worker's log.
2. Run the brief's checks yourself; record each as command, result, observed / not-run / could-not-run-here.
3. Findings → a fix pass on the fixer model with the findings list appended to the brief prompt.
4. Write `## Orchestrator review` at the end of the report.
5. Commit by explicit paths, conventional message, no AI attribution, no Issue keys. Push the feature branch
   (fast-forward only). claudebox lanes are fetched and cherry-picked after review.
6. Update §6 and the phase Issue (`issue_update`), and the execution report.
7. Clean up both hosts after each phase (`.next`, `pnpm store prune`, finished worktrees, lane branches); `df -h /`
   on claudebox before each launch.

## 6. Status

| Phase | Brief | Worker | State | Report | Commit | Issue |
| --- | --- | --- | --- | --- | --- | --- |
| 00 | guidance/ | orchestrator | done 2026-11-15 | — | (plan commit) | — |
| 00b | 00b-import-fix | Codex Sol high | not started (PROJ-193) | | | PROJ-193 |
| 01 | 01-baseline-audit | Argon high | not started | | | PROJ-194 |
| 02 | 02-projects-and-units | Sonnet low subagent | not started | | | PROJ-195 |
| 03a | 03a-v0-names-and-client-version | Argon high | not started | | | PROJ-196 |
| 03b | 03b-one-tracking-policy | Codex Sol high | not started | | | PROJ-197 |
| 04 | 04-monorepo-v0 | Codex Sol high | not started | | | PROJ-198 |
| 06a | 06a-release-schema-and-service | Codex Sol high | not started | | | PROJ-199 |
| 06b | 06b-release-api-and-sdk | Codex Sol high | not started | | | PROJ-200 |
| 06d | 06d-release-intelligence | Codex Sol high | not started | | | PROJ-201 |
| 06c | 06c-release-mcp | Codex Sol high | not started | | | PROJ-202 |
| 07 | 07-release-cli | Codex Sol high | not started | | | PROJ-203 |
| 08 | 08-release-views | agy Sonnet | not started | | | PROJ-204 |
| 09 | 09-changesets | Argon high | not started | | | PROJ-205 |
| 10 | 10-release-notes | Codex Sol high | not started | | | PROJ-206 |
| 11 | 11-deploy-control | orchestrator + Argon | waiting for other agent | | | PROJ-207 |
| 12 | 12-pilot | orchestrator | waiting | | | PROJ-208 |
| 13 | 13-rule-drift | Argon high + orchestrator | not started | | | PROJ-209 |
| 14a | 14a-applicability | Codex Sol high | not started | | | PROJ-210 |
| 14b | 14b-shared-rules-page | agy Sonnet | not started | | | PROJ-210 |
| 15 | 15-guidance-sync | Codex Sol high | not started | | | PROJ-211 |
| 16 | 16-cloud | Argon high | waiting | | | PROJ-212 |
| 17 | 17-split-readiness | Argon high | waiting | | | PROJ-213 |
| 18 | 18-delivery-insights | Codex + agy Sonnet | waiting | | | PROJ-214 |
| 19 | 19-feeds-and-public-changelog | Codex + agy Sonnet | waiting | | | PROJ-215 |
| 90 | 90-feature-review | Gemini 4 Hydrogen xhigh (agy2) | done 2026-11-15; triaged in D19 | reports/90-feature-review-report.md | | — |
| L01–L19 | L00-later-phases (index) | per index | waiting for triggers | | | PROJ-216 |
| S0–S4 | S00-split-stages (index) | per index | waiting for the user | | | PROJ-216 |
