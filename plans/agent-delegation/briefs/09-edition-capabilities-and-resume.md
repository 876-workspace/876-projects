# Phase 09 — Edition capabilities, capability-gated transcripts, local resume

Report: `plans/agent-delegation/reports/09-edition-capabilities-and-resume-report.md`
Decisions: D04, D14, D17. Depends on Phase 08. Size: M. May run in parallel with Phase 10.

## Objective

One public CLI/daemon serves both editions. Hosted-only behaviour (session transcript upload, remote continue, cloud runners) switches on server-advertised capabilities that Community leaves off and Projects Cloud turns on through its providers entry. Community users get local resume of any recorded session.

## Current state (read these)

- Editions: `docs/architecture/035-projects-editions.md` (providers resolve from env selectors in `apps/api/src/providers/index.ts`; Cloud substitutes `apps/api/src/providers/hosted-compose.ts` via `PROJECTS_PROVIDERS_ENTRY`; extension slots incl. `apiRouters`, `jobs`, `mcpTools`), `docs/architecture/projects-hosted-extensions.md`.
- Transcript models in Community schema: `AgentTranscript`, `AgentTranscriptSegment`, `AgentTraceArtifact` (`apps/api/prisma/schema/delivery.prisma` ~912-1000); capture module `apps/api/src/modules/agent-capture/`; capture endpoints `POST /delivery/agent-artifacts/sessions` (+ `/complete`) in `harness-session.routes.ts`; CLI capture/sync `cli/src/sync.ts`; MCP capture `mcp/src/capture/*` (transcript reader/redactor/trace writer).
- Org feature flag `transcriptCapture` (`sdk/src/agent-configuration.ts` `agentFeaturesSchema`); project capture policy in `ProjectDevelopmentPolicy` (`capturePolicy` copied onto transcripts).
- Daemon: Phase 04/05 (runtime-binding metadata merge via runtime-update).

## Required changes

### A. Capability contract (API + SDK)

- SDK type `RuntimeCapabilities = { transcriptUpload: boolean; remoteContinue: boolean; cloudRunners: boolean; traceRetentionDays: number | null }`.
- Provider capability `runtimeFeatures` in the provider registry (`apps/api/src/providers/`): Community `local` returns all `false`/`null`; the hosted entry may supply its own. Follow the existing provider selection pattern; no env flag that lets Community claim hosted capabilities unless the providers pattern already works that way (record what you chose and why).
- Endpoint `GET /v1/organizations/:organizationId/delivery/runtime-capabilities` (auth like other delivery reads) → `RuntimeCapabilities`. SDK method + MCP read tool `runtime_capabilities_get` (agent/orchestrator profiles).
- Enforcement at the owner: the transcript capture endpoints reject uploads with `projects/capability-unavailable` when `transcriptUpload` is false (existing data untouched). Update their tests.

### B. Daemon behaviour by capability

- Cache capabilities 10 min per organization.
- On session finalization (Phase 04), when `transcriptUpload` && org feature `transcriptCapture` && project policy allows: upload the transcript using the existing capture path (reuse `cli/src/sync.ts`/`mcp/src/capture/*` readers and the redactor; do not write a second implementation). Otherwise record only `{ transcriptPath }` in runtime-binding metadata (path, never content).

### C. Resume metadata and local resume

- For every watched or managed session the daemon writes runtime-binding metadata `resume: { harness, nativeSessionId, cwd, command: string[] }` using the harness's documented resume form (Claude Code `claude --resume <id>`, Codex `codex resume <id>`, others from `HARNESS_LAUNCH_PROFILES`/harness docs; omit when unknown and say so).
- `eight76 resume <executionId> [--print]`: reads the metadata (API), checks the cwd exists, and runs the command in the foreground (or prints it with `--print`). Env for the resumed session: `PROJECTS_PARENT_SESSION` = the original parent if any, so lineage holds.
- `remoteContinue` (Hosted): define the command-channel contract only — daemon long-polls `GET /delivery/daemon/commands?hostId=…` when the capability is on; command `{ id, kind: 'resume', executionId }`; acknowledgement `POST /delivery/daemon/commands/:id/ack`. Implement the daemon client side behind the capability with a test against a mock; **do not** implement the API side in Community (it belongs to Cloud); document the contract in `docs/architecture/agent-delegation.md` § Editions.

### D. Cloud follow-up spec (report section)

Write a "Cloud follow-up" section in your report for the 876 monorepo (`packages/projects-hosted`): providers entry returning hosted `runtimeFeatures`; transcript storage/retention UI; command channel API + web "Continue" button; cloud runner design sketch (daemon in a sandbox with the same protocol); team-shared launch profiles. Name files/slots per `035-projects-editions.md`.

## Agent-facing text (install verbatim)

`runtime_capabilities_get` description (`plans/agent-delegation/guidance/tools.md`); `projects/capability-unavailable` message (`guidance/errors.md`). The `eight76 resume` output is for people; keep it to the command and one line of context.

## Scope paths

`apps/api/src/providers/**` (capability only), `apps/api/src/modules/delivery/**` (capabilities endpoint), `apps/api/src/modules/agent-capture/**` and `harness-session` capture controller (enforcement only), `sdk/src/**` (types/resources), `mcp/src/**` (read tool), `cli/src/daemon/**`, `cli/src/cli.ts` (`resume`), `cli/src/sync.ts` (reuse/refactor only), `docs/architecture/agent-delegation.md`, `cli/README.md`.

## Tests

- API: capabilities endpoint default (Community) all off; capture endpoint rejects when off; provider override test with a fake hosted provider.
- Daemon: upload only when all three conditions hold (mocks); metadata path-only otherwise; resume metadata per harness; command-channel client behind capability.
- CLI: `eight76 resume --print` output for Claude and Codex.
- MCP typecheck; CLI typecheck (try once).

## Acceptance

- Community: no transcript content leaves the machine; `eight76 resume <id> --print` prints a working command for a Claude Code session.
- With a fake hosted provider enabling `transcriptUpload`, the daemon uploads through the existing capture path.
