# Phase 09 report — Edition capabilities, capability-gated transcripts, local resume

Status: complete

## Summary

Part A (capability contract) and parts B–C (daemon behaviour, resume) are built; the API side of the hosted command channel is deliberately not built (Cloud owns it). Community records transcript paths only and uploads nothing. The runtime binding now exposes `metadata` on the agent session so `eight76 resume` can read what the daemon wrote.

## Changes

| Path                                                                                                                                    | Change                                                                                         |
| --------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `sdk/src/delivery-capabilities.ts`, `sdk/src/resources/delivery.ts`                                                                     | `RuntimeCapabilities` type and `runtimeCapabilities` read                                      |
| `apps/api/src/providers/**`                                                                                                             | `runtimeFeatures` provider capability (Community local: all off)                               |
| `apps/api/src/modules/delivery/**`                                                                                                      | `GET …/delivery/runtime-capabilities`                                                          |
| `apps/api/src/modules/agent-capture/**`, `apps/api/src/http/errors.ts`                                                                  | Capture uploads rejected with `projects/capability-unavailable` when `transcriptUpload` is off |
| `mcp/src/**`                                                                                                                            | `runtime_capabilities_get` read tool                                                           |
| `sdk/src/agent-daemon/http-api.ts`                                                                                                      | `get` on the daemon HTTP API                                                                   |
| `apps/api/src/modules/agent-sessions/agent-session.mapper.ts`, `sdk/src/types/agent-sessions.ts`, `sdk/src/resources/agent-sessions.ts` | `runtime.metadata` exposed on sessions                                                         |
| `cli/src/daemon/api.ts`                                                                                                                 | Capability, org feature, project policy and command-channel reads                              |
| `cli/src/daemon/session-artifacts.ts`                                                                                                   | Resume and transcript-path metadata; upload gate; 10-minute capability cache                   |
| `cli/src/daemon/resume.ts`, `resume-command.ts`, `cli/src/cli.ts`                                                                       | Resume forms and `eight76 resume [--print]`                                                    |
| `cli/src/daemon/command-channel.ts`, `index.ts`, `engine.ts`                                                                            | Command-channel client behind `remoteContinue`; artifacts added to the terminal runtime update |
| `docs/architecture/agent-delegation.md` § 9, `cli/README.md`                                                                            | Documentation                                                                                  |

## Decisions

- Uploads reuse the existing capture path by running `876-projects-capture hook …` with the transcript path; the daemon has no second reader or redactor. The capture CLI still needs its own capture credential in the environment; without it the upload is recorded as `failed`.
- Metadata goes into the terminal runtime update because the server rejects updates after a terminal status.
- Only Claude Code, Codex and Cursor have verified resume forms; others record `resumeUnavailable`.
- Capabilities come from the provider registry, not an env flag, so Community cannot claim hosted features.

## Verification

| Command                                                                                   | Result                                                                                                                                                                                          | Observed |
| ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `vitest run src/daemon` (cli)                                                             | 144 passed                                                                                                                                                                                      | observed |
| `vitest run src/daemon/session-artifacts.test.ts`                                         | 12 passed: path-only in Community, upload only when all three gates hold, cache, resume print for Claude/Codex/Cursor forms, command channel silent without capability and acknowledges with it | observed |
| `tsc --noEmit` (cli)                                                                      | clean                                                                                                                                                                                           | observed |
| API `delivery.runtime-capabilities`, `registry`, `agent-capture.service`                  | 20 passed                                                                                                                                                                                       | observed |
| API `src/modules/agent-sessions`                                                          | 107 passed                                                                                                                                                                                      | observed |
| API `delivery.agent-delegation-lifecycle.integration` (scratch DB)                        | 6 passed                                                                                                                                                                                        | observed |
| SDK `src/resources`, `src/agent-daemon`, `delivery-capabilities`                          | 383 passed                                                                                                                                                                                      | observed |
| MCP `runtime-capabilities`, `server` tests; MCP `tsc`                                     | 10 passed; clean                                                                                                                                                                                | observed |
| End-to-end upload with a real capture credential; real `eight76 resume` on a live harness | not run                                                                                                                                                                                         | not-run  |

## Cloud follow-up (876 monorepo, `packages/projects-hosted`)

- Providers entry (`PROJECTS_PROVIDERS_ENTRY`, `hosted-compose.ts`) returning hosted `runtimeFeatures` (`transcriptUpload`, `remoteContinue`, `cloudRunners`, retention days).
- Transcript storage and retention UI/job (`jobs` slot) honoring `traceRetentionDays`.
- Command channel API (`apiRouters` slot): `GET /delivery/daemon/commands?hostId=` long-poll and `POST /delivery/daemon/commands/:id/ack`; web "Continue" button creating `{ kind: 'resume', executionId }` for the host that owns the session.
- Cloud runner sketch: the same daemon in a sandbox with a command channel and hosted credentials; no protocol change.
- Team-shared launch profiles delivered through the same providers entry.
