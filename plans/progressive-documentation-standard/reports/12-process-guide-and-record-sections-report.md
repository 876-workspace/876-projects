---
brief: 12-process-guide-and-record-sections
status: complete
result: Installed the process guide, docs-loop card, read/write/check core and default instructions, progressive-docs depth and page-writing sections, and recommended documentation sections in Plan, Brief, Small Brief and Implementation Report templates.
worker:
  harness: agy
  account: agy3
  model: Gemini 4 Argon (High)
  effort: high
started: 2026-11-14T19:20:31Z
ended: 2026-11-14T19:31:15Z
attempt: 1
---

# Phase 12 report: Process guide and record sections

## Confirm first findings

- **`cards` entry shape in `sdk/src/guidance/seed.ts`**: Each entry in `cards` (lines 438–485) has `{ slug: string, name: string, summary: string, rules: string[] }`,matching `projects/cards/finish`.
- **Core contract and MCP server instructions locations**: The paragraph starting `"Docs are part of the work"` is defined once in `AGENT_INSTRUCTIONS` (`sdk/src/guidance/agent-instructions.ts` line 22). `sdk/src/guidance/seed.ts` imports `AGENT_INSTRUCTIONS` as the body of `projects/agent-defaults` (`kind: 'core'`; `projects-core` uses the 4-line `MCP_CHARTER`), and `mcp/src/agent-instructions.ts` re-exports `AGENT_INSTRUCTIONS` and `instructionsForProfile` from `@876/projects/guidance/agent-instructions` (where `instructionsForProfile('agent')` composes `${MCP_CHARTER}\n\n${AGENT_INSTRUCTIONS}` for the MCP server instructions). `mcp/src/guidance-instructions.ts` holds only `GUIDANCE_CORE_VERSION = 6`.
- **`report-implementation` `walkthrough` section**: Confirmed present in `sdk/src/guidance/contracts.ts` (lines 551–557) with `key: 'walkthrough'`, `heading: 'How it works now'`, `use: 'required'`, directly after `changes`.
- **How a section's `use` becomes `disabled` for one organization**: `renderTemplateBody(template)` (`sdk/src/guidance/contracts.ts` line 957) filters out sections with `s.use !== 'disabled'`, and templates are seeded in `sdk/src/guidance/seed.ts` as `scopeType: 'organization'` (`scopeId: null`) artifacts (`templates/<key>`) that an organization can override with its own guidance revision. However, there is no programmatic per-organization section `use` override mechanism in `sdk/src/guidance/contracts.ts` or `apps/api` that mutates `DOCUMENT_TEMPLATES` when an organization's Documentation module is off (`apps/api` is also in `forbiddenPaths`). Per prompt instructions ("do all of its steps now"), the three template sections in Step 6 were added with `use: 'recommended'` in `sdk/src/guidance/contracts.ts`; dynamic per-organization `disabled` wiring when the Documentation module is off remains to be filed as an Issue.

## Outcome

Complete. The `projects/process` guide ("A common shape for a delivery") and the `projects/cards/docs-loop` card ("Docs: read, write, check") are seeded in `sdk/src/guidance/seed.ts`. The core contract paragraph in `AGENT_INSTRUCTIONS`, the pre-planning paragraph in `ORCHESTRATOR_INSTRUCTIONS`, and the docs scope paragraph in `WORKER_INSTRUCTIONS` are installed in `sdk/src/guidance/agent-instructions.ts` and surfaced through `mcp/src/agent-instructions.ts`. The `projects/progressive-docs` guide in `sdk/src/guidance/seed.ts` includes `## How much to write` (§2.1), the updated `## Writing a page` (§2.3), and the updated `changeSummary`. The `plan`, `brief`, `brief-small` and `report-implementation` templates in `sdk/src/guidance/contracts.ts` include their `recommended` documentation sections, which produce no findings when omitted.

## Changes

