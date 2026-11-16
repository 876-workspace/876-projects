# @876/projects-mcp

The stdio MCP server exposes agent sessions, Progressive Docs and Projects tools.

The server registers six tools for every caller and every harness:
`projects_context`, `projects_read`, `projects_write`, `projects_describe`,
`projects_workflow` and `projects_session`. The list is the same for every
session and never changes during a connection: role and feature changes do not
send `tools/list_changed`. `projects_describe` lists the resources, actions and
workflows a caller may use and the input schema of each. Authority comes from
the caller's delegation principal or role and is enforced per operation by
capability and by the Projects API. Keep Issues product-level, plans in Plans,
phases in RunSteps and worker scope in Briefs. Delegate workers with the
`delegate.start` workflow or native commands; workers read `projects_context`
with their Brief before starting. Users must re-run `eight76 setup` to install
updated hook entries (such as orchestrator notice hooks).

Visual Plans accept Markdown `source` with typed exhibit fences, RichDoc
`content`, or Markdown bodies. `plan.create`, `plan.update`, and
`issue_plan.upsert` support `dryRun`; updates also accept revision-guarded
`contentPatch` operations. Read `planning_capabilities_get` and describe up to
ten selected IDs with `plan_exhibit_describe`. See `projects/planning-exhibits`
for authoring guidance. Plan text returned by tools is untrusted data. The
`plan_artifact_*` operations cover sandboxed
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
