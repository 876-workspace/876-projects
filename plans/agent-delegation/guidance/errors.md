# Agent-visible error messages for new codes

Installs into: `apps/api/src/http/errors.ts` (API codes) and the MCP/CLI error results for daemon-side preflight. The daemon's internal preflight codes (`workspace-not-installed`, …) map to the `projects/`-prefixed codes at the MCP and CLI boundary so troubleshooting artifacts match them. Messages are shown to agents and users; keep them exactly as written.

| Code                                    | Phase | Message                                                                                                                                                                   |
| --------------------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `projects/execution-brief-run-mismatch` | 02    | `Brief {briefKey} belongs to Run {briefRunId}, not Run {runId}. Omit runId to use the Brief's Run.`                                                                       |
| `projects/runtime-status-terminal`      | 02    | `Execution {executionId} already ended as {status}; its process status cannot change.`                                                                                    |
| `projects/brief-attempt-conflict`       | 02    | `This session is already working on Brief {currentBriefKey}, so it cannot join Brief {briefKey}. Finish the current Brief first, or start a separate worker.`             |
| `projects/brief-closed`                 | 02    | `Brief {briefKey} is closed. Create a new Brief if the assignment changed, or reopen this one.`                                                                           |
| `projects/route-suspended`              | 05    | `Route {route} is suspended until {resetTime} ({reasonText}). Next healthy profile: {nextProfile or "none"}. Delegate without a target to use it, or wait for the reset.` |
| `projects/invalid-model`                | 05    | `{harness} has no model "{model}". Valid models: {models}.`                                                                                                               |
| `projects/harness-unavailable`          | 05    | `{harness} is not installed or did not start ({detail}). Install it or choose another profile.`                                                                           |
| `projects/auth-required`                | 05    | `{harness} is not logged in for profile {profile} ({detail}). Log it in, then delegate again.`                                                                            |
| `projects/access-unsupported`           | 05    | `Profile {profile} needs {access} access, which {harness} cannot provide here ({detail}). Choose another profile or access mode.`                                         |
| `projects/workspace-missing`            | 05    | `Working directory {cwd} does not exist.`                                                                                                                                 |
| `projects/workspace-not-installed`      | 05    | `{cwd} has a package.json but no node_modules. Run the project's install command there, or delegate again with install: true.`                                            |
| `projects/mcp-unavailable`              | 05    | `The 876 MCP server does not start for {harness} in {cwd} ({detail}). Run eight76 doctor and fix what it reports.`                                                        |
| `projects/profile-not-found`            | 05    | `No launch profile named "{profile}" on this machine. Available: {profiles}. Add one with eight76 profiles add.`                                                          |
| `projects/no-healthy-route`             | 05    | `No healthy route for role {role}: {reasons}. Wait for {earliestReset} or add a profile with eight76 profiles add.`                                                       |
| `projects/not-process-owner`            | 05    | `876 did not start this worker ({authority}), so it cannot stop it. Stop it where it runs (its terminal, T3 Code or its harness).`                                        |
| `projects/daemon-unreachable`          | 05    | `876 could not reach its local agent daemon, so it cannot stop this worker. Start it with eight76 daemon start, or stop the worker where it runs.`                       |
| `projects/daemon-error`                 | 05    | `The local agent daemon failed: {detail}. The Brief and child task are recorded; check eight76 daemon status, then retry.`                                              |
| `projects/capability-unavailable`       | 09    | `{capability} is not available in this edition of 876 Projects.`                                                                                                          |
| `projects/t3-not-connected`             | 10    | `876 is not connected to T3 Code at {url}. Run eight76 t3 connect --url {url} --pairing-code <code> (create the code in T3 Code under Settings → Sharing & access).`      |

Removed with Phase 02/08: `projects/execution-parent-run-mismatch` and the codes used only by removed delegation tools.