| Path | Change |
| ---- | ------ |
| `sdk/src/guidance/seed.ts` | Added `projects/process` to `guides`, added `projects/cards/docs-loop` to `cards`, and updated `projects/progressive-docs` with §2.1, §2.3, and the new `changeSummary`. |
| `sdk/src/guidance/agent-instructions.ts` | Replaced the "Docs are part of the work" paragraph in `AGENT_INSTRUCTIONS` (§10), inserted the `software_context` / `projects/process` paragraph in `ORCHESTRATOR_INSTRUCTIONS` (§12), and replaced the `Docs are in scope` paragraph in `WORKER_INSTRUCTIONS` (§12). |
| `sdk/src/guidance/contracts.ts` | Added `recommended` documentation sections (§11) to `plan` (`documentation` after `phases`), `brief` (`docs` before `verification`), `brief-small` (`docs` after `done-when`), and `report-implementation` (`docs` after `walkthrough`). |
| `sdk/src/guidance/contracts.test.ts` | Added tests for `projects/process`, `projects/cards/docs-loop`, the new template sections, and completeness evaluation without documentation sections. |
| `mcp/src/vocabulary-instructions.test.ts` | Added assertions for `ORCHESTRATOR_INSTRUCTIONS`, `WORKER_INSTRUCTIONS`, and `instructionsForProfile()`, and updated the `AGENT_INSTRUCTIONS` guide assertion for §10. |
| `sdk/src/guidance/resolver.test.ts` | Added `projects/cards/docs-loop` and `projects/process` to the expected optional guidance slug list. |
| `sdk/src/guidance/seed-cards.test.ts` | Added `projects/cards/docs-loop` to the expected `projects/cards/*` slug list. |

## How it works now

Start at `sdk/src/guidance/agent-instructions.ts`: `AGENT_INSTRUCTIONS`, `WORKER_INSTRUCTIONS` and `ORCHESTRATOR_INSTRUCTIONS` define the bundled fallback and seeded defaults for agent, worker and orchestrator roles, and `instructionsForProfile` composes `MCP_CHARTER` with the profile instructions for the MCP server (`mcp/src/agent-instructions.ts`).
In `sdk/src/guidance/seed.ts#systemGuidanceSeed`, `guides` seeds `projects/process` and the updated `projects/progressive-docs`, `defaults` seeds the three role instruction constants, `cards` seeds `projects/cards/docs-loop`, and `DOCUMENT_TEMPLATES` seeds `templates/<key>`.
In `sdk/src/guidance/contracts.ts#DOCUMENT_TEMPLATES`, `plan`, `brief`, `brief-small` and `report-implementation` declare their `documentation` / `docs` sections with `use: 'recommended'`.
`sdk/src/guidance/contracts.ts#evaluateDocument` and `sdk/src/guidance/contracts.ts#evaluateReport` check only `section.use === 'required'`, so Plans, Briefs and Implementation Reports without a Documentation section return no completeness findings.

## Contracts added or changed

- Seeded guide artifact `projects/process` (`sdk/src/guidance/seed.ts`)
- Seeded card artifact `projects/cards/docs-loop` (`sdk/src/guidance/seed.ts`)
- Updated `AGENT_INSTRUCTIONS`, `ORCHESTRATOR_INSTRUCTIONS`, `WORKER_INSTRUCTIONS` (`sdk/src/guidance/agent-instructions.ts`)
- Added `ContractSection` `documentation` (`use: 'recommended'`) to `plan`, and `docs` (`use: 'recommended'`) to `brief`, `brief-small`, and `report-implementation` (`sdk/src/guidance/contracts.ts`)

## Decisions taken and deviations

