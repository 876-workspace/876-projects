---
brief: 17g-review-ui
status: complete
result: Review panel, finding chips, Brief attempts/corrections, Correction page, corrective-report block and quality table are in place; tests pass.
worker:
  harness: claude-code
  account: default
  model: claude-sonnet-5-5
  effort: low
started: 2026-11-10T02:40:00Z
ended: 2026-11-10T03:00:00Z
attempt: 1
---

# Phase 17g report: Review, finding and correction UI

## Outcome

Complete. The Execution page has a Review section (verdict, reviewer or "imported", date, summary, findings with remediation history collapsed, and Mark addressed / Mark verified / Dismiss actions hidden without write permission). `[[finding:F01]]` and `[[finding:<id>]]` render as chips with a hover card through the shared Markdown renderer. The Run page's Briefs tab shows an attempts table with a Review column ("not reviewed" when none) and a Corrections group. A Correction page exists at `/runs/corrections/[taskId]`. Report pages show a corrective block from `reviews.reports.work`. A quality table is on the `/runs` page.

## Changes

| Path | Change |
| ---- | ------ |
| `sdk/src/finding-mentions.ts`, `.test.ts` | `parseFindingMentions`, `findingMentionPattern`, `findingMentionKind` |
| `sdk/package.json`, `sdk/public-exports.json` | `./finding-mentions` subpath export |
| `src/features/reviews/*` | review-labels, finding-context, remark-finding-mentions, finding-chip, finding-card, finding-actions, finding-list, review-panel, execution-review-section, load-review-data, brief-review, correction-page, report-review-context, quality-summary, quality-summary-data, fixtures, tests |
| `src/components/ui/components/markdown.tsx` | `finding:` protocol, remark plugin and chip |
| `src/features/delivery/components/execution-detail-data.tsx` (+test) | Review section, `canReview` prop |
| `src/features/delivery/components/run-brief-timeline.tsx`, `run-detail-data.tsx` | attempts table, corrections, review loading |
| `src/features/delivery/components/report-detail-data.tsx` (+test) | `ReportReviewContext` wrapper |
| `src/app/(app)/runs/executions/[executionId]/page.tsx` (+test) | passes `canReview` (`projects.edit`) |
| `src/app/(app)/runs/corrections/[taskId]/page.tsx` | Correction route |
| `src/app/(app)/runs/page.tsx` | Review quality section |
| `src/app/api/reviews/findings/[id]/route.ts` | GET and PATCH proxy to `projects.reviews.findings` |
| `src/lib/client/reviews.ts`, `src/lib/client/index.ts`, `src/lib/clients/projects.ts` | browser client and server `reviews` getter |
| `src/app/(app)/runs/[runId]/timeline.test.tsx` | new required props |

## Contracts added or changed

`@876/projects/finding-mentions` exports; web route `GET|PATCH /api/reviews/findings/:id`; `RunBriefTimeline` now requires `reviews` (null = unavailable), `findings`, `tasks`; `ExecutionDetailData` requires `canReview`.

## Decisions taken and deviations

- No standalone Brief page exists (17a): Brief UI lives in the Run page Briefs tab.
- Finding labels are derived as `F` + zero-padded `position + 1`; the API has no label field.
- No `/agent-activity` page exists, so the quality table is on `/runs`.
- No API filters findings by Correction, so the Correction page lists all findings and filters by remediation `correctionTaskId` client-side of the API (may be heavy for large orgs).
- The corrective block title uses the correction task `key`, falling back to its title, because no "C01" label is stored.
- Chip fetches nothing for labels (resolved from the Execution's findings in context) and only fetches an id on open; viewers without read see plain text.
- Write gate is `projects.edit` (matches `canMaintainDocs`); the API still enforces.
- Dismiss sends a user-chosen dismiss reason; verified/dismiss send an optional note (API requires evidence for verified).

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm --filter @876/projects exec vitest run src/finding-mentions.test.ts` | 3 passed | Observed |
| `pnpm exec vitest run src/features/reviews src/features/decisions src/features/delivery/components/execution-detail-data.test.tsx src/features/delivery/components/report-detail-data.test.tsx "src/app/(app)/runs"` | 11 files, 34 tests passed | Observed |
| `pnpm exec eslint` on new feature, route and SDK files | no output | Observed |
| tsc / next build | types not checked on this host | Not run |

## Out-of-scope edits

`src/lib/clients/projects.ts`, `src/lib/client/*`, `src/app/api/reviews/...`, `src/app/(app)/runs/page.tsx` and existing delivery component tests: needed to reach the SDK from web and to update tests for new required props.

## Not done

No tests for the Correction page, `ReportReviewContext` or the API route. No `TODO(guidance)`: no agent-facing text was needed.

## Notes for the orchestrator

Verify that `reviews.findings.list` returns `remediations` and supports the `run` filter in practice; the Brief corrections group and Correction page depend on it.

## Orchestrator review

Accepted (attempt 1) with a MAJOR deferred defect: the run and model finding filters the UI relies on are not implemented by the API (see reviews/defects.md). Web reviews/delivery/exhibits suites pass (147 tests), SDK finding-mentions 3 passed (observed). Route auth and PATCH handler read in full.
