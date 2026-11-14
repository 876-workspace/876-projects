---
brief: 08b-trust-line
status: complete
result: Unit pages show one trust line under the title, with stored-state wording, local verification dates, vocabulary tooltips and local inference labels.
worker:
  harness: codex
  account: not exposed in this session
  model: GPT-6 family (exact model identifier not exposed)
  effort: not exposed in this session
started: 2026-11-14T21:25:32Z
ended: 2026-11-14T21:32:02Z
attempt: 1
---

# Phase 8b report: Trust line

## Confirm first (observed)

- `docs-shell.tsx` lays out navigation, content and the right column; it shows no page status, confidence or verification date. `docs-sources.tsx` shows project source/capability diagnostics, not an individual page's trust. `docs-unit-nav.tsx` does not exist in the current tree, as confirmed by listing `src/features/docs` files.
- The actual page frame is `src/features/docs/components/docs-data.tsx#DocsDetail`. Before this change it showed a freshness notice above the title when `sections[].possiblyStale` was true, plus separate lifecycle/incomplete text and an `Updated` footer. It did not show a unit-status or confidence line under the title.
- Page status is `detail.page.unitStatus`; `docs-units.ts#unitMetaFromPage` exposes it as `DocsUnitMeta.status`. Unit kind is `page.unitKind`, exposed as `DocsUnitMeta.kind`. Business-rule status is the structured `status` field in the section whose key is `fields`, parsed with the existing `docsStoredFields` helper; the undecided value is the string `'undefined'`.
- `confidence` is an input field on a unit, not a separate field on the page read contract. `apps/api/src/modules/docs/docs.units.repository.ts` persists `confidence: 'inferred'` as section `provenance.origin: 'agent-inferred'`, and `confidence: 'observed'` as `'code-derived'`, including the structured-fields section. The existing page detail therefore already contains the confidence evidence. `reviewState: 'unreviewed'` is also set for observed units and must not be treated as inferred confidence.
- Verification dates already reach the reader as Unix-second numbers in `detail.sections[].verifiedAt` and `detail.publication.evidence.observedAt`. `apps/api/src/modules/docs/docs.reads.ts#retrieveDetail` returns them through `toSection` and publication evidence. Merge reconciliation updates publication evidence `observedAt`. No read needs extending. Section `provenance.verifiedAt` records the original observation and can precede merge verification; the trust line does not substitute it, page `updatedAt`, or the current clock for verification evidence.

## Outcome

Completed the reader implementation and observed passing verification. Unit pages now render one trust line immediately below the title and above the summary/plain-words content, including archived unit pages. All four status phrases, inferred confidence and undefined business-rule wording use the supplied labels and vocabulary definitions as tooltips. Inferred sections and groups of structured fields are marked beside their rendered headings. The older freshness notice is suppressed for unit pages, while non-unit pages retain their existing notice. No API, SDK or MCP files were edited by this worker, and no commit was made.

## Changes

| Path                                                                        | Change                                                                                                                                                |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/features/docs/components/docs-trust-line.tsx`                          | Adds the trust-line component, shared inference label and hydration-safe locale date rendering.                                                       |
| `src/features/docs/components/docs-trust-line.test.tsx`                     | Covers exact status labels, locale/date-only rendering, tooltips, inference, rule-status distinctions and absent dates.                               |
| `src/features/docs/components/docs-data.tsx`                                | Connects existing page data to the trust line in active/archived frames, marks inferred headings and suppresses the duplicate unit freshness warning. |
| `src/features/docs/components/docs-reader.test.tsx`                         | Covers stored-data integration, placement, verification evidence selection, local inference markers, stale wording and archived pages.                |
| `plans/progressive-documentation-standard/reports/08b-trust-line-report.md` | Records confirmation checks, implementation and observed verification.                                                                                |

## How it works now

1. Start with `src/features/docs/components/docs-data.tsx#DocsDetail`, the actual page frame.
2. `docs-units.ts#unitMetaFromPage` supplies metadata from the stored page when the caller has not supplied it.
3. `docs-data.tsx#DocsPageTrustLine` reads structured rule status using `docs-page-view.ts#docsStoredFields` and confidence from section provenance.
4. It takes the latest non-null publication observation/section verification timestamp; it never uses editing or provenance-observation times as a replacement.
5. `docs-trust-line.tsx#DocsTrustLine` selects exactly one status phrase, then appends inference and undefined-rule phrases when applicable.
6. Each phrase's `title` uses the matching definition from `@876/projects/docs-vocabulary`.
7. `DocsVerificationDate` uses the existing `formatDate` for deterministic server/hydration output, then renders a date in the reader's browser locale and time zone without a visible time.
8. `docs-data.tsx#DocsSectionHeading` reuses `DocsInferredLabel` beside inferred prose headings and each rendered block containing inferred structured fields.
9. `docs-data.tsx#DocsTombstone` places the same trust line below the archived unit's title without restoring its archived content.

## Contracts added or changed

