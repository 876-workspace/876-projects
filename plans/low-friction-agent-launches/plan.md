# Low-friction agent launches

Project: PROJ
Issue: PROJ-1271
Goal: Low-friction agent launches

## Summary

On 24 December 2026 one delivery lost hours to launches that failed, stopped or landed in the wrong place, and the live view could not say which tool ran many of the sessions. This plan repairs the launch path, the session records and the 876 tools that agents use.

What was measured that day:

| Finding | Evidence |
| --- | --- |
| Sessions with no harness | 92 of the 206 most recent; 91 are parent sessions that `eight76 run` created by itself |
| One tool under two names | `grok-build` 56 and `grok` 34; `claude` 15 and `claude-code` 9 |
| Fleet board updates refused | 177 refusals in one machine's log, 728 in the other's, all `Unrecognized key: "executionId"` |
| Orchestrators told not to commit | `buildWorkerPreamble` is the only launch prompt |
| Time one 876 call may hold an agent | 50 seconds, on every call |

Claude Duet writes Phases 1 to 12 in the cloud, from this folder alone. It has no access to 876 Projects. The orchestrator reviews, merges, releases and updates the records, and writes Phase 13 after the release.

## Decisions

- [Agent types are the execution roles](decisions/D01-agent-types-are-the-execution-roles.md)
- [Parent of a launched session](decisions/D02-parent-of-a-launched-session.md)
- [Commit, merge and deploy rights](decisions/D03-commit-merge-and-deploy-rights.md)
- [Approval of a delivery](decisions/D04-approval-of-a-delivery.md)
- [End state of a blocked session](decisions/D05-end-state-of-a-blocked-session.md)
- [Names of coding tools](decisions/D06-names-of-coding-tools.md)
- [Behaviour when 876 is unavailable](decisions/D07-behaviour-when-876-is-unavailable.md)
- [Shape of a batch](decisions/D08-shape-of-a-batch.md)

## Phases

| Phase | Name | Issues | Brief |
| --- | --- | --- | --- |
| 1 | Independent orchestrators and their instructions | PROJ-1248, PROJ-1205, PROJ-1258, PROJ-1259, PROJ-1265, PROJ-1250 | briefs/01-independent-orchestrators-and-their-instructions.md |
| 2 | Harness and activity of every session | PROJ-1272, PROJ-1273, PROJ-1274, PROJ-1276, PROJ-1246, PROJ-1247, PROJ-1217 | briefs/02-harness-and-activity-of-every-session.md |
| 3 | Calls while 876 is slow or unavailable | PROJ-1275, PROJ-1277 | briefs/03-calls-while-876-is-slow-or-unavailable.md |
| 4 | Short and consistent record calls | PROJ-1267, PROJ-1268, PROJ-1186 | briefs/04-short-and-consistent-record-calls.md |
| 5 | Agent types | PROJ-1262, PROJ-1257 | briefs/05-agent-types.md |
| 6 | One launch check | PROJ-1263, PROJ-1251, PROJ-1143, PROJ-976, PROJ-337, PROJ-1172 | briefs/06-one-launch-check.md |
| 7 | Start check and true end states | PROJ-1260, PROJ-1269, PROJ-1249, PROJ-1014 | briefs/07-start-check-and-true-end-states.md |
| 8 | Delivery approval | PROJ-1266 | briefs/08-delivery-approval.md |
| 9 | Handover to another account | PROJ-1261 | briefs/09-handover-to-another-account.md |
| 10 | Batch runs | PROJ-1264 | briefs/10-batch-runs.md |
| 11 | Plan import, finalize and test expectations | PROJ-1212, PROJ-1202, PROJ-1141, PROJ-1270 | briefs/11-plan-import-finalize-and-test-expectations.md |
| 12 | Local tool and usage checks | PROJ-1236, PROJ-1241 | briefs/12-local-tool-and-usage-checks.md |
| 13 | Agent types and launch guide | PROJ-1278 | briefs/13-agent-types-and-launch-guide.md |
| 14 | Agent context, repeated reports and catalog data | PROJ-1281, PROJ-1282, PROJ-1283, PROJ-1284, PROJ-1290, PROJ-1291, PROJ-1292 | briefs/14-agent-context-repeated-reports-and-catalog-data.md |
| 15 | Launch answers and launch rights | PROJ-1285, PROJ-1286, PROJ-1287, PROJ-1288, PROJ-1289, PROJ-254, PROJ-184 | briefs/15-launch-answers-and-launch-rights.md |
| 16 | Sessions moved to another parent | PROJ-1279, PROJ-1280 | briefs/16-sessions-moved-to-another-parent.md |
| 17 | Finished fixes left on old pull requests | PROJ-1293 | briefs/17-finished-fixes-left-on-old-pull-requests.md |
| 18 | Missing MCP operations | PROJ-462, PROJ-467, PROJ-468, PROJ-469, PROJ-470, PROJ-471, PROJ-472, PROJ-1148, PROJ-1138 | briefs/18-missing-mcp-operations.md |
| 19 | Run and worker states | PROJ-107, PROJ-266, PROJ-870, PROJ-109, PROJ-351, PROJ-342, PROJ-343, PROJ-258, PROJ-341 | briefs/19-run-and-worker-states.md |

Phase 5 needs Phase 1. Phases 6, 7 and 8 need Phase 5. Phase 9 needs Phases 7 and 8. Phase 10 needs Phase 6. Phase 16 needs Phase 1. Phases 2, 3, 4, 11, 12, 14, 15, 17, 18 and 19 need nothing else.

Phases 14 to 19 were added after the plan was handed to Claude Duet. Local workers build them, so that Duet's usage goes to its twelve phases.

## Risks

- **The API must be released before main moves.** Installed command line tools rebuild themselves from main and would send fields the live API refuses. The integration branch merges to main only after the API and its migrations are deployed from it.
- **Another delivery is removing and repairing tests** in this repository. Each phase merges main in before its pull request opens, and never restores a test that main deleted.
- **The branch `fix/launch-without-model` is about to merge to main.** It makes a tool start without a named model and repairs saved folders that begin with `~`. It changes `preflight.ts`, `launch-target.ts`, `launch-recipe.ts`, `run-command.ts`, `delegations.ts`, `usage-preflight.ts`, `accounts.ts`, `offline-launch.ts`, `offline-executions.ts`, `native-worker-command.ts` and `cli/src/integration/doctor.ts`. Phases 1, 5, 6, 12 and 15 merge main in first and keep its fixes.
- **An approval widens what an agent may do.** Only a signed-in person can create one, and Phase 8 tests every agent path against it.
- **Phase 8 and part of Phase 5 change screens.** They reuse the existing settings and page components, and the owner sees screenshots before the release.

## Verification

- Each phase runs the test files its Brief names and the typecheck of each package it touches.
- The full typecheck runs once on the integration branch before the main pull request.
- After the release, on both machines: launch an orchestrator, a worker and an OpenCode session, and read each one back in the live view and on the fleet board.
