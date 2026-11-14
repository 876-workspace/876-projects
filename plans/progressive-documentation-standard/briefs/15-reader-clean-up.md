---
size: medium
dependsOn:
  - 14-approval-preference-and-readiness
scopePaths:
  - sdk/src/docs-templates.ts
  - sdk/src/docs-vocabulary.ts
  - sdk/package.json
  - sdk/public-exports.json
  - src/app/(app)/projects/[projectId]/docs/page.tsx
  - src/app/(app)/projects/[projectId]/docs/[...key]/page.tsx
  - src/app/(app)/projects/[projectId]/docs/maintain/page.tsx
  - src/features/docs
  - src/features/projects/docs
  - src/app/api/projects/[projectId]/docs/markdown
forbiddenPaths:
  - apps/api
  - mcp
---

# Phase 15: Reader clean-up

Size: M. Worker: Gemini Flash High. Wave 0, after Phase 14. Not split.

## Goal

The Docs reader shows documentation only: no status table, no empty or repeated sections, no placeholder pages, no folder-path menu groups, no "Structured fields" heading, no "Documentation" filler heading, no "Draft" pill or audience line. The status table moves to Maintain as Coverage, in plain words and without internal keys. Proven by the web tests below.

## Confirm first (orchestrator, before launch)

- Phase 14 is merged: `DOCS_READINESS_LABELS` exists in `@876/projects/docs-readiness` and the readiness read returns `readiness`, `readinessLabel` and `approvalEnabled`.
- `DocsFields` props in `src/features/docs/components/docs-fields.tsx` (line ~165): `fields`, `kind`, `omit`. This brief adds an `only` prop; confirm nothing else filters fields.
- Whether `sdk/src/docs-vocabulary.ts` exists (Phase 1 creates it). If not, this brief creates it with only `DOCS_KIND_LABELS`.
- `template()` in `sdk/src/docs-templates.ts` (line ~109) builds `DocsTemplateField` objects; confirm the field type name and where it is exported.

## Context

- Reader home: `src/app/(app)/projects/[projectId]/docs/page.tsx` renders `ProjectDocsReadinessData` (line 66) above `DocsShell`. `DocsHomeData` in `src/features/docs/components/docs-data.tsx` prints `<h2>Documentation</h2>` (line 98) and category cards when no `docs-home` page exists.
- Menu: `DocsNavData` (same file) renders hand-written pages as a tree and unit pages through `groupUnitPagesForNav` (`src/features/docs/docs-units.ts`), which falls back to the unit-key container (`./guidance`, `mcp/@876`) when a page's entity is not in the entity list.
- Page: `DocsDetail` (same file) renders `readerStabilityLine` ("Audience: developer"), `DocsUnitStatus` (the "Draft" pill and a "Not yet documented" notice for stubs), then every section; the section keyed `fields` is rendered through `DocsFields` under its stored title "Structured fields". `DocsToc` lists every section.
- Maintain: `src/app/(app)/projects/[projectId]/docs/maintain/page.tsx` has a section `Coverage` (line ~166) with Software-map counts and a backfill queue.
- Text: `plans/progressive-documentation-standard/guidance/agent-text.md` §6.1 (`Other pages`), §6.2 (Coverage labels), §6.3 (`DOCS_KIND_LABELS`).

## Decisions that apply

- **D31**: "The reader … shows no status table and no counts. Maintain mode gets a Coverage tab… columns `Page`, `Product`, `Doc set`, `State`, `Changed by`, `Updated`; `Changed by` lists only the Plan, Issue, Run and Report…; no raw page key, unit key or entity id… Until then the column `Kind` shows the page kind's plain label."
- **D32**: the whole decision. Its field-to-section table is the `section` property you add; its placeholder, repeat and empty rules are the rendering rules below.

## Steps

