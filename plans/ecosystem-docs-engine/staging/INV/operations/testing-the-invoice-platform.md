---
title: Testing the Invoice platform runbook
summary: Workspace test commands, Playwright smoke boundaries, architecture guard checks, and memory-constrained execution tips for the 876 Invoice platform.
layer: operations
kind: runbook
sources:
  - package.json
  - apps/invoice/package.json
  - apps/billing-api/package.json
replaces:
  - /root/projects/876/docs/testing.md
---

# Testing the Invoice platform runbook

**Owner:** 876 Invoice & Platform (`apps/invoice`, `apps/billing-api`, root `package.json`)

Every retained workspace in the `876` monorepo owns its local scripts and runs via **pnpm**. Business behavior is verified at its owning service rather than duplicated into product BFF tests.

## Trigger and deployment

Run targeted package tests during development and the full verification suite before merging changes:

{% code language="bash" title="Core workspace test and verification commands" %}
```bash
pnpm test
pnpm typecheck
pnpm lint
pnpm boundaries
pnpm test:smoke
pnpm build
```
{% /code %}

For a single aggregate quality gate, `pnpm check` chains `format:check`, `lint`, `check:structure`, `check:sdk-boundaries`, `check:service-bundle`, `check:error-contract`, `typecheck`, `boundaries`, and `test`.

### Architecture and boundary guard scripts

{% code language="bash" title="Repository structure and contract guards" %}
```bash
pnpm check:structure
pnpm check:service-bundle
pnpm check:sdk-boundaries
pnpm check:error-contract
pnpm check:transpile
pnpm check:rsc-boundaries
pnpm check:env
node --test scripts/*.test.mjs
```
{% /code %}

## Health and dependencies

### Ownership of test coverage

| Layer / Service | What its tests own |
| --- | --- |
| `apps/invoice` | Auth and context resolution, finance permissions, module gates, same-origin route transport, and typed `@876/invoice` client wiring. |
| `apps/billing-api` & `@876/billing` | Financial behavior, ledger balances, quotes, invoices, payments, receipts, tax, reports, document rendering/deliveries, and billing jobs. |
| `apps/crm-api`, `apps/work-api`, `apps/time-api`, `apps/storage-api`, `apps/communications-api`, `apps/documents-api` | Domain invariants, schemas, auth scopes, and provider harnesses inside each owning service. |

### Playwright smoke suite (`pnpm test:smoke`)

`pnpm test:smoke` runs `playwright test --project=invoice-chromium` with three deterministic unauthenticated boundary checks against unreachable loopback upstreams:

1. Anonymous navigation redirects to sign-in.
2. Missing subscription messaging renders properly.
3. Unauthenticated invoice creation is rejected.

Root Playwright also retains Console public-boundary checks (`pnpm test:ui`). Frozen Books, Couriers, and standalone Projects browser suites live in their archived repositories and are not discovered here.

{% callout type="caution" title="Never use production or shared business records as test fixtures" %}
Running an authenticated end-to-end financial happy path requires an isolated test organization and configured local or dedicated test services. Never target existing business records.
{% /callout %}

## Roll back and recovery

### Running checks on memory-constrained machines

Large monorepo typechecks and Turbo fan-outs can exhaust default Node heap limits. Limit Turbo concurrency and raise the Node heap explicitly:

{% code language="bash" title="Memory-bounded typecheck" %}
```bash
NODE_OPTIONS=--max-old-space-size=6144 pnpm typecheck --concurrency=1
```
{% /code %}

For fast local iteration, scope commands to the owning workspace with `--filter` (for example `pnpm --filter @876/invoice-app test` or `pnpm --filter @876/billing-api test`).

## Limits and alerts

- `pnpm test:smoke` intentionally points Core and Billing upstreams at an unreachable loopback port; it proves unauthenticated fail-closed boundaries only and does not verify an authenticated payment or email send happy path.
- Python service tests (`apps/storage-api` pytest suite) run inside `apps/storage-api`'s Python harness alongside the TypeScript Vitest suites.

## Known failures

| Symptom | Cause | Mitigation |
| --- | --- | --- |
| `FATAL ERROR: Reached heap limit Allocation failed` during `pnpm typecheck` | Parallel Turbo tasks exceed available RAM. | Run with `NODE_OPTIONS=--max-old-space-size=6144 pnpm typecheck --concurrency=1` or filter to the changed package. |
| `pnpm check:env` or `pnpm check:database-env` fails | Missing env contract declaration in `.env.example` or missing local DB URL. | Declare new env vars in the owning app's `.env.example` with `# optional — <reason>` when defaulted. |
| `pnpm test:smoke` fails on missing Chromium binary | Playwright browsers not installed on host. | Install Playwright Chromium (`pnpm exec playwright install chromium`) before running UI smoke tests. |

## Settings and sources

{% source path="package.json" role="owner" /%}
{% source path="apps/invoice/package.json" role="owner" /%}
{% source path="apps/billing-api/package.json" role="owner" /%}
