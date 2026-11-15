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

## Additions from the feature review (D19)

Order: after 06d. Add `change_entry_create`, `deployment_rollback`, `release_impact`, `release_compare`, `report_shipped`
exactly from `guidance/mcp-tools.md`. Include the `readiness` block in `release_status` and `release_get` output.

- **Missing-changeset notice (I41).** In the API handlers behind `docs_check` and `session_end`: take the changed paths
  the call already receives, match them to release units by `sourcePath` (longest prefix, repository match), and for
  each unit with no changeset file in the changed paths and no change entry linked to this Execution, append the notice
  text from `mcp-tools.md`. Never blocks. Preference `releases.requireChangesetOnExecution` exists (default false) only
  to let an organization turn the notice into a `session_end` warning field marked `required`.
- **Release-state line (I42).** In `guidance.service.ts` resolve: when the resolved Project has a candidate release, an
  active freeze, or an open adoption Issue, add the one line from `mcp-tools.md` to the result.
