---
brief: 08b-phase-draft-walkthrough
status: complete
result: Phase drafts include bounded walkthroughs from completed implementation reports before changed paths.
worker:
  harness: Codex
  account: unknown
  model: GPT-6
  effort: high
started: 2026-11-14T01:17:22Z
ended: 2026-11-14T01:21:00Z
attempt: 1
---

# Phase 8b report: The phase draft carries How it works now

## Outcome

Complete. The draft includes completed implementation report walkthroughs under Brief titles, with the Execution session title as fallback.
The shared heading parser recognizes the canonical heading and its configured synonyms, excluding headings inside code fences.
Missing sections are skipped. Each explanation is capped at 4,000 characters and the draft at 16,000 characters, with the specified overflow markers.
Nothing is persisted and the MCP description is unchanged.

## Changes

| Path | Change |
| ---- | ------ |
| apps/api/src/modules/delivery/delivery.phase-docs-draft.ts | Extract and render walkthroughs before changed paths. |
| apps/api/src/modules/delivery/delivery.phase-docs-draft.repository.ts | Include completed final implementation report bodies and titles. |
| apps/api/src/modules/delivery/delivery.phase-docs-draft.test.ts | Cover builder data flow, two reports, synonyms, absence, fences and size limits. |
| mcp/src/planning-tools.test.ts | Verify both walkthroughs pass through the tool unchanged. |

## How it works now

Read `delivery.phase-docs-draft.ts#buildPhaseDocsDraft` first.
`planning-tools.ts` calls the existing SDK operation and returns its computed draft.
`buildPhaseDocsDraft` resolves the phase and reads its Issues, accepted Decisions and completed Executions.
`delivery.phase-docs-draft.repository.ts#listCompletedExecutions` now selects final implementation reports with result `completed`, plus Brief/session titles.
`buildPhaseDocsDraft` passes their bodies to `renderPhaseDocsDraft` in existing Execution order and report sequence order.
`renderPhaseDocsDraft` uses `findTemplate` for the walkthrough heading/synonyms and `extractSections` for the body.
It omits empty sections and caps long sections at a complete line, followed by the specified cut marker.
It inserts `## How it works now` immediately before `## Changed paths`, retaining room for the remaining existing parts.
It stops at the total size limit and adds the report-list marker when more walkthroughs remain.

## Contracts added or changed

Internal `PhaseDocsDraftInput.walkthroughs`: `{ title: string; bodyMarkdown: string }[]`.
`DOCS_DRAFT_MAX_MARKDOWN = 16000`.
Repository Execution projection includes `brief.title`, `sessionTitle`, and final completed implementation `reports.bodyMarkdown`.
No public tool, SDK or API response shape changes.

## Decisions taken and deviations

The named builder was found and scope narrowed to it, its repository and tests. Its original part order was objective, Issues, accepted Decisions, completed work summaries, changed paths and page suggestions.
The original read had only `reportSummary`, not report bodies.
There was no numeric whole-draft size bound to preserve: only count and individual-text limits. A 16,000-character bound now limits additions and the final output.
Existing latest-five-Execution selection remains; completed reports within those Executions are ordered by sequence. Executions without summary text are no longer excluded when their stored report contains the walkthrough.
The stored Execution title field is `sessionTitle`; the id is the last fallback if neither title exists.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/delivery.phase-docs-draft.test.ts` | 8 tests passed, including the builder test. | observed |
| `pnpm --filter @876/projects-mcp exec vitest run src/planning-tools.test.ts` | 36 tests passed. | observed |
| `pnpm exec prettier --write apps/api/src/modules/delivery/delivery.phase-docs-draft.ts apps/api/src/modules/delivery/delivery.phase-docs-draft.repository.ts apps/api/src/modules/delivery/delivery.phase-docs-draft.test.ts apps/api/src/modules/delivery/index.ts mcp/src/planning-tools.test.ts` | Passed. | observed |
| `pnpm exec prettier --write apps/api/src/modules/delivery/delivery.phase-docs-draft.test.ts` | Passed after adding the builder test. | observed |
| `pnpm exec eslint apps/api/src/modules/delivery/delivery.decision-targets.test.ts apps/api/src/modules/delivery/index.ts apps/api/src/modules/delivery/delivery.phase-docs-draft.ts apps/api/src/modules/delivery/delivery.phase-docs-draft.repository.ts apps/api/src/modules/delivery/delivery.phase-docs-draft.test.ts mcp/src/planning-tools.test.ts` | Exit 0. | observed |
| Root, SDK, API type checks | types not checked on this host. Manually reviewed null/undefined, BigInt and await handling. | not run (shared host rules) |

## Out-of-scope edits

`delivery.phase-docs-draft.repository.ts`: the named builder's data source lacked report bodies, so its projection needed extending.

## Not done

none

## Notes for the orchestrator

No commits. The report parser takes explicit heading names; synonyms come from the existing report template rather than a duplicated heading list.

## Orchestrator review (attempt 1)

Diff read; scoped tests pass (observed). Not run: DB integration, SDK/API type checks (host limit).
