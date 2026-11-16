# Phase 2 report: tiers and the maintainer split

2026-11-16 · worker (Claude Opus) · Brief `briefs/02-tiers-and-maintainer-split.md`. Nothing committed. 876 MCP was not used: this report replaces `execution_report_submit` and `session_end`.

## Summary

The page detail read now returns tiers by viewer. A reader without `docs.maintain` gets no maintainer field and no readiness, approval, publication, staleness, confidence or open-question value. MCP, agents and maintainers get everything. The reader article renders fields by template tier only:

- reader fields in their sections;
- `detail` fields in a collapsed **How it's built** block;
- maintainer fields nowhere in the article.

`summary` is the subtitle. Labels come from the template. Keys show as page names or links, never as raw keys. Maintainers get a status dot beside the title. Earlier uncommitted progress (API stripping, scope, `docs-fields`, `docs-feature-links`, `docs-trust-line`, `docs-units`, `docs-trust-text`) was reviewed and kept. I finished the article, About, the tests, and the dot logic.

## Files changed

- `apps/api/src/modules/docs/docs.reads.ts`: the scope option, skips the approval lookup for readers, returns `scopedPageDetail`.
- `apps/api/src/modules/docs/docs.reads.tiers.ts` (new): `readerPageDetail` / `scopedPageDetail`. Strips by template tier.
- `apps/api/src/modules/docs/docs.reads.scope.ts` (new): `resolveDocsReadScope`.
- `apps/api/src/modules/docs/docs.controller.ts`: passes the scope (see Deviations).
- `apps/api/src/modules/docs/__tests__/docs.reads.routes.test.ts`: seven tier tests.
- `src/features/docs/docs-tiers.ts` (new): `buildDocsTieredView`, `docsTieredTocEntries`, `docsStatusDot`.
- `src/features/docs/docs-trust-text.ts` (new): the trust-line phrases, `docsTrustLineText`, `docsDateInWords`, `docsVerifiedAt`.
- `src/features/docs/docs-units.ts`: `docsFieldTier`, `docsFieldLabel`, `isDocsUnitKey`, `docsKeyName`, `docsKeyReferencesFromPages`. `BUSINESS_RULE_STATUS` removed.
- `src/features/docs/components/docs-data.tsx`: the new `DocsDetail` (tiers, subtitle, dot, Deprecated notice, How it's built), the tombstone, and the TOC from the tiered view.
- `src/features/docs/components/docs-fields.tsx`: a `tier` prop (`reader` | `detail`), the `references` prop, template labels, key resolution. Never renders maintainer fields. The reader tier drops `source` columns and entity-key columns. The status badge and open-questions box are removed.
- `src/features/docs/components/docs-feature-links.tsx`: no status chip, no "Not documented yet", no raw key.
- `src/features/docs/components/docs-trust-line.tsx`: `DocsStatusDot`. It uses the shared phrases, so `DocsTrustLine` is kept for its tests and callers.
- `src/features/docs/components/docs-about-page.tsx`: "Checked against the code on 3 November 2026" and the sources, each once. The publication label shows only when the read carries a publication, which a reader's read does not.
- Tests: `docs-reader.test.tsx` (the trust suite is replaced by a tiers suite, plus an About test), `docs-units.test.tsx`, `docs-feature-links.test.tsx`.

`docs-sources.tsx` is unchanged. The route already shows it only to maintainers, inside About.

## Decisions applied

D04 and D05.

## How it works now

**Who the API treats as a reader.** The controller works out whose read it is:

- A mobile session is a maintainer only if Core granted it `docs.maintain`.
- An agent caller (an agent session header, delegation, or `x-issue-actor-type: agent`) gets every tier. So does a service credential that names no person, which covers MCP, the CLI and collectors. MCP behaviour is unchanged.
- The web app sends `x-actor-membership-id` through `createActorAttestedFetch`. That person must be active, have Projects access and hold `docs.maintain` in Core. If they don't, or can't be resolved, or the directory is down, they are a reader.

**What a reader's response leaves out:**

- maintainer-tier fields, found by the template for the page's kind. On a page with no known kind, it drops names that are maintainer-only in every template;
- prose sections whose template fields are all maintainer-tier, such as a business rule's "Open questions";
- the approval block (blanked), publication and `incomplete`;
- the page's `unitStatus` (kept only as `stub`, so stubs stay hidden);
- each section's `possiblyStale`, `provenance`, `sourceFingerprint`, `verifiedRevision` and `generated.verifiedSha`;
- the parents' `incomplete` and status.

`detail` fields stay, because How it's built is for everyone (D05). Each section's `verifiedAt` stays, so About can give the check date.

**The article:**

1. An optional neutral "Deprecated" notice.
2. The title. Maintainers get the dot beside it.
3. `summary` as the subtitle. A `purpose` that only repeats the summary is dropped, so the summary appears once.
4. Reader blocks.
5. Extra sections.
6. How it's built, closed. A section whose template fields are all `detail` or `maintainer` (the business rule's "How it's built", the endpoint's permissions) moves there whole, prose included. A mixed section keeps its reader fields in place and sends its `detail` fields to How it's built under the section title.
7. The footer.

The page no longer shows the trust line, Needs attention, Incomplete, "Written from indirect evidence", status chips or badges, or the open-questions box.

**The dot.** It is built from `docsReadiness`:

- grey: awaiting approval;
- green: current, `verified`, complete and not possibly stale;
- amber: anything else.

The tooltip is `docsTrustLineText`, plus "Awaiting approval" or "Incomplete" when they apply. It links to `maintain/pages/<key>`.

**Keys and labels.** Unit keys and entity keys in reader fields link to the page when `references` holds it. Otherwise they show a readable name taken from the key ("feature:./void-invoice" reads "Void invoice"). An entity-key column next to a name is dropped. Labels use the template's `label`; `humanizeFieldName` is only for unlabelled custom fields.

## Checks

| Command | Result | Observed |
| ------- | ------ | -------- |
| `pnpm exec vitest run --config vitest.config.ts --maxWorkers=2 src/features/docs "src/app/(app)/projects/[projectId]/docs" src/app/api/projects` | 81 files, 417 tests passed | observed |
| `cd apps/api && pnpm exec vitest run --config vitest.config.ts --maxWorkers=2 src/modules/docs` | 33 files passed, 4 skipped (the DB integration suites); 383 tests passed, 39 skipped | observed |
| `cd mcp && pnpm exec vitest run --maxWorkers=2 src/docs-unit-tools.test.ts` | 18 passed | observed |
| `pnpm exec eslint` on every changed file | clean | observed |
| `pnpm exec prettier --check` / `--write` on the changed files | formatted | observed |
| `pnpm test:api:docs-db` (docs DB suite) | — | not run (needs the scratch DB) |
| Web and API `tsc` | — | not run (they run out of memory on this host; the brief names none) |
| Browser checks (plan §10) | — | not run (Phase 10) |

## Deviations

- **`docs.controller.ts` was edited.** I don't own it. The previous worker added three lines to pass `scope`. The read cannot learn the caller without the request, so I kept them.
- **New helper files:** `docs-tiers.ts` and `docs-trust-text.ts`. They are split out so `docs-units.ts` and `docs-page-view.ts` (Phase 4's) don't import each other in a cycle.
- **`detail` fields are still sent to readers.** The brief and D05 put How it's built in front of everyone. Plan §6's Phase 2 done-when line ("no `detail` … field in the page JSON") and the §8 row about readers (no `enforcedAt` or permission keys in JSON) contradict that. I followed the brief. The orchestrator should correct the plan, or decide that How it's built is for maintainers only.
- **About shows sources only to maintainers.** Sources come from section `provenance`, and the server strips `provenance` because it carries origin and trust. Showing sources to readers needs a reader-safe `sources` list in the page detail contract (`sdk/src/types/docs.ts`). Sources show as `path · symbol` text, not repository links, because the page detail has no repository URL.

## Needed in files I don't own

- **`src/app/(app)/projects/[projectId]/docs/[...key]/page.tsx`:** pass `canMaintain={canMaintain}` to `<DocsDetail>`. **Until this is done, no maintainer sees the dot.** Also pass `references={docsKeyReferencesFromPages(pages)}` from `projects.docs.pages`, so that reader-tier keys link to their pages rather than only showing a name.
- **`src/features/docs/components/docs-mobile.tsx`:** use `docsTieredTocEntries` (from `docs-tiers.ts`) instead of `docsPageTocEntries`. Otherwise the mobile "On this page" lists "How it's built" and "Open questions" anchors that aren't in the article.
- **`src/features/docs/docs-page-view.ts` (Phase 4):** optionally use `docsTieredTocEntries` in `docsPageTocEntries`.
- **`src/features/docs/docs-markdown.ts`:** Copy as Markdown still renders every field in the read, including detail-tier ones, with `humanizeFieldName` labels. The server strips maintainer data for readers, so nothing leaks, but the Markdown is not split by tier.

## Left

- The page *list* read (`projects.docs.pages`) and the set menu still carry `unitStatus` and similar fields for readers. The brief covers only the page detail read.
- `DocsTrustLine` has no reader caller now. It is kept for its tests and any Maintain use.
