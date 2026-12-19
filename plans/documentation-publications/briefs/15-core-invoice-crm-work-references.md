# Write the Core, Invoice, CRM and Work references

Issue: PROJ-970 · Plan: Developer documentation publications and source discovery, Phase 15 · Worker: Claude Duet (Opus 5.5)
Decisions: D10, D11

## Objective

876 Core, Invoice, CRM and Work each get API, SDK and error references, written from source as `docs.write` unit files that the orchestrator publishes.

## Where you work

Repository `raheemja/876-projects`. Create branch `docs/core-invoice-crm-work-references` from `origin/docs/projects-storage-billing-references`. Commit, push and open one pull request into `feature/documentation-publications`. Follow the Duet working rules in `plans/documentation-publications/runbook.md`. Read the 876 monorepo from a clone of `https://github.com/876-workspace/876.git`. You have no 876 Projects access; write files only.

## Current state

- Invoice: `apps/invoice/src/lib/api/resource-operations.json` lists resource operations; `apps/invoice/src/lib/api/resource-proxy.ts` proxies them; `packages/invoice/src/session/index.ts` is the session client.
- CRM: SDK in `packages/crm/src/` (`support-client.ts`, `support-types.ts`, `resources/`), API modules in `apps/crm-api/src/modules/`. `plans/crm-requests-completion/reports/06-documentation-report.md` in the monorepo describes 17 units written earlier and never saved; reuse what still matches current source.
- Core and Work: find their API apps and SDK packages with `pnpm docs:discover`.
- Unit format, templates and the validator script are as in Phase 14.

## Steps

1. Run `pnpm docs:discover` for each project's API and SDK; commit the JSON under `plans/documentation-publications/discovery/`.
2. Seed Invoice coverage from `resource-operations.json`: every listed operation is an endpoint unit.
3. CRM gets one SDK reference per SDK package discovery finds (Support and Management if both exist).
4. Write unit batches under `plans/documentation-publications/docs-units/<CORE|INV|CRM|WORK>/`, same rules as Phase 14. Frozen applications (Shop, Events, Couriers, HR, Books, the standalone CRM frontend) are not documented.
5. Run the validator on every file.

## Verification

Validator passes. The report gives discovered versus written counts per project and kind, and every gap.

## Report

Write `plans/documentation-publications/reports/15-core-invoice-crm-work-references.md` with Summary, Changes, Changed files, Verification (commands and results), Deviations and Known limitations. Commit the report in its own `docs(plans):` commit.
