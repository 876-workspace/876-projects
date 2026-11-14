---
brief: 10-monorepo-inputs
status: complete
result: Both monorepo input scripts, their tests, the pin bump and the README lines are in place and verified in the isolated clone.
worker:
  harness: claude
  account: claude2
  model: claude-sonnet-5-5
  effort: low
started: 2026-11-14T01:25:00Z
ended: 2026-11-14T01:35:00Z
attempt: 2
---

# Phase 10 report: Monorepo inputs

## Outcome

Complete. A previous worker left the work uncommitted in `/tmp/876-software-map-inputs` (branch `feat/projects-software-map-inputs`, base `f603997315b4`). I inspected it against the brief, formatted the four script files with Prettier, and ran the checks. Both scripts print JSON only, reject unknown arguments on stderr with exit 1, and use package entrypoints through `createRequire`. Nothing was committed or pushed.

## Changes

| Path (in `/tmp/876-software-map-inputs`) | Change |
| ---- | ------ |
| `scripts/projects-docs-modules.ts` | New. Table of app slug to container and catalog (876-invoice, 876-billing, 876-projects, 876-events, 876-couriers, 876-commerce). Invoice is Billing runtime modules plus manifest additions. |
| `scripts/projects-docs-statistics.ts` | New. Owners billing, platform, console. Maps scope, unit, columns and filters, source, and module (only when exactly one manifest lists it). |
| `scripts/projects-docs-modules.test.ts`, `scripts/projects-docs-statistics.test.ts` | New. 25 tests including local zod schemas for the payloads and a stdout-only JSON check. |
| `projects/pin.json`, `packages/projects-hosted/package.json` | Community commit `e94fc4ca03c778266bfd3ceffd49944950e05d80`; private version 0.0.1 to 0.0.2. |
| `apps/projects/README.md` | Four lines on running both scripts and passing output to `docs_init` and `docs_collect_reference`. |

Plan folder files (D03, D09, `guidance/definitions.md`, brief 10) were edited by the earlier worker; I did not change them.

## How it works now

Start at `scripts/projects-docs-modules.ts#projectsDocsModules` and `scripts/projects-docs-statistics.ts#projectsDocsStatistics`. Each resolves registries and catalogs from the owning package entrypoints, maps them to the generator input shapes, and the CLI guard at the bottom prints JSON or an error. Data scope, unit, columns and filters are translated per the brief's contract.

## Contracts added or changed

`projects-docs-modules.ts <app-slug>` prints `{ container, modules[{key,label,description}] }`. `projects-docs-statistics.ts <owner>` prints `{ metrics, reports }`. No package contract changed.

## Decisions taken and deviations

- Pin target is `e94fc4ca` (chosen by the earlier worker). Community HEAD is now `681f721e`, and the generator and docs work after `e94fc4ca` is not in the pin. The orchestrator should confirm or re-bump.
- CRM is omitted from the module table (its catalog is only exported through `@876/crm`, which loads clients).
- Tests must run with `NODE_OPTIONS="--import tsx"`. Without it, `createRequire` loads the source `.ts` natively and fails on extensionless imports (15 failures). This is the documented way to run them below.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `NODE_OPTIONS="--import tsx" pnpm exec vitest run scripts/projects-docs-modules.test.ts scripts/projects-docs-statistics.test.ts --maxWorkers=1` (CI=true, verify-deps off) | 2 files, 25 tests pass | observed |
| Same without the tsx loader | 15 failed, 10 passed (module resolution) | observed |
| `pnpm tsx scripts/projects-docs-modules.ts 876-invoice` | JSON; first entries invoices, quotes, payments, expenses | observed |
| `pnpm tsx scripts/projects-docs-statistics.ts billing` | JSON; net-sales, cash-received etc., module assigned | observed |
| `pnpm tsx scripts/projects-docs-statistics.ts nope` | stderr message, exit 1 | observed |
| `pnpm exec prettier --write` on the four scripts | formatted | observed |
| `pnpm exec eslint scripts/projects-docs-*.ts` | only an unrelated Next pages-directory warning | observed |
| `node --test scripts/check-projects-sdk-drift.test.mjs` | 14 pass | observed |
| `pnpm --filter @876/projects-hosted test` | 1571 tests pass; 2 suites fail loading `./generated/prisma/client.js` (Prisma client not generated in the clone) | observed (environmental failure) |
| `scripts/projects-source.mjs` pinned checkout plus frozen install | not run: needs GitHub network (DNS unavailable) and a full install | not run |

First lines of each output:

```
modules: { "container": "apps/invoice", "modules": [ { "key": "invoices", "label": "Invoices", "description": "Create, issue, and manage customer invoices." }, { "key": "quotes", ... }, { "key": "payments", ... }, { "key": "expenses", ... } ...
statistics: { "metrics": [ { "key": "net-sales", "owner": "billing", "category": "sales", "dataScope": "one organization", "unit": "money", "definition": "Sales from finalized invoices and paid sales receipts, less issued credit notes.", "source": "packages/billing/src/metrics/registry.ts", "module": "invoices" }, { "key": "cash-received", ... "unit": "money" ...
```

(The first twenty lines of each pretty-printed output matched these entries; `pnpm install` was not run, so `pnpm` needed `CI=true` and `npm_config_verify_deps_before_run=false` to avoid a purge prompt.)

## Out-of-scope edits

none

## Not done

- Pinned checkout and frozen-install build check (network).
- `@876/projects-hosted` full suite not green here because the Prisma client is not generated.
- CRM module catalog.

## Notes for the orchestrator

- Decide whether the pin should advance past `e94fc4ca` to current Community HEAD.
- Changes in `/tmp/876-software-map-inputs` are uncommitted; the orchestrator owns commit and push.

## Orchestrator review

Scripts and tests observed passing by the worker (25 script tests with NODE_OPTIONS=--import tsx, 14 drift tests). Pin target `e94fc4ca` is provisional: re-bump to the merge commit of the Community pull request, then commit the monorepo branch feat/projects-software-map-inputs (clone /tmp/876-software-map-inputs, uncommitted, not pushed). Not run: pin build check (no GitHub DNS), hosted Prisma suites.
