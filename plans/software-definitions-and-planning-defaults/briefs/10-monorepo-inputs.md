---
size: medium
dependsOn:
  - 03-product-areas-from-a-catalog
  - 09-interface-and-statistics-pages
---

# Phase 10: Monorepo inputs

Size: M. Worker: Gemini Flash High. Repository: `/root/projects/876`, branch `feat/projects-software-map-inputs`. Depends on: Phases 3 and 9 merged in Community; the monorepo plan `product-sdks-and-operator-scope` complete, including its P11. Not split.

## Goal

The monorepo can feed Progressive Docs: one script prints each product's module catalog in the form `docs_init` accepts, one script prints the metric and report registries in the form the `statistics` generator accepts, and Projects Cloud is pinned to a Community revision that has both inputs. Proven by running both scripts and by the pin's build.

## Confirm first (orchestrator, before launch)

This brief was written before the monorepo plan ended. Before launch, read in `/root/projects/876` and record here:

- `plans/product-sdks-and-operator-scope/runbook.md` §2: every phase is `done`.
- The final exports: each product's runtime module keys and labels (`BILLING_RUNTIME_MODULE_KEYS` and `BILLING_MODULES` in `packages/billing/src/modules.ts` for Invoice), each owner's metric and report registries (`@876/billing/metrics`, `@876/billing/reports`, `@876/platform/metrics`, and `@876/console/metrics` if P11 built it), and each product's manifest (`@876/<product>/statistics`).
- The fields of a metric definition and a report definition after its D14 (key, owner, category, scopes, unit or kind, description) and how a registry is iterated.
- Where repository scripts live and how they run (`scripts/`, `tsx`), and the monorepo's rule files a script must follow (`.agents/rules/code/index.md`).
- How Projects Cloud pins Community (`vendor/projects-sdk/` and the pin commit described in the monorepo's git log) and the documented steps to bump it.
- The monorepo's own shared rules for workers. This brief's worker reads the monorepo's `AGENTS.md` and the rule rows it names, in place of this folder's `00-shared-rules.md` §3–§5 where they differ; the report template of `00-shared-rules.md` §7 still applies, and the report is written in the Community folder.

## Decisions that apply

### Confirmed before implementation (2026-11-14)

- Monorepo default branch snapshot: `origin/main` at `f603997315b48f1ce41c5f3849d1e788162e2369`. P11 is `done`, its report and review exist, and `852346b03` contains Console's metric registry. The runbook still labels P7 `implemented, uncommitted`, although `966b73dc5` implements it and `b654a5def` records its review on this merged branch; the "every phase is done" wording is therefore not literally true. No monorepo plan file is changed here.
- Runtime catalogs: Invoice uses `BILLING_RUNTIME_MODULE_KEYS` and `BILLING_MODULES` from `@876/billing/modules`, plus manifest additions from `@876/invoice/modules`; Projects has `@876/projects-hosted/modules`. Core retains Events, Couriers and Commerce catalogs at `@876/core/modules`. CRM's catalog is only exported through `@876/crm`, which also loads clients; it cannot be imported under this brief's pure-entrypoint restriction without a package export change outside scope.
- Registries: `financeMetricRegistry` (`@876/billing/metrics`), `financeReportRegistry` (`@876/billing/reports`), `platformMetricRegistry` (`@876/platform/metrics`), `consoleMetricRegistry` (`@876/console/metrics`). All expose `list()`. Invoice is the sole product statistics manifest (`invoiceStatistics`, `@876/invoice/statistics`).
- Metrics define `key`, `owner`, `category`, `scopes`, `unit` and `description`. Reports define `key`, `category`, `scopes` and `description`, but ownership comes from `financeReportRegistry.app`. Their columns and filters use `{ key, type, label }`, mapped to `{ name: key, type, description: label }` in the generator input. `source` identifies the registry file, not a runner or client.
- Scripts live in `scripts/` and run with `pnpm tsx`; scoped tests can use `pnpm exec vitest run scripts/projects-docs-modules.test.ts scripts/projects-docs-statistics.test.ts --maxWorkers=1`. Root has no Vitest config. The matching code rules and monorepo worker rules were read.
- Cloud's operational document is `apps/projects/README.md`: advance `projects/pin.json`'s Community commit together with `packages/projects-hosted/package.json`'s private version, run `scripts/projects-source.mjs` for the pinned checkout and frozen install. SDK artifacts are separately refreshed using `scripts/import-projects-sdk.mjs`; their source must be an ancestor of the runtime pin. No SDK refresh is required for a runtime-only pin advance.
- The supplied monorepo checkout has unrelated changes and read-only `.git`. Implementation uses an isolated local clone at `/tmp/876-software-map-inputs`, branch `feat/projects-software-map-inputs`, based on the cached default branch above. GitHub DNS is unavailable, so its freshness could not be rechecked remotely.

- **D16**: "The monorepo half is one phase… the registry export script for `docs_collect_reference` (generator `statistics`), passing each product's module catalog to `docs_init`, and the pin bump… This plan does not change the monorepo's own vocabulary or rules."
- **D03**: a product module is a Product Area keyed by its catalog key.
- **D09**: the server never reads a repository; the repository provides the generator's input.

## Scope

In `/root/projects/876`: new files under `scripts/` only, their tests, and the pin. No change to any package's registry, manifest, module catalog or rules.

## Contracts

`scripts/projects-docs-modules.ts <app-slug>` prints JSON:

```json
{ "container": "apps/invoice", "modules": [ { "key": "invoices", "label": "Invoices", "description": "…" } ] }
```

One entry per runtime module key of that product, in catalog order, with the catalog's label and description.

`scripts/projects-docs-statistics.ts <owner>` prints JSON in the `statistics` generator's payload (`metrics`, `reports`):

- `key`, `category` from the definition; `owner` from a metric definition or a report registry's `app`;
- `dataScope`: `one organization` for `['organization']`, `every organization` for `['platform']`, `one organization, or every organization for an operator` for both;
- `unit` for a metric: its kind as the registry names it;
- `definition`: the definition's description;
- `columns` and `filters` for a report, from its definition, mapping `key` to `name` and `label` to `description` and preserving `type`;
- `source`: the repository-relative path of the file that defines the registry;
- `module`: the module the product manifests assign the statistic to, when exactly one manifest lists it.

Both scripts print only JSON on standard output, exit non-zero with a message on standard error for an unknown argument, import registries and catalogs through their package entrypoints, and import no client, no React and nothing marked `server-only`.

## Steps

1. Write `scripts/projects-docs-modules.ts` with a small table from app slug to container path and catalog import. Start with `876-invoice`; add an entry for each product that has a module catalog.
2. Write `scripts/projects-docs-statistics.ts` for every owner that has a registry.
3. Tests beside the scripts: Invoice's module list equals `BILLING_RUNTIME_MODULE_KEYS` plus what its manifest adds; every statistic in a registry appears exactly once; no money metric is printed with `every organization`; the output validates against the generator payload (copy the limits and field names from the Community brief `09-interface-and-statistics-pages.md` into a local zod schema in the test).
4. Bump the Community pin to the revision the orchestrator names, following the steps recorded under "Confirm first".
5. Add four lines to the monorepo's document for Projects Cloud operations (the one that describes the pin) saying how to run the two scripts and pass their output to `docs_init` (`names[].modules`) and `docs_collect_reference` (generator `statistics`).

## Verification

Run, from `/root/projects/876`, with the scoped commands the monorepo's rules give:

- the two test files;
- `pnpm tsx scripts/projects-docs-modules.ts 876-invoice` and `pnpm tsx scripts/projects-docs-statistics.ts billing`, and paste the first twenty lines of each output into the report;
- the pin's install or build check that the monorepo's pin steps require.

Do not run whole-suite commands, and do not type-check Console or Invoice without the heap limit the monorepo's rules state.

## Report

`/root/projects/876-projects/plans/software-definitions-and-planning-defaults/reports/10-monorepo-inputs-report.md`.
