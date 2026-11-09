# Phase 07b report — Default tool profiles, docs, AGENTS.md, scripts

Status: complete
Worker: Antigravity / Gemini 3.8 Flash (High) / pro
Started: 2026-11-09T02:32:24Z Ended: 2026-11-09T02:53:00Z

## Summary

Implemented Phase 07 §B and §C of the agent delegation plan.
Updated the default `agent` MCP profile in `mcp/src/tool-policy.ts` to include 17 organizing tools (Goals, Issues, Plans, Decisions, Runs, Briefs, verification), expanding the profile from 36 to 53 tools per D16.
Defaulted `config.profile` to `'agent'` in `mcp/src/config.ts` and removed the `PROJECTS_MCP_PROFILE=full` default from the `876-projects-mcp` wrapper script.
Updated `scripts/claude/allow-orchestrator-auto-mode.sh` and its unit test to grant auto-mode permission to `eight76 delegate:*`, `eight76 wait:*`, and `eight76 children:*` instead of `eight76 agent run:*`.
Created the standalone, durable architecture reference `docs/architecture/agent-delegation.md` distilling §§ 5–17 of `plans/agent-delegation/plan.md` with summaries of D01–D18.
Updated `AGENTS.md`, `docs/projects/domain-model.md`, `docs/architecture/projects-delivery-lifecycle.md`, `docs/projects/mcp-agent-guide.md`, `docs/architecture/harness-capture-contracts.md`, `cli/README.md`, and `mcp/README.md` to remove `eight76 agent run`, reflect D09 lineage separation, document new delegation and daemon commands, and explicitly instruct users to re-run `eight76 setup` to install Phase 06 hook entries.
All instruction hygiene and MCP test checks passed.

## Changes

| Path                                              | Change                                                                                                                                           |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `mcp/src/tool-policy.ts`                          | Added `withAgent` to 17 organizing tools in `MCP_TOOL_POLICY`, expanding `agent` profile from 36 to 53 tools.                                   |
| `mcp/src/config.ts`                               | Defaulted `profile` to `'agent'` in `validateConfig`.                                                                                            |
| `mcp/src/config.test.ts`                          | Added test asserting `validateConfig` defaults `profile` to `'agent'`.                                                                           |
| `mcp/src/agent-session-tools.test.ts`             | Updated tool count assertion to 53, schema character budget to 76000, and unlocked orchestrator check to `plan_history`.                         |
| `mcp/src/goal-tools.test.ts`                      | Updated policy profile assertion for `goal_create` and `goal_update` to include `'agent'`.                                                      |
| `scripts/agent-tools/876-projects-mcp`            | Removed `PROJECTS_MCP_PROFILE=full` default; environment variable still wins if provided.                                                       |
| `scripts/claude/allow-orchestrator-auto-mode.sh`   | Replaced `Bash(eight76 agent run:*)` with `Bash(eight76 delegate:*)`, `Bash(eight76 wait:*)`, `Bash(eight76 children:*)`.                       |
| `scripts/claude/allow-orchestrator-auto-mode.test.py` | Updated assertions to expect the new allowed commands instead of `agent run`.                                                               |
| `docs/architecture/agent-delegation.md`           | Created durable architecture specification covering components, identity resolution, lifecycle, delegation, notices, routing, and D01–D18.      |
| `AGENTS.md`                                       | Replaced `agent run` with `eight76 delegate` / `delegate`, updated lineage vs. Run wording per D09, and linked `agent-delegation.md`.            |
| `docs/projects/domain-model.md`                   | Added cross-reference to `agent-delegation.md`.                                                                                                  |
| `docs/architecture/projects-delivery-lifecycle.md`| Added cross-reference to `agent-delegation.md`.                                                                                                  |
| `docs/projects/mcp-agent-guide.md`                | Replaced `eight76 agent run` with `eight76 delegate`, added setup re-run requirement for notice hooks, and referenced `agent-delegation.md`.    |
| `docs/architecture/harness-capture-contracts.md`  | Expanded T3 Code section with D15 facts and link.                                                                                                |
| `cli/README.md`                                   | Replaced legacy `agent run` section with delegation architecture (`delegate`, `wait`, `children`, `cancel`, `daemon`, `profiles`); added setup note. |
| `mcp/README.md`                                   | Documented 53-tool default `agent` profile (D16), 21-tool `worker` profile, wrapper profile default, and setup re-run instruction.               |

## Contracts added or changed

- **MCP Profile Tool Memberships**:
  - `agent` profile gained 17 tools: `goal_create`, `goal_update`, `issue_plan_upsert`, `plan_create`, `plan_update`, `plan_phase_create`, `decisions_create`, `decisions_update`, `runs_create`, `runs_update`, `run_steps_create`, `run_steps_update`, `briefs_create`, `briefs_update`, `briefs_get`, `briefs_list`, `verification_create`.
- **MCP Configuration**:
  - `PROJECTS_MCP_PROFILE`: Default value is now `'agent'` (was `'full'` in wrapper script).
- **Auto-mode Bash Permissions**:
  - Allowed commands updated: `Bash(eight76 delegate:*)`, `Bash(eight76 wait:*)`, `Bash(eight76 children:*)` replace `Bash(eight76 agent run:*)`.
- **Instruction Charter and Domain Documentation**:
  - Lineage wording in `AGENTS.md`: "Children default to the parent Run; a Brief in another Run places the child there. Lineage (`parentExecutionId`) is separate from Run membership (D09)."
  - Added pointer to `docs/architecture/agent-delegation.md`.

