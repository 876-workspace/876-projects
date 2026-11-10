# Gemini mistakes observed in this run

Working log kept by the orchestrator (D17). Entries come from code reviews of Gemini work. When a mistake repeats across two briefs, fold it as a rule into `models/gemini-flash` in `model-guides.md` and the Gemini sentence in `worker-defaults.md`.

| Brief | Mistake                                                                                                                | Seen       | Candidate rule                                                                                        |
| ----- | ---------------------------------------------------------------------------------------------------------------------- | ---------- | ----------------------------------------------------------------------------------------------------- |
| 01b   | Resolver tests skipped schema-failure, user-scope-not-allowed, lock-over-user and `enforced` cases                     | 2026-11-09 | Test every branch of the code you change, not only the happy path.                                    |
| 02a   | No test for exact (non-`*`) family match or model-over-family ordering                                                 | 2026-11-09 | Test ordering and exact-vs-prefix matching explicitly.                                                |
| 03a   | No test for the new `formatBrief` report-section lines; one expectation built from the constant under test (tautology) | 2026-11-09 | Never build an expected value from the same constant the code uses.                                   |
| 01a   | Doc comment left out the new `user` scope                                                                              | 2026-11-09 | Update comments that list scopes or values when you add one.                                          |
| 01d   | Tool handler tests skipped project-not-found error, API failure, and omitting optional project parameter               | 2026-11-09 | Test every error branch and optional parameter omission in new MCP tool handlers.                     |
| 01d   | Formatter tests only verified agent-visible preferences, skipping uncataloged and non-visible keys                     | 2026-11-09 | Test filtering of unknown, non-visible, and feature-disabled items in formatters.                     |
| 01d   | Used partial startsWith and toContain assertions instead of exact full-string comparison                               | 2026-11-09 | Assert exact formatted text output with toBe instead of startsWith or toContain.                      |
| 01d   | Misplaced new tool entry in server inventory list out of alphabetical order                                            | 2026-11-09 | Maintain tool lists in strict alphabetical order.                                                     |
| 02c   | Used optional chaining (?.) on tool lookup in test assertions instead of asserting defined                             | 2026-11-09 | Never use optional chaining in test assertions; assert existence with toBeDefined() first.            |
| 02c   | Target lines helper used optional chaining (!targets?.length) instead of explicit check                                | 2026-11-09 | Avoid optional chaining for null/undefined collections; check explicitly before accessing properties. |
| 02c   | Brief context handler test leaked mutated global session state and omitted cleanup in finally                          | 2026-11-09 | Always reset global session state between test cases and wrap cleanups in try/finally blocks.         |
| 02c   | Weak mock assertion in handler test checked only toHaveBeenCalled without verifying call arguments                     | 2026-11-09 | Assert exact expected arguments on mocked function calls with toHaveBeenCalledWith.                   |
| 02c   | Resolver tool test mocked backend response without asserting forwarded model and targets payload                       | 2026-11-09 | Verify that MCP tool handlers forward input parameters into the underlying client requests.           |
| 02c   | Tested only error return object in try/catch block, omitting promise rejection failure path                            | 2026-11-09 | Test both error response objects and thrown exception/rejection branches in try/catch blocks.         |

Folded into `models/gemini-flash` (2026-11-09): test every branch, exact assertions (01b, 01d, 02a, 03a).
