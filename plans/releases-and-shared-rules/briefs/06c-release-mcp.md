# Phase 06c: release MCP tools

**Worker:** Codex Sol high. **Branch:** after 06b. Read `00-shared-rules.md` first.

Add the tools in `guidance/mcp-tools.md` § "Release tools" except `release_notes_context` and `release_notes_update`
(Phase 10): `release_units_list`, `release_status`, `release_prepare`, `release_get`, `release_update`,
`deployment_record`. Descriptions, parameter descriptions and error messages exactly from that file.

- Definitions in `mcp/src/tool-definitions.ts`, handlers in `mcp/src/handlers.ts` (or a new `handlers.releases.ts` if the
  file already splits by area), schemas in `mcp/src/schemas.ts`, formatting in `mcp/src/format.ts` style.
- Tool authorization: add the tools to `mcp/src/tool-authorization.ts` with the permissions from 06b.
- Profile: the default agent profile gets `release_status` and `release_get`; the rest are in the full profile.
- Tests: one handler test per tool, authorization tests.
- MCP typecheck must pass.
