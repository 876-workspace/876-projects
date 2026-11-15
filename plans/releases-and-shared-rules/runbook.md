# Runbook: releases and shared rules

Operations only: who runs which brief on which model, order, lanes on both servers, launch, review, commit, status.
Design is in `plan.md`.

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
   into PROJ), create one Issue per phase with acceptance criteria, Goal "Versions, releases and shared rules".
4. **Waits.**
   - Phases 05, 11 and the deploy steps of 12 wait until the other agent's deploys are finished **and** the user says go.
   - Phase 05 also waits for the window in plan §9 (Vercel return about 2026-11-29, or a new Netlify credit month).

## 2. Workers and models

Routing follows the standing order (memories of 2026-11-14). If accounts or limits changed, the current order wins and
this table is updated first.

| Who                 | Harness / account                                                                                   | Model / effort                                                                                         | Takes                                                                                           |
| ------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| Backend implementer | Codex                                                                                               | `gpt-6.1-sol`, high                                                                                    | 03b, 04, 06a, 06b, 06c, 07, 10, 14a, 15                                                         |
| General implementer | `agy2`, `agy3` (alternate, exhaust first), then `agy`                                               | `gemini-4-argon-high`                                                                                  | 01, 03a, 09, 13, 16, 17                                                                         |
| UI implementer      | `agy`                                                                                               | `claude-sonnet-5-5-medium` (Sonnet high if the user's 2026-11-14 UI rule is in force and quota allows) | 08, 14b                                                                                         |
| Chunk implementer   | `agy`                                                                                               | Hydrogen, one chunk each                                                                               | 05 chunks                                                                                       |
| Data setup          | Claude Code subagent (Agent tool)                                                                   | `sonnet`, effort low (user's choice)                                                                   | 02                                                                                              |
| Fixer               | `agy` `claude-sonnet-5-5-low`, else Claude Code subagent `sonnet` low; Hydrogen chunks: Sonnet high |                                                                                                        | every fix pass                                                                                  |
| Orchestrator        | this Claude Code session                                                                            | Opus 5.5 high                                                                                          | all `guidance/` text, every review, git, migrations, deploy steps of 11 and 12, decisions in 13 |

Launch every worker through `/root/bin/worker run NAME CWD --report PATH -- CMD…` as a `run_in_background` Bash call,
remote as `ssh -n claudebox '/root/bin/worker run …'`. Keep the `worker-watch` Monitor armed. End every `codex exec`
with `< /dev/null`.

## 3. Order and lanes

```
Now (no deploy, no config):   01 (main host, read-only)   02 (subagent, 876 data)   13 (claudebox, read-only)
Release lane (main host):     03a ─▶ 03b ─▶ 06a ─▶ 06b ─▶ 06c ─▶ { 07 , 08 , 09 , 10 }
Monorepo lane (main host):    04  (after 01)
Rules lane (claudebox):       13 ─▶ 14a ─▶ 14b ─▶ 15
After other agent + go:       11 ─▶ 12 ─▶ 16 ─▶ 17
Window + go:                  05 (chunks across both hosts, then one deploy window)
```

| Pair         | Parallel?                | Why                                                                                                                               |
| ------------ | ------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| 01, 02, 13   | Yes                      | Read-only, data-only, read-only                                                                                                   |
| 03a ∥ 04     | Yes                      | Different repositories                                                                                                            |
| 03b ∥ 14a    | Yes                      | Delivery module vs guidance module                                                                                                |
| 06a ∥ 14a    | Yes                      | Release module vs guidance module; both add a Prisma migration: **06a's migration is generated first**, 14a has none (JSON field) |
| 07 ∥ 08 ∥ 10 | Two at most on this host | 07 is CLI, 08 is web, 10 is API+MCP; 08 and 10 both touch `sdk/src/types` — 10 waits for 08's SDK types if both change them       |
| 15 ∥ 07      | No                       | Both edit `cli/src/cli.ts`; 15 waits                                                                                              |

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

| Phase | Brief                           | Worker                    | State                   | Report | Commit        |
| ----- | ------------------------------- | ------------------------- | ----------------------- | ------ | ------------- |
| 00    | guidance/                       | orchestrator              | done 2026-11-15         | —      | (plan commit) |
| 01    | 01-baseline-audit               | Argon high                | not started             |        |               |
| 02    | 02-projects-and-units           | Sonnet low subagent       | not started             |        |               |
| 03a   | 03a-v0-names-and-client-version | Argon high                | not started             |        |               |
| 03b   | 03b-one-tracking-policy         | Codex Sol high            | not started             |        |               |
| 04    | 04-monorepo-v0                  | Codex Sol high            | not started             |        |               |
| 05    | 05-v0-http-cut (index)          | Hydrogen chunks           | waiting for window      |        |               |
| 06a   | 06a-release-schema-and-service  | Codex Sol high            | not started             |        |               |
| 06b   | 06b-release-api-and-sdk         | Codex Sol high            | not started             |        |               |
| 06c   | 06c-release-mcp                 | Codex Sol high            | not started             |        |               |
| 07    | 07-release-cli                  | Codex Sol high            | not started             |        |               |
| 08    | 08-release-views                | agy Sonnet                | not started             |        |               |
| 09    | 09-changesets                   | Argon high                | not started             |        |               |
| 10    | 10-release-notes                | Codex Sol high            | not started             |        |               |
| 11    | 11-deploy-control               | orchestrator + Argon      | waiting for other agent |        |               |
| 12    | 12-pilot                        | orchestrator              | waiting                 |        |               |
| 13    | 13-rule-drift                   | Argon high + orchestrator | not started             |        |               |
| 14a   | 14a-applicability               | Codex Sol high            | not started             |        |               |
| 14b   | 14b-shared-rules-page           | agy Sonnet                | not started             |        |               |
| 15    | 15-guidance-sync                | Codex Sol high            | not started             |        |               |
| 16    | 16-cloud                        | Argon high                | waiting                 |        |               |
| 17    | 17-split-readiness              | Argon high                | waiting                 |        |               |
