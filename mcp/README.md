# @876/projects-mcp

The stdio MCP server exposes agent sessions, Progressive Docs and Projects tools.

The default `agent` profile exposes 54 tools to support rich 876 usage (D16):
Goals (`goal_create`, `goal_update`, `goal_get`, `goals_list`), Issues
(`issue_create`, `issue_update`, `issue_get`, `issues_list`, `issue_comment`),
Plans (`plan_create`, `plan_update`, `plan_phase_create`, `issue_plan_upsert`),
Decisions (`decisions_create`, `decisions_update`), Runs (`runs_create`,
`runs_update`, `run_steps_create`, `run_steps_update`), Briefs (`briefs_create`,
`briefs_update`, `briefs_get`, `briefs_list`, `brief_context`), delegation
(`delegate`, `delegation_status`, `delegation_wait`, `delegation_cancel`),
Route Health (`route_health_list`), Runtime Capabilities (`runtime_capabilities_get`),
Execution Reports (`execution_report_submit`, `execution_report_get`,
`execution_reports_list`), verification (`verification_create`), and Progressive Docs
(`docs_check`, `docs_write`, `docs_init`). The `worker` profile provides a focused 21-tool surface for
delegated workers to read assignments, record progress, file reports, and
delegate subtasks. The `full` profile exposes all 150 tools, including git
reconciliation and work authorization. The wrapper `876-projects-mcp` defaults
to the `agent` profile (an explicit `PROJECTS_MCP_PROFILE` env variable still
wins).

On the default profile, a successful root `session_start(role="orchestrator")`
or current `session_update(role="orchestrator")` exposes structural planning
tools (`plan_history`, `plan_export`, `plan_supersede`, `plan_links_update`) and
emits `tools/list_changed`. Existing sessions use `session_update`; do not start
a second session. Updated instructions arrive in the tool result and are
available at `876://rules/orchestrator`. Reporting another role restores the
agent surface. Explicit worker, minimal, reader and full profiles retain their
configured surface. Roles select visibility; delegated capabilities and server
authorization still control every operation. Keep Issues product-level, plans in
Plans, phases in RunSteps and worker scope in Briefs. Delegate workers with
`delegate` or native commands; workers read `brief_context` before starting.
Users must re-run `eight76 setup` to install updated hook entries (such as
orchestrator notice hooks).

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
