# Phase 00b: make the plan import work, then import this plan

**Worker:** Codex Sol high. **Branch:** `feature/releases-and-shared-rules`. Read `00-shared-rules.md` first. Issue
PROJ-193.

## Observed (2026-11-15)

`eight76 plans import plans/releases-and-shared-rules --project prj_bfa90a3524b5431a8a1afb3126ac59fa --dry-run` succeeds
("61 created … 0 conflicts"); without `--dry-run` it fails with `projects/invalid-request` ("The request could not be
processed."), even for a folder holding only this `plan.md` (46 KB). `--project PROJ` fails earlier with "Could not
resolve project PROJ" although `PROJ` is the key of that Project. Creating an Issue through MCP works.

## Do

1. Reproduce against a local API on the throwaway database (seed one organization and Project; import this folder).
2. Find which write returns `projects/invalid-request` among the real-write-only steps in
   `apps/api/src/modules/delivery/delivery.plan-import.ts`: `plansService.create` (~line 324), `issuesService.create`
   (~473), `deliveryService.createRun` (~487), phase, Brief, Decision and document creation. Likely suspects: a length
   limit on the plan body or a document body (`plan-phases.schemas.ts` caps `bodyMarkdown` and `objectiveMarkdown` at
   50,000), a title limit, or a field the parser fills that a create schema rejects. Fix the cause in the service (raise
   a limit only if the stored column allows it; otherwise split long bodies the way the parser already splits documents,
   or return `projects/plan-import-invalid` naming the file and field).
3. CLI: print `res.error.code` and any `details` the API returns, not only the message (`cli/src/plans.ts:349`).
4. CLI: `--project` resolves a key as well as an id (`resolveProjectIdHelper`); add a test with a key.
5. Test: a fixture folder with a plan body over 50,000 characters and a long table imports, or fails with a message that
   names the file and the limit.

## After merge (orchestrator)

Run the import of this folder into PROJ, then record the Plan id in `runbook.md` §6.
