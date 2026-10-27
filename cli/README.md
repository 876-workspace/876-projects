# @876/agent-runtime

876-owned agent runtime: harness detection, Projects MCP reconciliation, and
cross-harness delegation launch. Agents never edit harness configuration
directly; they invoke this trusted layer instead.

## CLI

```bash
eight76 connect [--url <origin>] [--device]
eight76 login --org <organizationId> --project <projectKey>
eight76 setup
eight76 doctor
eight76 mcp discover
eight76 mcp sync
eight76 mcp ensure codex
```

`connect` is the one-step setup: it discovers the authorization server at
`<origin>/.well-known/oauth-authorization-server` (RFC 8414), signs the user
in with **one browser login** — authorization code + PKCE against a
`127.0.0.1` loopback callback (RFC 8252) — or the RFC 8628 device grant when
the machine is headless (`--device` or no TTY), then configures every
detected harness (non-interactive `setup`) and prints a `doctor` summary.
No platform keys are ever requested; the published skill file
([../docs/projects/agent-connect-skill.md]) tells agents to run `npx -y
@876/projects@latest connect` and then `doctor`. See
[../docs/architecture/agent-connect.md] for the design.

Login saves credentials and an optional default project in `~/.config/876/credentials.json` with mode 0600. It prompts for the default project interactively. Hook auto-start uses explicit PROJECTS_PROJECT_ID or PROJECTS_PROJECT_KEY first, then the saved default. Setup installs MCP entries and session/todo hooks for selected supported harnesses. Hooks start assigned work on the first nonempty todo write in that project, then mirror changes including clears. Connection and prompt events do not create cards; prompts reuse an existing binding and record activity without publishing chat text. Review/trust the new hooks in the harness when required. See the [agent guide](../docs/projects/mcp-agent-guide.md) for the per-harness mappings and platform limits.

The credential file is versioned. Version 1 is the legacy flat platform-key
shape written by `login`; version 2 adds an OAuth `connect` session (per-user
per-device access + refresh tokens) and keeps any legacy fields readable for
pre-2.0 consumers. Hook and MCP credential reads should use
`readConnectAccessToken(homeDir)`, which refreshes the access token on
expiry and persists the rotation (still 0600), and
`createConnectServiceCredential` for token-based Projects clients. The key
flow stays available as a fallback while `connect` server endpoints are not
deployed.

Hooks pick their credential in this order: a delegation token
(`PROJECTS_DELEGATION_TOKEN` with `PROJECTS_API_URL` and
`PROJECTS_ORGANIZATION_ID`), then the legacy platform key, then the `connect`
session. All three build the same hook client (`createHookClient`), which
attaches the per-session `agentSessionId` to each update and end call.

All commands accept `--json` for agent consumption. `discover`/`status`/
`doctor` are read-only. `sync`/`ensure` merge the canonical registration
into each harness's native config, back up before the first write, refuse
unparseable configs, and support `--dry-run` and `--force` (rewrite
mismatched entries).

## Delegated launch

```bash
eight76 agent run codex --run <runId> --parent-execution <execId> \
  --issue <issueId> --task <taskId> --ensure -- node -e "console.log('hi')"
```

`agent run` executes the delegation preflight (installed + Projects MCP,
optionally `--ensure` to reconcile), creates the child execution, issues
a short-lived scoped delegation token, launches the command with only
child-scoped credentials in its environment (orchestrator secrets are
stripped, stale tokens never inherited), observes termination, then
reconciles the execution to completed/failed and revokes the token.
`--degraded` launches explicitly untracked; `--dry-run` runs the
preflight only. The launcher exits with the child's exit code.
`--task` links the child to a task assigned to the parent orchestrator.

Tracked launches need the same environment as the Projects MCP:
`PROJECTS_API_URL`, `PROJECTS_ORGANIZATION_ID`, `API_876_SECRET_KEY`
(or `PROJECTS_INTERNAL_KEY`), and `API_URL` for service-token exchange.

## Library

```ts
import {
  discoverHarnesses,
  hostEnvironmentFromProcess,
} from '@876/agent-runtime'

const detections = await discoverHarnesses(hostEnvironmentFromProcess())
```

`CANONICAL_PROJECTS_MCP` is the 876-owned source of truth for the Projects
MCP registration; adapters translate it into each harness's native format.

## Supported harnesses

Claude Code, Codex, OpenCode, Cline, Antigravity (`agy`).
Detection combines CLI binary presence with known config paths;
registration checks are name-based and version-tolerant by design.
Antigravity uses the global `~/.gemini/config/mcp_config.json`
(`mcpServers` key, also managed by `agy mcp`).
Setup installs its named `eight76` hook group in `~/.gemini/config/hooks.json`.
SessionStart injects the existing execution ID; PreInvocation and Stop observe
model identity. Antigravity has no documented native todo, child lifecycle,
compaction or conversation-end hook: use `session_update` and `session_end`;
tracked launches supply the worker protocol and reconcile process termination.
`GEMINI.md` remains supported alongside `AGENTS.md`.

```bash
eight76 setup --dry-run
eight76 agent run agy --run <runId> --parent-execution <execId> \
  --issue <issueId> -- agy --print "Implement the assigned issue" --model <model> --effort high
```
