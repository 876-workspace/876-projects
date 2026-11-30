# Brief 05: machine ownership, collection lease and usage history (plan Phase 2)

Work only in `/root/wt/plan-fleet-board` (branch `feature/fleet-board`), on top of the committed earlier phases. Read `AGENTS.md`, `plans/fleet-board/plan.md` (all of "The rule that governs every phase", Decisions, "Issue claims", "Taken from ChatGPT's second plan") and the reports of earlier briefs in `plans/fleet-board/reports/`. Search for the existing owner before adding behaviour; extend, never duplicate.

Constraints: no commits, pushes, deploys, applied migrations or MCP writes; additive migration files only. Checks one at a time through `eight76 heavy --class check`, typechecks with `NODE_OPTIONS=--max-old-space-size=4096` only when `free -m` shows at least 4.5 GB available (otherwise `--max-wait 30m`; another orchestrator shares hz-main); scoped vitest with `--maxWorkers=1`, never the full suite. Never delete, skip or loosen a test. No compatibility shims. No model turns, polling loops or new MCP tools.

- Additive migration: `Machine.ownerUserId`, `Machine.visibility` (`private` default | `organization`); an append-only usage reading table written only on change (percent moves 1+ point, state changes, or reset moves), 90-day retention plus hourly aggregates kept 12 months via the existing job/cleanup mechanism; a collection lease per account (TTL 10 min) so one machine reads each account.
- Fix `AgentLimitSnapshot`'s unique key: nullable `scopeModel` lets Postgres keep duplicate account-wide rows; make the key correct (e.g. NULLS NOT DISTINCT or a non-null sentinel) and say how existing duplicates are merged (do not run it).
- Ingest: identical readings only refresh `observedAt`; an older reading never overwrites a newer one; idempotent duplicate delivery.
- Daemon: take the lease before reading an account; send heartbeat payloads only when changed.
- Reads enforce D02/D03 at the service boundary (private accounts and machines visible to their owner only; organization machines to members). Tests with two users in one organization: the second sees no private account, usage or machine.

Report: `plans/fleet-board/reports/05-ownership-history-report.md` with what changed (file:line), the migration file if any, and every check with its real command and result.
