# Handoff

## Current state

2026-12-25 01:20 UTC. Two plans run at once: this one (PROJ-1271) and `reported-product-defects` (CORE-205) in the 876 repository, worktree `/root/wt/reported-product-defects` on hz-main. Nothing goes to main yet.

## Completed

| Work | Pull request | Into |
| --- | --- | --- |
| Phase 1, by Claude Duet | 595 | `feature/low-friction-agent-launches` |
| Phase 18 | 593 | `feature/low-friction-agent-launches` |
| Defects Phase 4, sign-in | 876 #2141 | `feature/reported-product-defects` |

## Active executions

- The service `duet-mover` on hz-main (`/root/duet-mover`, with `log` and `pending`) moves each stopped job to another account. Never to claude3.
- On powerhouse under `/root/wt`: `lfl-19`, `rpd-1`, `rpd-2` on claude2; `rpd-3`, `lfl-14` on Grok. Waiting in the mover: `lfl-15`, `rpd-5`, `lfl-16`.
- Claude Duet: Phases 2 to 12, one pull request each.

## Outstanding

- Phase 17 is finished in powerhouse `/root/wt/lfl-17`, not committed. Its types pass, and 3 of 224 CLI tests fail. Compare them with main, then commit, merge, and close pull requests 516, 526, 533, 534, 537 and 538 with a link.
- When a worker ends: read its report and `git diff --stat`, then the risky files; run its tests; commit on its branch; open a pull request into the integration branch and merge it. Close Issues only after `gh pr view` says MERGED.
- For a Duet pull request, merge main into the integration branch first, so its diff shows only its own changes. The API typecheck needs 8 GB.
- CORE-206: social sign-in callback without a `state` check. Not planned yet.
- Put powerhouse back to 8 workers: delete `~/.876/machine.json` there. The owner decides when the server `burst` is deleted.
