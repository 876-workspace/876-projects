---
id: D09
status: accepted
date: 2026-11-13
---

# D09: Metrics and analytics reports get generated reference pages

## Context

After the monorepo plan, every metric and report is a declared definition with an owner, a category and scopes, held in a code registry (`@876/billing/metrics`, `@876/billing/reports`, `@876/platform/metrics`), and each product's manifest ties them to its modules (`@876/<product>/statistics`). Projects has no page kind for either, and `docs_collect_reference` has two generators only, `openapi` and the error catalog (`apps/api/src/modules/docs/docs.collectors.ts`).

The guide `projects/progressive-docs` already says: "Do not hand-write what a parser can extract."

"Report" is a work term (an account of what an Execution did). A page kind named `report` would collide with it.

## Decision

- Two page kinds: `metric` and `analytics-report`, with the templates in `guidance/docs.md` §2.2 and §2.3. Neither creates an entity (D04); pages attach to the Service or Subsystem that owns the registry's source.
- A third generator for `docs_collect_reference`: `statistics`. Its input is JSON, `{ metrics: [...], reports: [...] }`, with exactly the template fields. The server never reads source: the repository provides a script that prints the JSON, as it provides the OpenAPI document today.
- A docs rule `statistics` (tier `behaviour`) asks for a refresh when a file under `metrics/`, `reports/` or `statistics` changes (`guidance/docs.md` §4).
- When the export carries a `module` for a statistic, the generated page links to the Product Area with that `moduleKey` (D03).
- The monorepo provides the export script for its registries in Phase 9, after its own plan is complete. Community ships the page kinds, the generator and the rule.

## Why

A registry definition already contains everything a reference page needs. Generating the pages keeps them equal to the code, and the manifest's "every module is listed" check then also shows which Product Areas have no statistics pages.

## Rejected

- Documenting each metric as a Business Rule: a metric's formula is a rule, but thirty-one hand-written rule pages would drift from thirty-one registry definitions.
- Naming the page kind `report`: collides with the work term.
- Having the server parse TypeScript registries: the server does not read repositories.
