# Write the Core, Invoice, CRM and Work references

Issue: PROJ-970 · Plan: Developer documentation publications and source discovery, Phase 15 · Worker: Gemini Neon xhigh (one Run per service)
Decisions: D10

## Objective

876 Core, Invoice, CRM and Work each have API, SDK and error references with coverage shown.

## Where you work

Read-only in the 876 monorepo. Write through `docs.write` into `CORE`, `INV`, `CRM` and `WORK`. Do not commit.

## Current state

- Invoice: `apps/invoice/src/lib/api/resource-operations.json` lists resource operations; `packages/invoice/src/session/index.ts` is the session client.
- CRM: SDK in `packages/crm/src/` (`support-client.ts`, `support-types.ts`, `resources/`), API modules in `apps/crm-api/src/modules/`. The CRM Requests docs report holds 17 authored units that were never saved; reuse them after checking against current source.
- Core and Work: locate API and SDK packages with `docs.init`.

## Steps

1. `docs.init` on the monorepo for each project; record counts.
2. Seed Invoice coverage from `resource-operations.json`.
3. Two SDK references for CRM (Support and Management) if discovery finds two SDKs.
4. Same writing order and rules as Phase 14. Frozen applications are not documented.

## Verification

Coverage per publication in the report; spot checks by the orchestrator.

## Report

Write `plans/documentation-publications/reports/15-core-invoice-crm-work-references.md` with Summary, Changes, Changed files, Verification (commands and results), Deviations and Known limitations.