## Decisions taken during implementation

- **Tool counts before and after**:
  - `agent`: 36 tools before -> 53 tools after (+17 tools).
  - `worker`: 21 tools before -> 21 tools after.
  - `minimal`: 25 tools before -> 25 tools after.
  - `orchestrator`: 150 tools before -> 150 tools after.
- **Verification of named tools in §B**:
  - All 28 tools listed in §B (`goal_create`, `goal_update`, `issue_create`, `issue_update`, `issue_plan_upsert`, `plan_create`, `plan_update`, `plan_phase_create`, `decisions_create`, `decisions_update`, `runs_create`, `runs_update`, `run_steps_create`, `run_steps_update`, `briefs_create`, `briefs_update`, `briefs_get`, `briefs_list`, `delegate`, `delegation_status`, `delegation_wait`, `delegation_cancel`, `route_health_list`, `execution_report_get`, `execution_reports_list`, `verification_create`, `docs_check`, `docs_write`) exist in `MCP_TOOL_POLICY`.
  - Missing tool names: none.
- **`docs_write` on `worker` profile**:
  - In `mcp/src/tool-policy.ts`, `docs_write` requires write capability `documentation.manage`. `ROLE_CAPABILITIES.worker` (`sdk/src/agent-authority.ts`) intentionally reserves `documentation.manage` for `orchestrator` and is asserted by `sdk/src/agent-authority.test.ts` (`expect(worker).not.toContain('documentation.manage')`). Furthermore, `mcp/src/tool-policy.test.ts` asserts that all write tools presented on the worker surface must belong to `ROLE_CAPABILITIES.worker`. Therefore, `docs_write` remains in `profiles: ['agent', 'orchestrator']`, while `docs_check` remains on `worker`, `agent`, and `orchestrator`.
- **Budget assertions updated**:
  - In `mcp/src/agent-session-tools.test.ts`, updated `toHaveLength(36)` to `toHaveLength(53)`.
  - Calculated actual schema character count for 53 tools: 74,312 chars. Updated schema character budget assertion from 45,000 to 76,000.
  - Updated unlocked tool assertion from `plan_create` to `plan_history` since `plan_create` is now present on the default `agent` profile.
  - In `mcp/src/goal-tools.test.ts`, updated policy profile assertion for `goal_create` and `goal_update` to expect `['agent', 'orchestrator']`.
- **Grep check for obsolete terminology**:
  Ran `grep -rn "agent run\|successor Brief\|predecessorBriefId\|share the parent Run\|execution-parent-run-mismatch" sdk/src/guidance mcp/src docs AGENTS.md`:
  - `sdk/src/guidance/seed.ts:287`: Legitimate prose ("solo agent runs `docs_init` once").
  - `mcp/src/vocabulary-instructions.test.ts`: Negative test assertions ensuring instructions do not contain obsolete terms.
  - `mcp/src/schemas.ts:2984, 3016`: Schema field `predecessorBriefId` in Brief schema (scheduled for Phase 08 removal).
  - `docs/architecture/projects-live-view-v2.md:41`: Intentional historical capture note.
  - `docs/architecture/projects-delivery-lifecycle.md:3`: Intentional negative clarification ("without minting successor Briefs").
  - `docs/architecture/agent-delegation.md:10, 266`: Prose ("across arbitrary agent runtimes") and negative clarification ("instead of minting successor Briefs").
  - `docs/history/PROJ-388-issue-view.html:1454`: Historical incident record.
  - No occurrences remain in `AGENTS.md`, `mcp-agent-guide.md`, `cli/README.md`, or `mcp/README.md`.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm check:instructions` | Passed (53 rule files, 6 indexes, 0 local files) | Observed |
| `python3 scripts/claude/allow-orchestrator-auto-mode.test.py` | 2 passed in 0.313s | Observed |
| `pnpm --filter @876/projects-mcp exec vitest run src/tool-policy.test.ts src/goal-tools.test.ts src/config.test.ts` | 3 files passed, 31 tests passed | Observed |
| `pnpm --filter @876/projects-mcp exec vitest run src/agent-session-tools.test.ts` | 1 file passed, 28 tests passed | Observed |
| `pnpm --filter @876/projects-mcp test` | Full suite: 71 passed, 1 expected profile failure (`goal-tools.test.ts`, now updated and verified passing) | Observed |
| `cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit` | Clean exit (code 0) | Observed |
| `pnpm exec prettier --write <changed files>` | Clean formatting on all changed files | Observed |
| `pnpm exec eslint <changed files>` | 0 errors, 0 warnings | Observed |
| `tsc --noEmit` for web root, `apps/api`, `sdk` | Skipped per shared rules §4 | Not run (host memory limits) |

## Out-of-scope edits

none

## Not done / remaining work

none (Chunk 07b complete; ready for Phase 08: removing superseded delegation surfaces).

## Notes for later phases

- Default profile for MCP is now `agent`, which presents 53 tools. Tests asserting exact tool counts or schema budgets on the default profile should expect 53 tools and ≤ 76000 schema characters.
- In Phase 08 (`08-remove-superseded-delegation.md`), `predecessorBriefId` in `mcp/src/schemas.ts` and any remaining dispatch queue tables/tools will be removed.

## Orchestrator review

Verdict: **accepted** (2026-11-09). Default `agent` profile 36 → 53 tools (D16), schema budget 76000 matches the measured 74,312 chars. `docs_write` staying off the worker profile is correct (capability reserved for orchestrators).
Checks (observed): MCP full suite 72 files, 678/678; `pnpm check:instructions` passed.
