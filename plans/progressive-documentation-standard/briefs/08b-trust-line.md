---
size: small
parent: 08-reader
dependsOn:
  - 08a-feature-first-pages
  - 01-definitions-and-guide
scopePaths:
  - src/features/docs
forbiddenPaths:
  - apps/api
  - sdk
---

# Phase 8b: Trust line

Size: S. Worker: Gemini Flash High. Parent: `08-reader.md`. Depends on: 08a accepted.

## Goal

Every page shows, directly under its title, how far it can be trusted, in words a person who does not read code understands. Proven by the web tests below.

## Confirm first (orchestrator, before launch)

- What `docs-shell.tsx`, `docs-sources.tsx` and `docs-unit-nav.tsx` already show for page status, confidence and freshness, and which fields of the page data carry them (`unitStatus`; the unit's `confidence`; the date of the last verification). Record the field names here. This brief adds only what is missing and removes any older wording that says the same thing differently.
- Whether the page data includes the date a page was last verified. If it does not, name the read in `apps/api/src/modules/docs/docs.reads.ts` to extend; that file then joins the scope.

## Context

- Page statuses: `stub`, `draft`, `verified`, `stale`. Confidence: `observed`, `inferred`. Rule status on a `business-rule` page: `specified`, `observed`, `undefined`.
- `docsUnitStatusVocabulary`, `docsConfidenceVocabulary` and `docsRuleStatusVocabulary` from `@876/projects/docs-vocabulary` (Phase 1) hold the definitions; use them as tooltips.
- Labels, exactly: `plans/progressive-documentation-standard/guidance/agent-text.md` §6.

## Decisions that apply

- **D15**: "Every page has one trust line directly under its title, built from stored state… A field or section the page marks as unconfirmed is shown as such where it appears, not only at the top… Nothing new is stored."

## Steps

1. Add a component `DocsTrustLine` in `src/features/docs/components/docs-trust-line.tsx`. It renders one line, choosing the first that applies:
   - status `stale`: `The code changed after this page was checked`;
   - status `verified`: `Checked against the code on {date}`, the date in the reader's locale, date only;
   - status `draft`: `Not yet checked against the code`;
   - status `stub`: `Not documented yet`.
   When the page's confidence is `inferred`, add after it: `Written from indirect evidence`. When the page is a `business-rule` whose status field is `undefined`, add: `Nobody decided this`.
2. Each phrase has the matching definition from the vocabulary as its tooltip.
3. Render the line in the page frame directly under the title, above the plain-words block, on every unit page.
4. Where a section or field of the page is marked unconfirmed by the page data, show `Written from indirect evidence` beside that section or field's heading.
5. Remove any older status badge or wording in the same place that says the same thing.

## Tests

- One test per status: the exact phrase renders.
- A draft page with confidence `inferred` renders both phrases.
- An undefined business rule renders `Nobody decided this`.
- A verified page renders a date and no time.

## Verification

```bash
pnpm exec vitest run src/features/docs
pnpm exec eslint src/features/docs/components/docs-trust-line.tsx
```

## Report

`plans/progressive-documentation-standard/reports/08b-trust-line-report.md`.
