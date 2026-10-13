# Full vocabulary migration audit

Scope: Projects UI, API, MCP, shared contracts and UI, Console hosts, agent instructions, and package documentation.

| Concept          | Current identifier                          | Migration action                                                                  |
| ---------------- | ------------------------------------------- | --------------------------------------------------------------------------------- |
| Goal             | goal work-item type                         | Merge epic / initiative rows; preserve references, defaults, and customized names |
| Milestone        | Milestone / milestoneId / milestones routes | Rename Milestone tables, fields, modules, and planning Phase routes               |
| Plan             | IssuePlan projection; Wiki kind issue-plan  | Rename public operations; preserve generic plan kind and immutable revisions      |
| Run              | Run / runs                                  | Rename implementation-run contracts and tables                                    |
| Step             | RunStep / run_steps                         | Rename operations; migrate phase/milestone kinds to group/gate                    |
| Execution        | Execution / executions                      | Rename AgentExecution contracts and tables                                        |
| Brief            | Brief / briefs / objective                  | Rename implementation-brief contracts and clarify instruction field               |
| Execution Report | ExecutionReport / result                    | Reserve Milestone for planning; Result for execution states                       |
| Verification     | Verification / verifications                | Rename VerificationCheck contracts and tables                                     |
| Cycle            | Cycle / focus                               | Keep scheduling separate from Goal                                                |
| Delivery         | Delivery                                    | Keep area name                                                                    |

Historical migrations and authored text remain historical. Current code has no vocabulary aliases, terminology flags, legacy routes, or default-name display adapters. The vocabulary check rejects retired nouns in current source.

Known release dependencies: deployed API still returns the old contract, preventing local modern client tracking recovery. Human comprehension, visual review, and cross-model agent evaluations require separate execution; this audit does not claim those gates have passed.

Database migration status (2026-10-13): production migration applied successfully. Pre-migration backup at gitignored `.876/pending-tracking/projects-before-vocabulary-20261013.dump` (5,413,265 bytes) with a verified restore rehearsal. Baseline measurement report is available as the read-only vocabulary metrics report (`apps/projects-api/src/modules/reports/reports.vocabulary-*`, script `apps/projects-api/scripts/vocabulary-metrics.ts`); real-data results are recorded by Root in the delivery report, not here. Real human comprehension and production rollout are still pending; no evaluation numbers are claimed. Vercel quota delay (~three hours) and the observed Brief/Live tracking mismatch (no Brief ID or Live lease yet for `vocabulary-opencode-measurement`) remain explicit.
