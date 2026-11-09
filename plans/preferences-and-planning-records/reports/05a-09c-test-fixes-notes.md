# Test failures found after 09c and 05a (orchestrator, 2026-11-09)

### Findings
F01 — `mcp/src/agent-session-tools.test.ts` "ships 55 tools" got 56 after the new agent-visible tool(s) · minor · cause: implementation (count not updated by 05a or 09c). Required fix: confirm which tool is new and agent-visible per the brief, then update the count and title (and the character budget if needed, with a comment).
F02 — `mcp/src/guidance-tools.test.ts` tests "starts guidance_resolve text with settings line when preferences is non-empty" and "appends target lines after card lines in guidance_resolve text output" fail with `Cannot read properties of undefined (reading 'find')` (stderr) · major · regression · cause: unknown (appeared after the preference catalog grew in 06a or after 05a/09c MCP edits). Required fix: find the `.find` on an undefined value in the `guidance_resolve` path (`mcp/src/guidance-tools.ts`, `mcp/src/preference-tools.ts`, the settings line helper) and fix the code, not the mock, unless the mock lacks a field the real API always returns.
F03 — `apps/api/src/modules/delivery/__tests__/delivery.test.ts` "requires supersededById when superseding" (see report 04b F02).


## Fixes

- F01: `mcp/src/agent-session-tools.test.ts` title and `toHaveLength` changed 55 → 56. The new tool is `code_attribution_get` (`withAgent` in `mcp/src/tool-policy.ts`, so agent-visible). Character budget unchanged (test passes).
- F02: root cause is a circular import in the SDK: `sdk/src/types.ts` imports `preferences/catalog.ts` first, which imports `preferences/definitions.ts`, which reads `PREFERENCE_CATALOG` before it is initialised, so `preferenceDefinitions` is `undefined` and `findPreferenceDefinition` calls `.find` on it. Fixed on the MCP side only (SDK is out of scope): `settingsLine` in `mcp/src/preference-tools.ts` now passes `PREFERENCE_CATALOG` explicitly to `findPreferenceDefinition`. **Follow-up for the orchestrator:** break the cycle in the SDK (`definitions.ts` ↔ `catalog.ts`); other consumers using the default `definitions` argument can still hit it.
- F03: `apps/api/src/modules/delivery/__tests__/delivery.test.ts` "requires supersededById when superseding" now mocks the Decision with `status: 'accepted'`, so the supersede-specific `projects/invalid-request` is reached.

| Command | Result | Status |
| ------- | ------ | ------ |
| mcp: `pnpm exec vitest run` | 75 files, 721 tests passed | observed |
| mcp: `pnpm exec tsc --noEmit` | no output, exit 0 | observed |
| apps/api: `pnpm exec vitest run src/modules/delivery/__tests__/delivery.test.ts` | 86 passed | observed |