- **`brief-small` section placement**: `brief-small` in `sdk/src/guidance/contracts.ts` has no `verification` section (its sections are `goal`, `parent`, `context`, `decisions`, `scope`, `steps`, `agent-text`, `tests`, `done-when`, `not-in-this-brief`, `report`). In `brief`, `docs` sits directly after `done-when` (and directly before `verification`); therefore in `brief-small`, `docs` was placed directly after `done-when` (before `not-in-this-brief`).
- **Per-organization `disabled` wiring**: As noted under "Confirm first findings", no programmatic per-organization section `use` override exists in `sdk/src/guidance/contracts.ts` (and `apps/api` is in `forbiddenPaths`). All template additions in Step 6 were implemented with `use: 'recommended'` as required by the prompt and tests.
- **Single source for `AGENT_INSTRUCTIONS`**: Because `mcp/src/agent-instructions.ts` re-exports `AGENT_INSTRUCTIONS` and `instructionsForProfile` from `sdk/src/guidance/agent-instructions.ts`, replacing the paragraph in `sdk/src/guidance/agent-instructions.ts` updates both the seeded core defaults artifact and the MCP server instructions.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm --filter @876/projects exec vitest run src/guidance` | 6 test files passed, 82 tests passed | Observed |
| `pnpm --filter @876/projects-mcp exec vitest run src/vocabulary-instructions.test.ts src/guidance-tools.test.ts` | 2 test files passed, 13 tests passed | Observed |
| `cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit` | Not run per prompt host limit instruction ("do not run web or API tests or any type-check, this server has 4 GB RAM") | Not run (host 4 GB RAM limit) |
| `grep -c "876 records the work; it does not prescribe" sdk/src/guidance/seed.ts` | `1` | Observed |
| `grep -c "Before you plan or change code, call software_context" sdk/src/guidance/seed.ts` | `1` | Observed |
| `grep -c "Docs are part of the work, in three" sdk/src/guidance/agent-instructions.ts` | `1` | Observed |
| `grep -c "Before you plan, call software_context for the paths" sdk/src/guidance/agent-instructions.ts` | `1` | Observed |
| `grep -c 'Docs are in scope. Read first: the "What' sdk/src/guidance/agent-instructions.ts` | `1` | Observed |
| `grep -c 'The setting "docs depth" from guidance_resolve says how' sdk/src/guidance/seed.ts` | `1` | Observed |
| `grep -c "Start every feature, workflow, business rule and overview" sdk/src/guidance/seed.ts` | `1` | Observed |
| `grep -c "The Software Entities this delivery changes, the pages" sdk/src/guidance/contracts.ts` | `1` | Observed |
| `grep -c "The pages this worker must publish or update," sdk/src/guidance/contracts.ts` | `2` (`brief` and `brief-small`) | Observed |
| `grep -c "Each page published or updated by unit key," sdk/src/guidance/contracts.ts` | `1` | Observed |
| `pnpm exec prettier --write sdk/src/guidance/seed.ts sdk/src/guidance/agent-instructions.ts sdk/src/guidance/contracts.ts sdk/src/guidance/contracts.test.ts sdk/src/guidance/resolver.test.ts sdk/src/guidance/seed-cards.test.ts mcp/src/vocabulary-instructions.test.ts` | Passed | Observed |
| `pnpm exec eslint sdk/src/guidance/seed.ts sdk/src/guidance/agent-instructions.ts sdk/src/guidance/contracts.ts sdk/src/guidance/contracts.test.ts sdk/src/guidance/resolver.test.ts sdk/src/guidance/seed-cards.test.ts mcp/src/vocabulary-instructions.test.ts` | Passed (0 warnings/errors) | Observed |

## Out-of-scope edits

- `sdk/src/guidance/resolver.test.ts`: Test next to `sdk/src/guidance/seed.ts` executed by `vitest run src/guidance`; updated expected sorted optional guidance slugs to include `projects/cards/docs-loop` and `projects/process`.
- `sdk/src/guidance/seed-cards.test.ts`: Test next to `sdk/src/guidance/seed.ts` executed by `vitest run src/guidance`; updated expected `projects/cards/*` slug list to include `projects/cards/docs-loop`.

## Not done

- Per-organization runtime override setting the `documentation` / `docs` template sections' `use` to `'disabled'` when an organization's Documentation module is off: no mechanism exists in `sdk/src/guidance/contracts.ts` (and `apps/api` is in `forbiddenPaths`), so this should be filed as an Issue per "Confirm first".
- Type-checks (`tsc --noEmit`): not run on this 4 GB RAM host per user prompt.

## Notes for the orchestrator

- When merging with Phase 7c (`07c-documentation-briefs-and-first-map`), both touch `sdk/src/guidance/seed.ts` (`projects/progressive-docs`) and `sdk/src/guidance/contracts.ts` (`DOCUMENT_TEMPLATES`). Phase 12 edited `changeSummary`, inserted `## How much to write` after `## The loop`, and replaced `## Writing a page`, leaving `## Starting a project` untouched for Phase 7c.

## Orchestrator review (attempt 1)

Built on the second server (branch `lane-b`, agy3 on Gemini 4 Argon high), fetched over ssh and applied here. Re-run by the orchestrator (observed): `src/guidance` 6 files / 82 tests passed; MCP `vocabulary-instructions` 2 passed. Checked against the runbook's review points: the process guide has no "must" or "required"; guide bodies match `guidance/agent-text.md` line for line (metadata lines are stored as structured fields); the Plan, Brief, Small Brief and Report documentation sections are `recommended`; the heading "Docs you must publish" is specified by `agent-text.md` §11. Not run: type-checks (host OOM). Merge order note: this phase landed before 7c; 7c's guide edits must be rebased onto it.
