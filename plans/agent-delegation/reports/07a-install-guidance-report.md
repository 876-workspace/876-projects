# Phase 07a report — Install the guidance texts

Status: complete
Worker: Antigravity / Gemini 3.8 Flash (High) / pro
Started: 2026-11-09T02:02:42Z Ended: 2026-11-09T02:22:30Z

## Summary

Installed the orchestrator-written guidance verbatim across the SDK, MCP server, and vocabulary docs in accordance with Parent brief 07 §A.
Updated the four bundled instruction constants (`MCP_CHARTER`, `AGENT_INSTRUCTIONS`, `WORKER_INSTRUCTIONS`, `ORCHESTRATOR_INSTRUCTIONS`) and replaced `projects/workflows` with the new body and summary.
Added the new `projects/delegation` guide and five troubleshooting seed artifacts (`projects/troubleshooting/*`) into `sdk/src/guidance/seed.ts`, which are drafted by `syncSeed` and resolved by tool and error code.
Added the `delegation-started` card delivery trigger across SDK schemas and MCP proxy interception (`withCardDelivery`), delivering `projects/cards/delegation` on the first successful `delegate` tool invocation.
Updated the `brief` definition in `sdk/src/vocabulary.ts` to reflect bounded reusable assignments with retries on the same Brief, regenerated `docs/projects/modern-work-vocabulary/terminology.md`, and updated test suites to assert the new guidance story.

## Changes

