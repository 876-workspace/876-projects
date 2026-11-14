---
size: medium
dependsOn:
  - 03-depth-preference-and-rules
scopePaths:
  - sdk/src/preferences/catalog.ts
  - sdk/src/types.ts
  - sdk/src/run-finalization-snapshot.ts
  - sdk/src/docs-rules.ts
  - apps/api/src/modules/delivery/delivery.completion.ts
  - apps/api/src/modules/delivery/delivery.policy-snapshot.ts
  - apps/api/src/modules/delivery/delivery.service.ts
  - apps/api/src/modules/delivery/delivery.context-service.ts
  - apps/api/prisma/schema
  - apps/api/prisma/migrations
  - mcp/src
  - docs/architecture/projects-progressive-documentation.md
---

# Phase 5: Gate preference

Size: M. Worker: **Sonnet, effort medium** (data migration, completion behaviour). Depends on: Phase 3. Not split.

## Goal

One preference, `docs.gate`, decides whether open documentation requirements block a Run from completing successfully; it is off unless an organization turns it on; `docsTier1Gate` no longer exists. Proven by the delivery tests below and by the grep in "Verification".

## Confirm first (orchestrator, before launch)

- The preference group `docs` exists (Phase 14 added it with `docs.approval`; Phase 3 added `docs.depth`). Add `docs.gate` to it.

- Every occurrence: `grep -rn "docsTier1Gate" --include=*.ts --include=*.prisma --include=*.tsx --include=*.md . | grep -v node_modules | grep -v dist/`. Paste the list into this brief's Context. Known today: `sdk/src/types.ts` (lines ~4210, ~5293), `sdk/src/run-finalization-snapshot.ts` (line 45), `delivery.policy-snapshot.ts` (lines 19, 40, 63), `delivery.service.ts` (line 525), `delivery.completion.ts` (lines 202–212), `delivery.context-service.ts` (lines ~321, ~529).
- The policy table and column that store it, and the latest migration folder name. Give this brief the exact timestamp for its migration.
- How a preference row at organization scope is stored (table and columns), for the data migration.

## Context

- `apps/api/src/modules/delivery/delivery.completion.ts` lines 200–213: when `effective.docsTier1Gate === true` and `state.run.docsDebt?.tier1Unresolved` is not empty, the blocker `{ kind: 'docs-tier1-gate', ids }` is added. Failed, cancelled and interrupted Runs terminate regardless (`delivery.context-service.ts` filters that blocker out for them).
- `docsDebtOf` in `apps/api/src/modules/docs/docs.requirements.ts` (line 64) and `docsDebtForRun` in `docs.reconcile.ts` (line 199) produce the debt.
- `plans/progressive-documentation-standard/guidance/agent-text.md` §1 (`docs.gate`), §3 (first line of `docs_check`), §4 (`gateAll`).

## Decisions that apply

- **D08**: "`docs.gate`: `off` (default), `contracts`, `all`… `docsTier1Gate` is removed from the development policy, its schema, its snapshot and its tools… No alias remains… Failed, cancelled and interrupted Runs still terminate regardless of the gate."
- **D17**: 876 does not force a way of working. With the preference unset, nothing blocks.

## Contracts

- Preference `docs.gate` exactly as `guidance/agent-text.md` §1 states (default `off`).
- Completion blocker kinds: `docs-gate-contracts` replaces `docs-tier1-gate`; `docs-gate-all` is new.
- The Run's docs debt gains `behaviourUnresolved: string[]` beside `tier1Unresolved`: open behaviour-tier requirements with no recorded no-impact reason.
- `docs.gate` is added to the Run's preference snapshot keys, like `docs.depth`.

## Steps

1. Add the `docs.gate` preference.
2. Remove `docsTier1Gate` from every file listed under "Confirm first": schemas, the policy snapshot default and mapping, the service mapping, the development policy tool inputs and outputs. Replace each read with the Run's snapshotted `docs.gate`, falling back to the effective preference.
3. `delivery.completion.ts`: with `contracts` or `all`, add `docs-gate-contracts` when `tier1Unresolved` is not empty. With `all`, also add `docs-gate-all` when `behaviourUnresolved` is not empty. With `off`, add neither. Keep the existing rule that these blockers never stop a failed, cancelled or interrupted Run from terminating; update the two filters in `delivery.context-service.ts` to match both kinds.
4. Compute `behaviourUnresolved` in `docsDebtOf`.
5. Migration, in a new folder with the timestamp given: for each policy row where the gate column is true, upsert an organization-scope preference row `docs.gate = 'contracts'`; then drop the column. Rows where it is false need nothing. The statement must be safe to run twice.
6. `docs_check` text result: the first line becomes `Depth: {depth}. Gate: {gate}.` Add `gateAll` to `DOCS_MESSAGES`; it is the message of the `docs-gate-all` blocker.
7. `docs/architecture/projects-progressive-documentation.md`: in the tier table, replace "Blocks successful Run completion (Tier 1 gate, on by default)" with "Blocks successful Run completion when the organization sets `docs.gate` to `contracts` or `all`. Off by default."

## Tests

In the delivery completion tests:

- `docs.gate` unset, one open contract requirement: the Run completes.
- `contracts`, one open contract requirement: blocked by `docs-gate-contracts`.
- `contracts`, one open behaviour requirement only: completes.
- `all`, one open behaviour requirement with no no-impact reason: blocked by `docs-gate-all`; with a recorded no-impact reason: completes.
- `all`, a failed Run with open requirements: terminates.
- Migration test on the loopback database: a tenant with the old flag true resolves `docs.gate` to `contracts` afterwards; running the migration SQL again changes nothing.

## Verification

```bash
pnpm --filter @876/projects exec vitest run src/preferences
pnpm --filter @876/projects-api exec vitest run src/modules/delivery/delivery.completion.test.ts src/modules/docs
pnpm test:api:delivery-db
cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit
grep -rn "docsTier1Gate\|docs-tier1-gate" --include=*.ts --include=*.tsx --include=*.prisma . | grep -v node_modules | grep -v dist/ | grep -v prisma/migrations
```

The last command prints nothing. Do not apply the migration to any database other than the loopback test database; the orchestrator applies it (`runbook.md` §5).

## Report

`plans/progressive-documentation-standard/reports/05-gate-preference-report.md`. Include the migration SQL in full under "Contracts added or changed".