1. **Field homes (SDK).** Add `section: string` to `DocsTemplateField`. In `template()`, set it to the section whose name equals the field's name after lower-casing and removing all non-letters; otherwise take it from a map you add beside `template()`, copied from D32's table:

   ```ts
   const FIELD_SECTIONS: Partial<Record<DocsUnitKind, Record<string, string>>> = {
     overview: { users: 'Purpose' },
     architecture: { dependencies: 'Containers' },
     module: { purpose: 'Responsibility', entryPoints: 'Public surface', exports: 'Public surface' },
     endpoint: { method: 'Request', path: 'Request', requestBody: 'Request', auth: 'Authentication', permissions: 'Authentication', dataScope: 'Authentication', params: 'Parameters' },
     'data-model': { name: 'Fields' },
     component: { import: 'Usage', a11y: 'Accessibility' },
     'cli-command': { args: 'Arguments', env: 'Environment' },
     error: { code: 'Meaning', namespace: 'Meaning', status: 'Meaning', thrownBy: 'Causes', retryable: 'Retry behavior' },
     event: { name: 'Payload', producer: 'Producers and consumers', consumers: 'Producers and consumers', ordering: 'Delivery' },
     job: { inputs: 'Inputs and outputs', outputs: 'Inputs and outputs', idempotency: 'Retries', failureRecovery: 'Recovery' },
     'how-to': { goal: 'Prerequisites' },
     feature: { purpose: 'Overview', actors: 'Overview', entryPoints: 'How it works', behaviour: 'How it works', dependsOn: 'Dependencies' },
     workflow: { participants: 'Sequence', steps: 'Sequence', idempotency: 'Failure paths' },
     'business-rule': { status: 'Rule', triggers: 'Rule', inputs: 'Inputs and outcome', outcome: 'Inputs and outcome', formula: 'Inputs and outcome', enforcedAt: 'Where it is enforced' },
     integration: { provider: 'Purpose', direction: 'Purpose', auth: 'Authentication', config: 'Configuration' },
     'sdk-resource': { name: 'Overview', package: 'Overview', description: 'Overview', object: 'The object', events: 'Methods' },
     'sdk-method': { resource: 'Usage', signature: 'Usage', since: 'Usage' },
     metric: { key: 'Definition', category: 'Definition', unit: 'Definition', source: 'How it is computed', owner: 'Where it is shown', dataScope: 'Where it is shown' },
     'analytics-report': { key: 'What it answers', owner: 'What it answers', category: 'What it answers', dataScope: 'What it answers', definition: 'What it answers', source: 'What it answers' },
   }
   ```

   `template()` throws when a field has no home, so a later template cannot forget one. Add a test that every field of every template has a `section` that is one of its template's `sections`.
2. **Kind labels (SDK).** Add `DOCS_KIND_LABELS: Record<DocsUnitKind, string>` to `sdk/src/docs-vocabulary.ts` from `guidance/agent-text.md` §6.3, for the kinds that exist now. Export it.
3. **Page body (web).** Replace the section loop in `DocsDetail` with a block per template section, in template order, when the page has a known kind:
   - the block's fields: `DocsFields` with a new prop `only: readonly string[]` (the fields whose `section` is this block), skipping fields whose value is empty (`''`, `[]`, `{}`, `null`, `undefined`);
   - then the prose section with the same title, unless it is a placeholder (trimmed text empty, `{}`, or starting with `See ` and under twelve words) or a repeat (normalized text, lower-cased with punctuation, backticks and repeated spaces removed, equal to or contained in the normalized text of a field in the block);
   - a block with nothing left is not rendered;
   - sections the template does not name (hand-written pages, generated sections) render after the blocks, as today, with the same placeholder rule;
   - the `fields` section is never rendered by itself and its title "Structured fields" never appears.
   For a page without a known kind, keep today's section rendering minus placeholders and empty sections.
