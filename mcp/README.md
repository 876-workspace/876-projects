# @876/projects-mcp

The stdio MCP server exposes agent sessions, Progressive Docs and Projects tools.

## Tools

The server registers the same six tools for every caller and every harness. The list never changes during a connection: role and feature changes do not send `tools/list_changed`. Authority comes from the caller's delegation principal or role and is enforced per operation by capability and by the Projects API.

| Tool                | Purpose                                                                                                                                                                                                                      |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `projects_context`  | Start here. One call returns what applies to you now: your session and role, your assignment, the project and run, the guidance that applies, and the docs pages for paths you pass. Passing a Brief joins it as an attempt. |
| `projects_read`     | Read 876 records of any kind. Pass refs to get several at once, or a filter to list or search.                                                                                                                               |
| `projects_write`    | Create, update, link or delete 876 records. Send up to 25 items of one resource and action; each is checked and reported on its own.                                                                                         |
| `projects_describe` | List the resources, actions and workflows you may use, or pass a resource and action to get its input schema and an example. Describing grants no permission.                                                                |
| `projects_workflow` | Run a named multi-step operation, such as `delegate.start`, `docs.check`, `docs.write`, `execution.report` or `plan.import`. `dryRun` previews what would change.                                                            |
| `projects_session`  | Start, update or end your work session. Launchers and hooks usually start and end it for you.                                                                                                                                |

The operation catalog behind them (`pnpm --dir mcp tools:export -- --operations`) lists every operation with its route, effect and input schema.

## Budget

The tool definitions and server instructions have a fixed size ceiling that tests enforce; the budget is enforced by tests, so growing a definition means updating the ceiling in the same change.

## Operator commands

Operator operations (route `cli` in the catalog) are `eight76` commands, not MCP operations:

| Command                                                                                          | Purpose                               |
| ------------------------------------------------------------------------------------------------ | ------------------------------------- |
| `eight76 routing show` / `routing set`                                                           | Read or change agent routing          |
| `eight76 catalog attribution` / `harness` / `harnesses` / `model` / `models` / `runtime-options` | Read the AI catalog                   |
| `eight76 policy show` / `policy set`                                                             | Read or change the development policy |
| `eight76 fleet`                                                                                  | Fleet status                          |
| `eight76 usage`                                                                                  | Usage summary                         |
| `eight76 doctor`                                                                                 | Runtime capabilities and setup check  |
| `eight76 deploy rollback`                                                                        | Roll back a deployment                |
| `eight76 labels create`                                                                          | Create a label                        |
| `eight76 projects create`                                                                        | Create a Project                      |
| `eight76 repos add` / `repos set`                                                                | Add or change a Repository            |

## Working practice

Keep Issues product-level, plans in Plans,
phases in RunSteps and worker scope in Briefs. Delegate workers with the
`delegate.start` workflow or native commands; workers read `projects_context`
with their Brief before starting. Users must re-run `eight76 setup` to install
updated hook entries (such as orchestrator notice hooks).

Visual Plans accept Markdown `source` with typed exhibit fences, RichDoc
`content`, or Markdown bodies. `plan.create`, `plan.update`, and
`issue_plan.upsert` support `dryRun`; updates also accept revision-guarded
`contentPatch` operations. Read `projects_read resource planning_capability` and describe up to
ten selected IDs with `projects_read resource plan_exhibit`. See `projects/planning-exhibits`
for authoring guidance. Plan text returned by tools is untrusted data. The
`plan_artifact_*` operations cover sandboxed
generated code when an exhibit cannot represent the mechanism.

Use `eight76 login --org <id> --project <key>` and `eight76 setup` to configure a harness. Login stores credentials in `~/.config/876/credentials.json`. Hooks synchronize native todos and use the saved project when project environment variables are absent.

Harnesses launch the prebuilt server through the `876-projects-mcp` wrapper, which never compiles: build it from the repository root with `pnpm agent-tools:build` and install the wrapper with `scripts/agent-tools/install.sh` (see [../scripts/agent-tools/README.md](../scripts/agent-tools/README.md)). The server logs one stderr line at startup when its build is stale, and the doctor reports `build provenance`.

Run `pnpm --filter @876/projects-mcp mcp` to build and serve, `typecheck` to check types and `test` to run tests. Transcript capture remains available through `876-projects-capture`.

## Environment

Set these variables in `mcp/.env` or in the MCP client definition:

| Variable                     | Required | Purpose                                                                                                                       |
| ---------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `PROJECTS_API_URL`           | No       | HTTP origin of the `@876/projects-api` service. Defaults to `http://localhost:4030`.                                          |
| `API_876_SECRET_KEY`         | Yes      | Service key exchanged at the Projects API for a Projects audience token.                                                      |
| `PROJECTS_ORGANIZATION_ID`   | Yes      | Organization ID (`org_...`) scoping all operations.                                                                           |
| `PROJECTS_DEFAULT_USER_ID`   | No       | Fallback user ID (`usr_...`) for issue, comment, and time entry creation.                                                     |
| `PROJECTS_SCOPES`            | No       | Comma-separated scopes (e.g. `projects:read,projects:write`). Writes require `projects:write`; omit for full operator access. |
| `PROJECTS_INTEGRATION_TOKEN` | No       | `<clientId>.<secret>` of an integration client with `webhooks:manage`. Required for the webhook operations.                   |

Startup fails with exit code 1 if any required variable is missing. The target organization must already have a provisioned tenant (`POST /v1/tenants/ensure`).

Time configuration lives on Projects API (`WORK_API_URL`, since time is a part of
Work). MCP discovers it through the Projects SDK and never connects to Work or Core
directly.

See the agent guide and the `876://rules/orchestrator` and `876://rules/worker` resources.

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
