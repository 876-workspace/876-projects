# Fake harness kit

Tiny worker stand-ins for the incident replay suite (`../../__tests__/incident-replay.integration.test.ts`).
No network, no model. Each script reads its scenario from environment variables:

| Script                           | Behaviour                                                                      | Env                                           |
| -------------------------------- | ------------------------------------------------------------------------------ | --------------------------------------------- |
| `connect-then-exit-silently.mjs` | touches `FAKE_CONNECT_FILE` (the stub attach), exits 0, submits no report      | `FAKE_CONNECT_FILE`                           |
| `never-connect-sleep.mjs`        | sleeps and never connects                                                      | `FAKE_SLEEP_MS` (default 30000)               |
| `quota-exit.mjs`                 | prints a Gemini quota message, exits 3                                         | `FAKE_QUOTA_MODEL`                            |
| `format-whole-repo.mjs`          | rewrites files in and out of scope, then writes a final report marker          | `FAKE_FILES` (comma list), `FAKE_REPORT_FILE` |
| `crash-sigkill.mjs`              | kills itself with SIGKILL                                                      | none                                          |
| `report-then-exit.mjs`           | writes the final-report marker (the mocked API's `reports()` reads it), exit 0 | `FAKE_REPORT_FILE`                            |
| `slow-worker.mjs`                | runs longer than a small `maxRuntimeMs`                                        | `FAKE_SLEEP_MS` (default 30000)               |
