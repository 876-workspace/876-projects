# Gemini mistakes observed in this run

Working log kept by the orchestrator (D17). Entries come from code reviews of Gemini work. When a mistake repeats across two briefs, fold it as a rule into `models/gemini-flash` in `model-guides.md` and the Gemini sentence in `worker-defaults.md`.

| Brief | Mistake | Seen | Candidate rule |
| ----- | ------- | ---- | -------------- |
| 01b | Resolver tests skipped schema-failure, user-scope-not-allowed, lock-over-user and `enforced` cases | 2026-11-09 | Test every branch of the code you change, not only the happy path. |
| 02a | No test for exact (non-`*`) family match or model-over-family ordering | 2026-11-09 | Test ordering and exact-vs-prefix matching explicitly. |
| 03a | No test for the new `formatBrief` report-section lines; one expectation built from the constant under test (tautology) | 2026-11-09 | Never build an expected value from the same constant the code uses. |
| 01a | Doc comment left out the new `user` scope | 2026-11-09 | Update comments that list scopes or values when you add one. |
