# Phase 5b report: gateway Defects and live findings

## Outcome
Complete. Brief items 1–3 were already fixed in this checkout (HEAD): `handleDescribe` and `handleContext` call `credentialRefusal`, the two `it.fails` Defect tests no longer exist, and `dispatchOperation` already authorizes before validating. I added the missing test for item 3 and fixed the rest.

## What changed
- `mcp/src/gateway/messages.ts`: `notAuthorized` strips a trailing period from the reason (no `..`); new `emptySection`.
- `mcp/src/gateway/projection.ts`: `selectFields` applies fields that are not envelope keys to each record in the envelope's arrays.
- `mcp/src/gateway/write.ts`: `idOf` prefers `identifier`, then `id`, then `key` (run_step create now returns `impstp_…`).
- `mcp/src/gateway/context.ts`, `resolve.ts`: a mid-call `auth/credential-rejected` from any section returns an error result (new `isCredentialRejected`); sections named in `include` that have nothing say so (project uses the "Project unknown" text).
- `mcp/src/gateway/session.ts`: `projects_session` input gains `project` ("Project key or id.") and `parent`; both are accepted on `start` and passed through.
- `mcp/src/__fixtures__/tool-surface.json` and `plans/mcp-tool-surface/guidance/tools.json`: same two properties added (kept identical).
- Tests: new `mcp/src/gateway/defects.test.ts`; new case in `mcp/src/operations/registry.test.ts` (unauthorized caller gets no input schema).

## Decisions
- `run list/get` summary-first: already works through the gateway (tested); the raw JSON seen live came from the installed legacy build. No code change.
- `parent` description copied from the legacy `session_start` text; it is not an approved string.

## Checks
- `pnpm --dir mcp exec vitest run src/gateway src/operations src/tool-surface-budget.test.ts` → 15 files, 139 tests passed → observed
- `pnpm --dir mcp test` → 98 files, 940 tests passed → observed
- `pnpm --dir mcp typecheck` → no errors → observed

## TODO(guidance)
- `emptySection` text in `messages.ts` (section had nothing, and why).
- `parent` description on `projects_session` needs approval.

## Contradictions
Brief items 1–3 described defects that HEAD no longer has.

## Left
Nothing. Not committed; `mcp/dist` not built.
