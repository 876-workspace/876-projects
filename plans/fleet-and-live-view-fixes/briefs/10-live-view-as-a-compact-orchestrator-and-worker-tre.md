# Live view as a compact orchestrator and worker tree

Issue: PROJ-1086. Base: `main`. Branch: `fix/proj-1086-live-view-as-a-compact-orchest`. Pull request into: `main`.

## Issue

Agents and the owner need the live view's exact data as JSON from the CLI and MCP; today it is only partly reachable.

Today projects_read session list returns too much (every Run step, attempt lists, milestones) and still misses what matters (harness, model, effort, machine, parent). The live view query returns a small tree instead.

## Shape
One row per running orchestrator, its running workers nested under it:
- Orchestrator: Execution id, Issue key, harness, model and reasoning effort (resolved through the AI catalog to display name and provider), account, machine, runtime (process, Rex, remote control), state, started at, last heartbeat.
- Worker: the same fields, plus parent id and Brief.
Example: 3 orchestrators with 2 workers each returns 3 rows, each with 2 children, nothing else. Ended sessions, attempts history and plan steps stay out; they belong to the Execution detail.

## Scopes
- Mine (default): my orchestrators and their workers, all fields.
- Team: every running agent in the organization. Members see who, which Issue, harness, catalog model and effort, state. Machine, account, pid and runtime detail only for admins or the owner of the machine and account.

## Surfaces
- API: the standard Projects list response and error shape.
- CLI: eight76 live [--team] [--machine <m>] [--json].
- MCP: one read (live view) returning the same rows, compact, with the same scope rules.
- The web live view renders from the same projection, so all surfaces agree.

Depends on PROJ-1080 (orchestrators recorded), PROJ-1089 (harness recorded) and PROJ-1085 (one Execution per agent).

## Rules
- Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.
- Read the code the Issue names before changing it. Find the existing owner before adding anything.
- Pre-launch: replace and delete old code; no compatibility aliases, no version fields.
- Add or update tests for every acceptance criterion you deliver. Run the scoped tests and the typecheck of every package you touch (`pnpm --filter <pkg> exec vitest run <files>`, `pnpm --filter <pkg> typecheck`) and `pnpm check:architecture`.
- One pull request per Issue, conventional commit title in sentence case with no Issue key in the title, body: Summary, Verification (exact commands and results), Known limitations, `Delivers PROJ-1086`. Draft until your checks pass.
- Write your report to `plans/fleet-and-live-view-fixes/reports/10-live-view-as-a-compact-orchestrator-and-worker-tre.md` on this plan branch: summary, changed files, checks with results, deviations, anything left undone.
- Anything you cannot finish: deliver what you can, state the rest under Known limitations and in the report, and move on.
