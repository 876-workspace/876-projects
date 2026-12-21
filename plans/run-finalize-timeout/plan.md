# Run finalize timeout

Issue PROJ-1133 · Project PROJ

`eight76 run finalize --run <id> --pr <url>` fails with `network/timeout` ("Projects API did not answer within 15 s", POST `/v1/organizations/<org>/workflows/run.finalize`). Finalize closes Issues, completes Goals, removes worktrees and ends sessions, so it does real work that can exceed a generic request timeout. Orchestrators then close everything by hand.

| Phase | Brief | Scope |
| --- | --- | --- |
| Phase 1 | briefs/01-finalize-timeout.md | Diagnose and fix the timeout end to end |
