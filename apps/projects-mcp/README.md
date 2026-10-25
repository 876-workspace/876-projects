# @876/projects-mcp

The stdio MCP server exposes agent sessions, Progressive Docs and Projects tools.

The default `agent` profile includes session tracking (including children), Execution Report submission and reading, on-demand guidance, `docs_check` / `docs_write`, issue basics and Goals. The `worker` profile updates an assigned child session and submits its report. The `full` profile exposes every remaining tool, including git reconciliation, work authorization and transcript tools. Profiles select tool surfaces, not harnesses; no profile configuration is needed for ordinary orchestration.

Use `eight76 login --org <id> --project <key>` and `eight76 setup` to configure a harness. Login stores credentials in `~/.config/876/credentials.json`. Hooks synchronize native todos and use the saved project when project environment variables are absent.

Run `pnpm --filter @876/projects-mcp mcp` to build and serve, `typecheck` to check types and `test` to run tests. Transcript capture remains available through `876-projects-capture`.

## Environment

Set these variables in `apps/projects-mcp/.env` or in the MCP client definition:

| Variable                   | Required | Purpose                                                                                                                       |
| -------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `PROJECTS_API_URL`         | No       | HTTP origin of the `@876/projects-api` service. Defaults to production (`https://876-projects-api.vercel.app`).               |
| `API_876_SECRET_KEY`       | Yes      | Service key used to mint the Projects and Time audience tokens.                                                               |
| `API_URL`                  | Yes      | Core API origin used to exchange service keys for audience tokens.                                                            |
| `PROJECTS_ORGANIZATION_ID` | Yes      | Organization ID (`org_...`) scoping all operations.                                                                           |
| `PROJECTS_DEFAULT_USER_ID` | No       | Fallback user ID (`usr_...`) for issue, comment, and time entry creation.                                                     |
| `PROJECTS_SCOPES`          | No       | Comma-separated scopes (e.g. `projects:read,projects:write`). Writes require `projects:write`; omit for full operator access. |

Startup fails with exit code 1 if any required variable is missing. The target organization must already have a provisioned tenant (`POST /v1/tenants/ensure`).

See [the agent guide](../../docs/projects/mcp-agent-guide.md) and the `876://rules/orchestrator` and `876://rules/worker` resources.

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
