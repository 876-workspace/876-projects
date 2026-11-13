---
size: medium
dependsOn:
  - 02-one-mapping-for-pages-and-seeds
scopePaths:
  - sdk/src/docs-templates.ts
  - sdk/src/docs-templates.test.ts
  - sdk/src/docs-rules.ts
  - sdk/src/docs-requirements.ts
  - sdk/src/docs-requirements.test.ts
  - sdk/src/types/docs-collectors.ts
  - mcp/src/docs-collectors.ts
  - mcp/src/docs-collectors.test.ts
  - mcp/src/docs-tool-text.ts
  - apps/api/src/modules/docs/docs.collectors.ts
  - apps/api/src/modules/docs/__tests__
  - src/features/docs
forbiddenPaths:
  - apps/api/prisma
---

# Phase 9: Interface and statistics pages

Size: M. Worker: Gemini Flash High. Depends on: Phase 2. Not split.

## Goal

An endpoint page states the permissions a call needs and which records it can reach, and metrics and analytics reports have generated reference pages. Proven by the SDK, MCP and API tests below.

## Confirm first (orchestrator, before launch)

- Read `collectReference` in `apps/api/src/modules/docs/docs.collectors.ts` (line 47) and `collectOpenApi` in `mcp/src/docs-collectors.ts` (line 239) in full. State here how the OpenAPI snapshot becomes pages and which functions a new collector key is added to. A generator is three parts: a client collector, a branch of `docsCollectorSnapshotSchema`, and the server's page writer.
- Whether the documentation plan's Phase 2 has merged. If it has, template fields carry a `level`, and every field added here gets the level `standard`.
- The monorepo's statistics contracts as they ended up: `plans/product-sdks-and-operator-scope/decisions/D14` and `D15` in `/root/projects/876` (definition fields: key, owner, category, scopes; the manifest's `module`). Correct the payload below if a field name differs.
- Every place that enumerates page kinds by hand (`grep -rn "'sdk-method'" --include=*.ts --include=*.tsx sdk/src apps/api/src mcp/src src | grep -v test`).

## Context

- `sdk/src/docs-templates.ts`: the `endpoint` template has `auth: 'string'` and `scopes: 'string[]'`.
- `sdk/src/docs-rules.ts`: rule `http-route` (its `requires` text says "auth and scopes"); rules are ordered and the first match wins.
- `plans/software-definitions-and-planning-defaults/guidance/docs.md` §2 (templates), §4 (rules) and §5 (the `statistics` generator description).

## Decisions that apply

- **D08**: "The `endpoint` template replaces `scopes` with `permissions: string[]` and `dataScope: string`… Existing endpoint pages keep their stored `scopes` value until the page is next written."
- **D09**: "Two page kinds: `metric` and `analytics-report`… Neither creates an entity… A third generator… `statistics`. Its input is JSON… When the export carries a `module` for a statistic, the generated page links to the Product Area with that `moduleKey`."

## Contracts

Snapshot payload for `collectorKey: 'statistics'`:

```ts
{
  metrics: Array<{ key: string; owner: string; category: string; unit: string; dataScope: string;
                   definition: string; source: string; module?: string }>
  reports: Array<{ key: string; owner: string; category: string; dataScope: string; definition: string;
                   columns: Array<{ name: string; type: string; description: string }>;
                   filters: Array<{ name: string; type: string; description: string }>;
                   source: string; module?: string }>
}
```

Limits: 1000 metrics, 500 reports, 100 columns and 50 filters each. Unit keys: `metric:<container>/<owner>.<key>` and `analytics-report:<container>/<owner>.<key>`. Every template field is generator-owned; the prose sections are agent-owned.

## Steps

1. **Endpoint.** Replace the field `scopes` with `permissions` and `dataScope`, with the descriptions of `guidance/docs.md` §2.1. Replace the `requires` text of the rule `http-route` with §4's text. In the reader, a page that still has a stored `scopes` value shows it under the label of `permissions`.
2. **Kinds.** Append `'metric'` and `'analytics-report'` to `DOCS_UNIT_KINDS`, add their templates from §2.2 and §2.3 (mode `reference`), and add both to `DOCS_UNIT_ENTITY_SHAPE` as `{ attachesTo: 'owner' }`. Add them to every hand-written list found under "Confirm first".
3. **Rule.** Add the rule `statistics` from §4 after `event`, with its two path patterns, and add the kinds to the kind-keyed tables of `sdk/src/docs-requirements.ts`.
4. **Collector.** `collectStatistics(text)` in `mcp/src/docs-collectors.ts` parses the JSON, validates it against the payload and returns it; add it to `DEFAULT_DOCS_COLLECTORS`. Add the snapshot schema branch.
5. **Server.** Handle `statistics` in `collectReference` through the write path the OpenAPI branch uses: one page per metric and per report, attached to the entity that owns `source`. With a `module`, add a page link to the Product Area whose `attributes.moduleKey` equals it, when one exists in the Project. A snapshot with an unchanged fingerprint writes nothing.
6. **Tool text.** Add the `statistics` description of §5 to the generator parameter.

## Tests

- SDK: the `endpoint` template has `permissions` and `dataScope` and no `scopes`; the two new templates exist with their fields; a changed `src/metrics/sales.ts` gives a `metric` requirement of the rule `statistics`.
- MCP: `collectStatistics` accepts a fixture with two metrics and one report and rejects one with a missing `owner`.
- API: collecting the fixture creates three pages with every template field filled; a second collection writes nothing; a metric with `module: 'invoices'` links to the Product Area with that module key.
- Web: an endpoint page with an old `scopes` value renders it under the `permissions` label.

## Verification

```bash
pnpm --filter @876/projects exec vitest run src/docs-templates.test.ts src/docs-requirements.test.ts src/types
pnpm --filter @876/projects-mcp exec vitest run src/docs-collectors.test.ts
pnpm --filter @876/projects-api exec vitest run src/modules/docs
pnpm exec vitest run src/features/docs
cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit
```

## Report

`plans/software-definitions-and-planning-defaults/reports/09-interface-and-statistics-pages-report.md`.
