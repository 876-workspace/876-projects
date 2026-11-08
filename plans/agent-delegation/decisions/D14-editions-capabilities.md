# D14 — Hosted features are server capabilities; one public client

Status: accepted (2026-11-08). Owner may revisit which features are hosted-only.

## Context

The user wants hosted-only features in Projects Cloud ("saving session transcripts for cloud sessions", "agent sessions / traces for remote session continuing", "cloud agent"), while Community stays fully usable. Editions are composed at build time from a pinned Community commit plus private code through extension and provider slots (`docs/architecture/035-projects-editions.md`). The CLI (`@876/agent-runtime`, `eight76`) is one public package. `AgentTranscript`, `AgentTranscriptSegment`, `AgentTraceArtifact` already exist in the Community schema, and the org feature flag `transcriptCapture` exists (`sdk/src/agent-configuration.ts`).

## Decision

- API endpoint `GET /v1/organizations/:organizationId/delivery/runtime-capabilities` → `{ transcriptUpload: boolean, remoteContinue: boolean, cloudRunners: boolean, traceRetentionDays: number | null }`, resolved from a provider capability (`runtimeFeatures`) in `apps/api/src/providers/`; Community `local` provider returns all off; Cloud's providers entry returns its values.
- The daemon and CLI read capabilities (cached 10 min) and enable behaviour accordingly. Transcript upload requires `transcriptUpload` **and** the org's `transcriptCapture` feature **and** the project capture policy.
- Remote continue: the daemon always records `{ harness, nativeSessionId, cwd, resumeCommand }` in the runtime binding metadata; Community exposes it locally (`eight76 resume <executionId>`); Hosted adds a command channel (spec only in this run).
- No tables are dropped or moved; Community keeps existing schema.

## Why

One client avoids drift and keeps Community honest; capabilities keep the commercial boundary on the server where it is enforced.
