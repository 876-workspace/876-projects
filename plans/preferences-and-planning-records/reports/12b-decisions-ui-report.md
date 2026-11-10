---
brief: 12b-decisions-ui
status: complete
result: Decision mentions render as chips with hover cards everywhere Markdown is rendered, with a record page and an All decisions log.
worker:
  harness: agy
  account: default
  model: claude-sonnet-5.5
  effort: medium
started: 2026-11-09T22:40:56Z
ended: 2026-11-09T22:53:30Z
attempt: 1
---

# Phase 12b report: Decision chips, hover cards, record page and log

## Outcome

Complete. `[[decision:…]]` mentions become `decision:` links via a remark plugin, and the shared `Markdown` renderer maps them to `DecisionChip`. The chip fetches `/api/decisions/resolve` on first hover, focus or tap and shows `DecisionCard`. A record page exists at `/projects/[projectId]/decisions/[decisionId]`. The Decisions page has an "All decisions" tab (`?view=all`) with status and plan filters. The inbox shows display ids and links titles to the record page.

## Changes

| Path | Change |
| ---- | ------ |
| `sdk/src/decision-mentions.ts` | Added exported `decisionMentionPattern()` (fresh global regex copy) so the plugin shares the pattern. |
| `src/components/ui/components/markdown.tsx` | Added plugin, `a` mapping to `DecisionChip`, `decision:` allowed in `safeUrl`. |
| `src/features/decisions/remark-decision-mentions.ts` | New plugin (no new dependency; local minimal node types, skips code, inlineCode, link). |
| `src/features/decisions/decision-context.tsx` | New `DecisionContext` (`{ projectId?: string }`). |
| `src/features/decisions/decision-chip.tsx`, `decision-card.tsx`, `decision-status.ts` | Chip, card, shared status label and tone. |
| `src/features/decisions/decision-record-view.tsx`, `decision-log.tsx` | Record sections and log. |
| `src/app/api/decisions/resolve/route.ts` | New GET route. |
| `src/app/(app)/projects/[projectId]/decisions/[decisionId]/page.tsx` | New record page. |
| `src/app/(app)/projects/[projectId]/decisions/page.tsx` | Inbox / All decisions tabs. |
| `src/features/projects/decisions/decision-inbox-view.tsx` | Display ids, title links, status label from shared helper. |
| Tests | `remark-decision-mentions.test.ts`, `decision-chip.test.tsx`, `decision-record-view.test.tsx`, `decision-log.test.tsx`, `resolve/route.test.ts`. |

## Contracts added or changed

- `GET /api/decisions/resolve?planKey&number&projectId` returns `{ data: { id, displayId, planKey, title, status, decisionMarkdown (400 chars), supersededBy: { displayId } | null, href }, error: null }`; 404 `Decision not available.` when not found or in another project.
- SDK export `decisionMentionPattern` from `@876/projects/decision-mentions`.
- Page `?view=all` search param.

## Decisions taken and deviations

- Plans have no key field in the SDK, so the route finds the plan by listing project decisions (all statuses) matching number and, when given, planKey (case-insensitive), then calls `byNumber` with that plan id. A number-only mention matching several plans resolves to the first.
- Link label keeps the text as written (`8` for `[[decision:8]]`).
- `DecisionContext` and status helpers sit in their own files under `src/features/decisions/`.
- Record page "decided by" shows "by an agent session" or "by a person" because only ids are available.
- `ProjectBreadcrumb` existing `section` prop used on the record page.
- User-facing strings in the brief are copied exactly. Strings the brief did not give (for example "No links yet.", "No decisions match these filters.") are my own UI copy, not agent-facing text.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm exec vitest run src/features/decisions src/components/ui/components src/app/api/decisions src/features/projects/decisions` | 49 files, 452 tests passed | observed |
| `pnpm --filter @876/projects exec vitest run` (SDK full) | 195 files, 1742 tests passed | observed |
| `pnpm exec vitest run` (web full) | 675 files, 4624 tests passed | observed |
| `pnpm exec eslint` on changed files | no output; I did not read the exit code separately | observed |
| tsc for web root and sdk | types not checked on this host | not run |

## Out-of-scope edits

- `sdk/src/decision-mentions.ts`: export of the mention pattern, as the brief allowed.

## Not done

none

## Notes for the orchestrator

- The `app/(app)/.../decisions` page has no component test; the brief's listed tests are covered by feature and route tests.
- Decision display ids are `D08` form; the log composes `PLANKEY/D08`.

## Orchestrator review (attempt 1)

Verdict: accepted
### Findings
none. The resolve route requires `projects.view`, checks the decision belongs to the requested project and returns a generic not-found otherwise; the shared Markdown renderer only adds the `decision:` link scheme and the remark plugin.
Checks: `vitest run src/features/decisions src/components/ui` (web) — 59 files, 526 passed — observed; web types and Next build — not run (host limit)