| Path                                                     | Change                                                                                                                                                |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sdk/src/guidance/agent-instructions.ts`                 | Replaced `MCP_CHARTER`, `AGENT_INSTRUCTIONS`, `WORKER_INSTRUCTIONS`, and `ORCHESTRATOR_INSTRUCTIONS` with verbatim orchestrator text.                 |
| `sdk/src/guidance/seed.ts`                               | Updated `projects/workflows` guide and `projects/cards/*` entries, added `projects/delegation` guide and `troubleshooting` seed array.                |
| `sdk/src/guidance/delivery.ts`                           | Added `delegation-started` to `guidanceDeliveryTriggerSchema` and `TRIGGER_CARDS` delivering `projects/cards/delegation`.                             |
| `mcp/src/card-delivery.ts`                               | Added `delegation-started` trigger mapping for `delegate` and included `delegate` in tool interception in `withCardDelivery`.                         |
| `mcp/src/vocabulary-instructions.ts`                     | Replaced "Agent workflow reports" paragraph in `PROGRESSIVE_DOCS_GUIDANCE` verbatim from `guidance/guides/agent-workflow-reports.md`.                 |
| `sdk/src/vocabulary.ts`                                  | Updated `brief` definition and `agentDefinition` to reflect reusable assignments and same-Brief retries.                                              |
| `docs/projects/modern-work-vocabulary/terminology.md`    | Regenerated from `sdk/src/vocabulary.ts`.                                                                                                             |
| `mcp/src/card-delivery.test.ts`                          | Added tests for `delegate` mapping to `delegation-started` and tool interception.                                                                     |
| `mcp/src/vocabulary-instructions.test.ts`                | Updated assertions to verify the new guidance content (no `agent run`, no `predecessorBriefId` in orchestrator instructions/workflows).               |
| `sdk/src/vocabulary.test.ts`                             | Updated assertion for capitalized `Avoid "goal"` in Brief agent definition.                                                                           |
| `sdk/src/guidance/resolver.test.ts`                      | Added `projects/delegation` to optional resolution test; added tests asserting resolution of seeded troubleshooting artifacts by tool and error code. |
| `sdk/src/guidance/seed-cards.test.ts`                    | Added tests verifying 5 troubleshooting seed artifacts and word limits.                                                                               |
| `apps/api/src/modules/guidance/guidance.deliver.test.ts` | Added test for `delegation-started` delivering `projects/cards/delegation`.                                                                           |
| `apps/api/src/modules/guidance/guidance.service.test.ts` | Added test verifying `syncSeed` drafts troubleshooting artifacts without auto-publishing non-cards.                                                   |

## Contracts added or changed

- **Guidance Delivery Triggers**: Added trigger `'delegation-started'` in `guidanceDeliveryTriggerSchema` and `TRIGGER_CARDS` (`sdk/src/guidance/delivery.ts`), delivering `projects/cards/delegation`.
- **Guidance Seed Artifacts**:
  - `projects/delegation` (guide, optional enforcement, drafted).
  - `projects/troubleshooting/delegate-environment` (troubleshooting, recommended, tools: `['delegate']`, errorCodes: `['projects/workspace-missing', 'projects/workspace-not-installed', 'projects/mcp-unavailable']`).
  - `projects/troubleshooting/delegate-harness` (troubleshooting, recommended, tools: `['delegate']`, errorCodes: `['projects/invalid-model', 'projects/harness-unavailable', 'projects/auth-required', 'projects/access-unsupported']`).
  - `projects/troubleshooting/route-suspended` (troubleshooting, recommended, tools: `['delegate']`, errorCodes: `['projects/route-suspended']`).
  - `projects/troubleshooting/brief-attempts` (troubleshooting, recommended, tools: `['brief_context', 'delegate']`, errorCodes: `['projects/brief-attempt-conflict', 'projects/brief-closed', 'projects/execution-brief-run-mismatch']`).
  - `projects/troubleshooting/process-ownership` (troubleshooting, recommended, tools: `['delegation_cancel']`, errorCodes: `['projects/not-process-owner', 'projects/runtime-status-terminal']`).
- **Vocabulary**:
  - `brief`: definition: "A bounded, reusable assignment. Each Execution assigned to it is one attempt; retries reuse the Brief."
  - `brief`: agentDefinition: "Brief is the input to an Execution; a retry is a new Execution on the same Brief, not a new Brief. Avoid \"goal\" in Brief copy (use objective)."

## Decisions taken during implementation

- **Guidance constant character counts**:
  - `MCP_CHARTER`: 553 chars before -> 817 chars after.
  - `AGENT_INSTRUCTIONS`: 1466 chars before -> 2057 chars after.
  - `WORKER_INSTRUCTIONS`: 1440 chars before -> 1967 chars after.
  - `ORCHESTRATOR_INSTRUCTIONS`: 3804 chars before -> 3329 chars after.
- **`projects/daemon-error` and `projects/daemon-unreachable`**: Checked `plans/agent-delegation/guidance/errors.md`. The file does not define rows for `projects/daemon-error` or `projects/daemon-unreachable`. Per instructions, rows were not added, and `TODO(guidance)` is recorded below.
- **Vocabulary version**: `VOCABULARY_VERSION` was left at 5 because tests did not require a version bump for the `brief` definition update.
- **Existing tool descriptions mentioning removed behaviour**:
  - `mcp/src/agent-session-tools.ts`: `parent` parameter description currently reads `'Immediate parent session id; child shares its Run and Issue.'`. Since `guidance/tools.md` did not supply an updated description for this parameter, a `TODO(guidance)` is recorded below.

## Verification

| Command                                                                                                                                                                                           | Result                            | Observed / not run / could not run here |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- | --------------------------------------- |
| `pnpm --filter @876/projects exec vitest run src/guidance src/vocabulary.test.ts`                                                                                                                 | 6 files passed, 45 tests passed   | Observed                                |
| `pnpm --filter @876/projects-mcp exec vitest run src/guidance-hygiene.test.ts src/vocabulary-instructions.test.ts src/card-delivery.test.ts src/live-guidance.test.ts src/guidance-tools.test.ts` | 5 files passed, 32 tests passed   | Observed                                |
| `pnpm --filter @876/projects-api exec vitest run src/modules/guidance/guidance.deliver.test.ts src/modules/guidance/guidance.service.test.ts`                                                     | 2 files passed, 19 tests passed   | Observed                                |
| `cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit`                                                                   | Clean exit (code 0)               | Observed                                |
| `pnpm exec prettier --write <changed files>`                                                                                                                                                      | Clean formatting on changed files | Observed                                |
| `pnpm exec eslint <changed files>`                                                                                                                                                                | 0 errors, 0 warnings              | Observed                                |
| `tsc --noEmit` for web root, `apps/api`, `sdk`                                                                                                                                                    | Skipped per shared rules §4       | Not run (host memory limits)            |

## Out-of-scope edits

none

## Not done / remaining work

- `TODO(guidance)`: Add rows for `projects/daemon-error` and `projects/daemon-unreachable` in `guidance/errors.md` and error tables if required by subsequent phases.
- `TODO(guidance)`: Provide updated description text for `parent` in `session_start` to eliminate `'child shares its Run and Issue'`.
- Next chunks in Phase 07: Chunk 07b (Default MCP profile per §B), Chunk 07c (Documentation per §C).

## Notes for later phases

- When running `syncSeed` during API deployment, `projects/troubleshooting/*` and `projects/delegation` will arrive as drafts; `projects/cards/*` publish automatically to canary and stable.
- `withCardDelivery` in `mcp/src/card-delivery.ts` now proxies `delegate` and triggers `delegation-started`.

## Orchestrator review

Verdict: **accepted with fixes** (2026-11-09).
- Verified verbatim: every line of `MCP_CHARTER`, `AGENT_INSTRUCTIONS`, `WORKER_INSTRUCTIONS`, `ORCHESTRATOR_INSTRUCTIONS` appears in `guidance/`.
- TODO(guidance) filled by the orchestrator: `projects/daemon-unreachable` and `projects/daemon-error` rows in `guidance/errors.md` (installed in `mcp/src/delegate-tools.ts`); `session_start.parent` description in `guidance/tools.md` (installed in `mcp/src/agent-session-tools.ts`).
- Full MCP suite surfaced stale tests from Phases 05–07: agent profile now 36 tools; schema budget 40000 → 45000 (four `delegate*` tools); word budgets AGENT 300 → 320, WORKER 210 → 320 (new texts are 302/307 words); worker-text assertions match the new text; `setup()` mocks `notices.list` (the appender's forced check after `session_*` hit the 5 s test timeout).
Checks (observed): MCP full suite 72 files, 677/677; MCP `tsc --noEmit` exit 0.
