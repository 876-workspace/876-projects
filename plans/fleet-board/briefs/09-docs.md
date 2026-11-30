# Brief 09: documentation (plan Phase 7)

Work only in `/root/wt/plan-fleet-board` (branch `feature/fleet-board`), on top of the committed earlier phases. Read `AGENTS.md`, `plans/fleet-board/plan.md` (all of "The rule that governs every phase", Decisions, "Issue claims", "Taken from ChatGPT's second plan") and the reports of earlier briefs in `plans/fleet-board/reports/`. Search for the existing owner before adding behaviour; extend, never duplicate.

Constraints: no commits, pushes, deploys, applied migrations or MCP writes; additive migration files only. Checks one at a time through `eight76 heavy --class check`, typechecks with `NODE_OPTIONS=--max-old-space-size=4096` only when `free -m` shows at least 4.5 GB available (otherwise `--max-wait 30m`; another orchestrator shares hz-main); scoped vitest with `--maxWorkers=1`, never the full suite. Never delete, skip or loosen a test. No compatibility shims. No model turns, polling loops or new MCP tools.

Read the merged code of Briefs 02 to 08 first. Write Stripe-style pages, in plain words, for: how usage is collected and what is never collected (privacy); Issue claims, claim-or-create and the edit-time path check; the fleet board and admission; the orchestrator digest. Publish them to the owning project with the `docs.write` workflow only when the orchestrator says the code is merged; until then write drafts to `plans/fleet-board/docs-drafts/`. No repository docs folder.

Report: `plans/fleet-board/reports/09-docs-report.md` with what changed (file:line), the migration file if any, and every check with its real command and result.
