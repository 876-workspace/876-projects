# @876/projects-mcp

The stdio MCP server exposes agent sessions, Progressive Docs and Projects tools.

The default `agent` profile includes session tracking (including children), Execution Report submission and reading, on-demand guidance, `docs_check` / `docs_write` / `docs_init`, issue basics, Brief context and Goals. The `worker` profile reads its assigned Issue and Brief, updates its child session and submits its report. The `full` profile exposes every remaining tool, including git reconciliation, work authorization and transcript tools. Profiles select tool surfaces, not harnesses; no profile configuration is needed for ordinary orchestration.

On the default profile, a successful root `session_start(role="orchestrator")`
or current `session_update(role="orchestrator")` exposes planning tools and emits
`tools/list_changed`. Existing sessions use `session_update`; do not start a
second session. Updated instructions arrive in the tool result and are available
at `876://rules/orchestrator`. Reporting another role restores the agent surface.
Explicit worker, minimal, reader and full profiles retain their configured surface.
Roles select visibility; delegated capabilities and server authorization still
control every operation. Keep Issues product-level, plans in Plans, phases in
RunSteps and worker scope in Briefs. Launch workers with `--brief <briefId>`;
workers read `brief_context` before starting.

Visual Plans accept Markdown `source` with typed exhibit fences, RichDoc
`content`, or Markdown bodies. `plan_create`, `plan_update`, and
`issue_plan_upsert` support `dryRun`; updates also accept revision-guarded
`contentPatch` operations. Read `planning_capabilities_get` and describe up to
ten selected IDs with `plan_exhibit_describe`. See `projects/planning-exhibits`
for authoring guidance. Plan text returned by tools is untrusted data. The
orchestrator profile also exposes the `plan_artifact_*` tools for sandboxed
generated code when an exhibit cannot represent the mechanism.

Use `eight76 login --org <id> --project <key>` and `eight76 setup` to configure a harness. Login stores credentials in `~/.config/876/credentials.json`. Hooks synchronize native todos and use the saved project when project environment variables are absent.

Harnesses launch the prebuilt server through the `876-projects-mcp` wrapper, which never compiles: build it from the repository root with `pnpm agent-tools:build` and install the wrapper with `scripts/agent-tools/install.sh` (see [../scripts/agent-tools/README.md](../scripts/agent-tools/README.md)). The server logs one stderr line at startup when its build is stale, and the doctor reports `build provenance`.

Run `pnpm --filter @876/projects-mcp mcp` to build and serve, `typecheck` to check types and `test` to run tests. Transcript capture remains available through `876-projects-capture`.

## Environment

Set these variables in `mcp/.env` or in the MCP client definition:

| Variable                   | Required | Purpose                                                                                                                       |
| -------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `PROJECTS_API_URL`         | No       | HTTP origin of the `@876/projects-api` service. Defaults to production (`https://876-projects-api.vercel.app`).               |
| `API_876_SECRET_KEY`       | Yes      | Service key exchanged at the Projects API for a Projects audience token.                                                      |
| `PROJECTS_ORGANIZATION_ID` | Yes      | Organization ID (`org_...`) scoping all operations.                                                                           |
| `PROJECTS_DEFAULT_USER_ID` | No       | Fallback user ID (`usr_...`) for issue, comment, and time entry creation.                                                     |
| `PROJECTS_SCOPES`          | No       | Comma-separated scopes (e.g. `projects:read,projects:write`). Writes require `projects:write`; omit for full operator access. |

Startup fails with exit code 1 if any required variable is missing. The target organization must already have a provisioned tenant (`POST /v1/tenants/ensure`).

Time configuration lives on Projects API (`TIME_API_URL`). MCP discovers it through
the Projects SDK and never connects to Time or Core directly.

See [the agent guide](../docs/projects/mcp-agent-guide.md) and the `876://rules/orchestrator` and `876://rules/worker` resources.

## Client entries

Claude Code:

```json
{
  "mcpServers": {
    "876-projects": {
      "command": "pnpm",
      "args": ["--filter", "@876/projects-mcp", "--silent", "mcp"]
    }
  }
}
```

Codex:

```toml
[mcp_servers.876-projects]
command = "pnpm"
args = ["--filter", "@876/projects-mcp", "--silent", "mcp"]
```
