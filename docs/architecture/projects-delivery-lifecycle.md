# Delivery lifecycle

Agent sessions use Executions on Runs. Root sessions create a new Issue unless the user explicitly identifies an existing one. Lineage (`parentExecutionId`) is distinct from Run membership (`runId`): a child defaults to its Brief's Run or parent's Run, or may run on a sub-Issue's Run while preserving parent lineage. A Brief may have multiple sequential Execution attempts (`POST /delivery/briefs/:briefId/attempts`), linked by `continuationOfExecutionId` without minting successor Briefs. RunTasks preserve semantic plan progress.

Process lifecycle is tracked on `ExecutionRuntimeBinding` (`authority: 'projects' | 'external' | 'observed'`) through `runtimeStatus`:

- `pending` -> `starting | connected | running | startup_failed | exited | cancelled | lost`
- `starting` -> `connected | running | startup_failed | exited | cancelled | lost`
- `connected` -> `running | exited | cancelled | lost`
- `running` -> `exited | cancelled | lost`
- `startup_failed | exited | cancelled | lost` are terminal.

Launchers and daemons bind runtime metadata (`pid`, `hostId`) and send periodic heartbeats (`heartbeatAt`) and exit transitions; workers may self-report `connected`/`running` and heartbeats via `runtime-update`. Session state (`agentSessionState`) trusts live process heartbeats over MCP call cadence (`active` within 180 s of heartbeat, `stale` after 180 s, `ended` on terminal process status), falling back to `lastServerActivityAt` only when no runtime binding exists. Server reconciliation marks bindings without a heartbeat for 600 s as `lost`, finalizes executions whose binding has been terminal for 120 s, and writes an idempotent `recovery` report (`server:recovery:<executionId>`) when a worker ends without a final report.

Planning and tracking mutations (Runs, Briefs, RunSteps, RunTasks, Executions) do not require an `implement` work-authorization grant; verification checks (`projects_write resource verification action create`, `projects_write resource verification action update`, `verify` steps) and merges (`github_merge`, `integrate` steps) remain gated. Git reconciliation, work authorization, delegated launch, transcript capture and runtime telemetry remain supported. Runtime telemetry does not decide agent-session liveness or satisfy verification. See [Agent delegation architecture](agent-delegation.md) for full execution lifecycle, delegation paths, and notifications.
