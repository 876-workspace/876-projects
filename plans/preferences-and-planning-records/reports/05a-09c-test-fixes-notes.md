# Test failures found after 09c and 05a (orchestrator, 2026-11-09)

### Findings
F01 — `mcp/src/agent-session-tools.test.ts` "ships 55 tools" got 56 after the new agent-visible tool(s) · minor · cause: implementation (count not updated by 05a or 09c). Required fix: confirm which tool is new and agent-visible per the brief, then update the count and title (and the character budget if needed, with a comment).
F02 — `mcp/src/guidance-tools.test.ts` tests "starts guidance_resolve text with settings line when preferences is non-empty" and "appends target lines after card lines in guidance_resolve text output" fail with `Cannot read properties of undefined (reading 'find')` (stderr) · major · regression · cause: unknown (appeared after the preference catalog grew in 06a or after 05a/09c MCP edits). Required fix: find the `.find` on an undefined value in the `guidance_resolve` path (`mcp/src/guidance-tools.ts`, `mcp/src/preference-tools.ts`, the settings line helper) and fix the code, not the mock, unless the mock lacks a field the real API always returns.
F03 — `apps/api/src/modules/delivery/__tests__/delivery.test.ts` "requires supersededById when superseding" (see report 04b F02).