4. **Table of contents.** `DocsToc` lists only the blocks and sections that rendered.
5. **Header.** Remove `readerStabilityLine`'s audience part (keep "Deprecated" and "Archived"), and remove `DocsUnitStatus` from the reader entirely. The trust line comes in Phase 8b.
5a. **About this page (D32).** Move out of the reading flow into one collapsed `<details>` block titled `About this page`, placed after the article and before previous and next: the sources (`DocsSources`), the publication label (`docsPublicationLabel`), the section review state, the revisions link, and the "Why it is this way" panel (`DocsWhyData` in `[...key]/page.tsx`). The footer keeps only `Updated {date}` (the latest of `verifiedAt` and `updatedAt`). Readers without access to a panel's data see the block without that panel, as today.
5b. **Page actions (D32).** Beside the title, two quiet buttons: `Copy as Markdown` (writes the page as Markdown to the clipboard and shows `Copied`) and `View as Markdown` (opens a route handler `src/app/api/projects/[projectId]/docs/markdown/[...key]/route.ts` that returns `text/markdown; charset=utf-8`). Both build the same document from what step 3 renders: `# {title}`, the summary, then `## {block}` with the block's fields as Markdown lists or tables and its prose. One pure function in `src/features/docs/docs-markdown.ts` builds it; the route handler reuses the existing docs read and its authorization. Hidden pages (step 6) return 404.
5c. **Tombstone (D35).** Opening the URL of an archived page (lifecycle `archived`) that has no alias shows the title, `This page was archived on {date}.` and a link to Docs; never its content.
6. **Stubs hidden.** A page is hidden from readers when its `unitStatus` is `stub`, it has no published revision, or step 3 renders nothing for it. Apply this in `DocsNavData`, `DocsHomeData`, `DocsSearchResults` and `DocsPrevNext`. Opening a hidden page's URL directly shows the existing empty state with a link back to Docs. Maintain lists every page as today.
7. **Menu.** In `groupUnitPagesForNav`, remove the unit-key container fallback: pages whose entity is not in the entity list go into one group titled `Other pages`. The root stubs disappear because of step 6.
8. **Reader home.** Remove `ProjectDocsReadinessData` from `docs/page.tsx`. In `DocsHomeData`, remove the fallback `<h2>Documentation</h2>` and the category cards; the home shows the authored `docs-home` page when it exists and otherwise only the menu and search. (Phase 16b replaces this home.)
9. **Coverage in Maintain.** In `maintain/page.tsx`, the `Coverage` section shows the readiness table first, then the existing Software-map counts and backfill queue under the sub-heading they have today. Rework `project-docs-readiness.tsx`:
   - tabs `All`, `Up to date`, `Out of date`, `Not written`, and `Awaiting approval` only when `approvalEnabled`, each with its count;
   - columns `Page`, `Kind`, `State`, `Changed by`, `Updated` (Phase 16b replaces `Kind` with `Product` and `Doc set`);
   - `Page` is the title, linked; no second line with `unit-…`, unit key or kind;
   - `Kind` is `DOCS_KIND_LABELS[unitKind]`, or `Obligation` for obligation rows;
   - `Changed by` uses `buildDocTraceItems` without the `context` (entity) item; when nothing is left it shows `—`;
   - the table's caption and description text are removed (the section heading says Coverage);
   - an empty tab shows `Nothing is in this state.`

## Tests

- SDK: every template field has a `section` in its template's `sections`; `template()` throws for a field with no home.
- Web: an `overview` page whose `purpose` field and `Purpose` prose differ renders one Purpose block with both; when the prose is "See fields." only the field renders; when the prose repeats the field only the field renders; no element contains "Structured fields".
- Web: a page whose fields are `{}` and whose prose sections are all placeholders is hidden from the menu and search.
- Web: the menu has no group named after a path; an unknown-entity page sits under `Other pages`.
- Web: the reader home renders no readiness table and no "Documentation" heading.
- Web: sources, publication label and the Why panel render only inside the collapsed `About this page` block; the footer shows only `Updated {date}`; no element outside that block contains "Orientation" or "Not committed".
- Web: `docs-markdown.ts` turns a page with a field block and a prose section into Markdown with one `##` per block and no placeholder text; the markdown route returns 404 for a stub.
- Web: an archived page renders the tombstone and none of its sections.
- Web: the Coverage table shows no `unit-` text, hides `Awaiting approval` when approval is off, and its `Changed by` never links the page's own entity.

## Verification

```bash
pnpm --filter @876/projects exec vitest run src/docs-templates.test.ts
pnpm exec vitest run src/features/docs src/features/projects/docs
pnpm exec eslint src/features/docs src/features/projects/docs "src/app/(app)/projects/[projectId]/docs"
```

## Report

`plans/progressive-documentation-standard/reports/15-reader-clean-up-report.md`.