- Web-local exports: `DocsTrustLine` and `DocsInferredLabel` from `docs-trust-line.tsx`.
- `DocsTrustLine` inputs: `status: DocsUnitStatus`, `confidence: 'observed' | 'inferred'`, `verifiedAt: number | null` (Unix seconds), `kind: DocsUnitKind | null`, `ruleStatus?: unknown`.
- No SDK exports, API contracts, stored fields, database columns or error codes changed.

## Decisions taken and deviations

- Used existing provenance rather than introducing a duplicate page-confidence field. The current contract marks entire stored sections, including `fields`, rather than individual JSON fields; inference is displayed at every rendered block heading receiving those fields.
- Preserved the separate lifecycle, incomplete, updated-date and collapsed provenance/publication information. The old freshness notice remains only for non-unit pages, outside this brief's unit-page trust line.
- For a verified payload with no non-null verification date, reused the existing date formatter's `—` empty-date marker. No date is invented, and there is no `<time>` element for that missing value.
- Ran the full Docs suite requested by this brief with `--maxWorkers=1` to respect the shared host's memory limits; the brief's full-suite instruction takes precedence over the shared rule limiting tests to changed files.
- The brief's Gemini worker designation was not used: this task was executed by the current Codex harness. Unavailable account/model-effort metadata is explicitly marked unavailable above.

## Verification

| Command                                                                                                                                                                                                                          | Result                                                                                                                                                                                                                                                                         | Observed / not run / could not run here |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------- |
| `git status --short --branch`                                                                                                                                                                                                    | On `feature/progressive-documentation-standard`; initial modifications were the other worker's three SDK type/test files.                                                                                                                                                      | observed                                |
| `git diff --stat`                                                                                                                                                                                                                | Initial diff contained only those SDK files, 95 insertions.                                                                                                                                                                                                                    | observed                                |
| `cat plans/progressive-documentation-standard/briefs/00-shared-rules.md` followed by `cat plans/progressive-documentation-standard/briefs/08b-trust-line.md`                                                                     | Read both completely, in the requested order.                                                                                                                                                                                                                                  | observed                                |
| `free -m`                                                                                                                                                                                                                        | 1837 MB available before test execution; used one worker for the full suite.                                                                                                                                                                                                   | observed                                |
| `pnpm exec prettier --write src/features/docs/components/docs-trust-line.tsx src/features/docs/components/docs-trust-line.test.tsx src/features/docs/components/docs-data.tsx src/features/docs/components/docs-reader.test.tsx` | Exit 0; formatted only changed source/test files.                                                                                                                                                                                                                              | observed                                |
| `pnpm exec vitest run src/features/docs/components/docs-trust-line.test.tsx src/features/docs/components/docs-reader.test.tsx`                                                                                                   | Exit 0; 2 files, 30 tests passed.                                                                                                                                                                                                                                              | observed                                |
| `pnpm exec vitest run src/features/docs --maxWorkers=1`                                                                                                                                                                          | Exit 0; all 19 files and 137 tests passed.                                                                                                                                                                                                                                     | observed                                |
| `pnpm exec eslint src/features/docs/components/docs-trust-line.tsx`                                                                                                                                                              | Exit 0, no findings.                                                                                                                                                                                                                                                           | observed                                |
| `pnpm exec eslint src/features/docs/components/docs-trust-line.tsx src/features/docs/components/docs-trust-line.test.tsx src/features/docs/components/docs-data.tsx src/features/docs/components/docs-reader.test.tsx`           | Exit 0, no findings.                                                                                                                                                                                                                                                           | observed                                |
| `pnpm exec prettier --check src/features/docs/components/docs-trust-line.tsx src/features/docs/components/docs-trust-line.test.tsx src/features/docs/components/docs-data.tsx src/features/docs/components/docs-reader.test.tsx` | Exit 0; all checked files use Prettier formatting.                                                                                                                                                                                                                             | observed                                |
| `git diff --check -- src/features/docs`                                                                                                                                                                                          | Exit 0, no whitespace errors.                                                                                                                                                                                                                                                  | observed                                |
| Root TypeScript/build checks                                                                                                                                                                                                     | Types not checked on this host, per shared host limits. Manually reread null/undefined handling, Unix seconds/number conversions, and asynchronous boundaries; no BigInt or missing-await changes. API and SDK types not checked on this host; those packages were not edited. | not run: forbidden by shared rules      |

## Out-of-scope edits

None. Implementation and tests are within `src/features/docs`; this report is explicitly requested. Other workers' API/SDK modifications were left untouched.

## Not done

None. No `TODO(guidance)` markers were added. Missing verification dates retain the standard empty-date marker described above.

## Notes for the orchestrator

- The existing page payload suffices; no API/SDK follow-up is required for confidence or verification dates.
- Existing reader visibility rules still hide stubs or empty pages where previously hidden; the component nevertheless supports the stub phrase when a unit page is rendered.
- Concurrent API/SDK edits appeared during this work and were not reverted, reformatted or included in the worker's scoped verification.
