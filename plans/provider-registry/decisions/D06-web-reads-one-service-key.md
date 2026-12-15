# The web reads one service key variable

Status: accepted (proposed by the orchestrator; owner approved planning 2026-12-15)

## Context

`src/lib/configuration.ts:41-45` returns `LOCAL_SERVICE_KEY` for local identity and `API_876_SECRET_KEY` otherwise.

## Decision

The web reads `PROJECTS_SERVICE_KEY` for its server-to-API credential in every deployment. `isLocalIdentity()` returns `IDENTITY_PROVIDER` (or `PROJECTS_PROVIDERS`) equal to `local`, and no longer throws for other ids. The API side is unchanged: the local identity provider still verifies `LOCAL_SERVICE_KEY`, and the hosted identity provider verifies its own key.

## Consequences

Standalone `.env.example` sets `PROJECTS_SERVICE_KEY` to the same value as `LOCAL_SERVICE_KEY`. The hosted web environment gains `PROJECTS_SERVICE_KEY` at release (plan release coupling, step 3).
