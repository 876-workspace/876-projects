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

## Agent daemon

`eight76 daemon` is an optional local service that notices within seconds when
a registered agent process ends. It never blocks or denies anything: with
`PROJECTS_DAEMON=off`, or when the daemon is not running, hooks and every CLI
command still work.

```bash
eight76 daemon run        # foreground (the service entry point is dist/daemon.js)
eight76 daemon start      # ensure it is running, print the pid
eight76 daemon stop
eight76 daemon status [--json]
eight76 daemon install    # systemd user unit, or a launchd agent on macOS
eight76 daemon uninstall
eight76 wait <executionId> | --any [--timeout <ms>] [--json]
eight76 children [--parent <executionId>] [--json]
eight76 cancel <executionId> [--reason <text>]
```

What it does:

- **Watches** processes that harness hooks register (`~/.876/pids/`, scanned
  every 10 s, plus `watch.register` over the socket), polling every 2 s. On the
  first sight of an execution it creates an `observed` runtime binding and sets
  `running`; it heartbeats live processes every 60 s.
- **Runs** managed launches (`launch`): own process group, output in
  `runs/<executionId>.log`, admission on available memory and `after`
  dependencies, `maxRuntimeMs`, `cancel`, and a startup window that only
  journals `startup.unconfirmed` (it never kills).
- **Finalizes** every process that ends: waits up to 30 s for a worker report,
  otherwise writes a synthetic recovery report (exit, diff since the baseline,
  scope check against the Brief, redacted output tail), sends the terminal
  runtime update, and ends the session if it is still open.
- **Survives** restarts and an unreachable API: a journal and an outbox with
  retry (1 s to 60 s, dropped after 24 h) live in `~/.876/daemon/`
  (`PROJECTS_DAEMON_DIR` overrides it). A process that ended while the daemon
  was down is finalized as `lost`.

`wait` blocks on the daemon's next terminal event and falls back to polling the
API every 5 s. It prints one line, `<executionId> <status> reason=<endReason|none>
report=<reportId|none>`, and exits 0, or 2 on timeout. The daemon is a separate
bundle (`dist/daemon.js`) so its idle memory stays below 80 MB; hooks start it
with `ensureDaemon` from `@876/projects/agent-daemon`.

## Delegation and launch profiles

### `eight76 delegate`

Delegate a task or Brief to a background worker managed by the 876 daemon. 876 creates or reuses the Brief, runs preflight checks without calling a model, selects a healthy route, launches the worker, and tracks its lifecycle.

```bash
eight76 delegate --task <text>|--brief <id> \
  [--role implementer|researcher|reviewer|verifier|planner|documenter] \
  [--profile <name> | --harness <harness> --model <model> [--effort <effort>]] \
  [--cwd <path>] \
  [--scope <glob>…] [--forbid <glob>…] \
  [--after <id>…] \
  [--max-runtime <ms>] \
  [--wait [--timeout <ms>]] \
  [--install] \
  [--json]
```

- `--task <text>`: Prompt / task instructions for the worker. Creates a new Brief when `--brief` is omitted.
- `--brief <id>`: Existing Brief ID to (re)attempt.
- `--role`: Delegation role (defaults to `implementer`), determining routing order.
- `--profile`: Named launch profile from `~/.876/profiles.json`.
- `--harness`, `--model`, `--effort`: Direct route override.
- `--cwd`: Working directory (defaults to current directory).
- `--scope`, `--forbid`: Allowed and forbidden file paths / globs.
- `--after`: Child task IDs that must complete before this worker starts.
- `--max-runtime`: Hard cap in milliseconds on total process runtime.
- `--wait`: Block until completion or timeout (default 600,000 ms, max 1,800,000 ms).
- `--install`: Run `pnpm install --frozen-lockfile` if dependencies are missing.
- `--json`: Output structured JSON.

### `eight76 profiles`

Manage host-local launch profiles configured in `~/.876/profiles.json`.

```bash
eight76 profiles list [--json]
eight76 profiles add <name> --harness <harness> --model <model> [--effort <effort>] [--account <account>] [--env K=V...] [--access standard|trusted]
eight76 profiles remove <name>
eight76 profiles check [<name>] [--json]
```

- `list`: Show all configured profiles.
- `add`: Add or update a profile entry with harness, model, and optional environment/flags.
- `remove`: Delete a profile.
- `check`: Run preflight checks on one or all profiles without invoking models.

## Build and install

`eight76`, the hooks and the MCP server run prebuilt bundles; nothing compiles
at runtime. Build both from the repository root with `pnpm agent-tools:build`
(DTS off, bounded heap, `dist/build-info.json` written), and install the
wrappers with `scripts/agent-tools/install.sh`. `eight76 doctor` reports each
bundle's provenance and whether it is `current` or `stale`; non-hook commands
print one stderr warning for a stale CLI build. Hooks never build, never print
build messages and never deny a tool call. See
[../scripts/agent-tools/README.md](../scripts/agent-tools/README.md).

## Delegated launch

```bash
eight76 agent run codex --run <runId> --parent-execution <execId> \
  --issue <issueId> --task <taskId> --brief <briefId> --ensure -- codex exec "Implement the assigned work"
```

`agent run` starts a detached supervisor and returns after server activity
confirms the child connected (or the startup timeout expires). With a task and
Brief, it prepares a scoped assignment before starting the supervisor. The
supervisor owns termination, credential
refresh, and reconciliation. `--json` returns the execution ID and startup
status. `agent delegate` builds the harness command from the assignment:

```bash
eight76 agent delegate --run <runId> --parent-execution <execId> \
  --issue <issueId> --task <taskId> --brief <briefId> --harness codex --json
```

The launcher strips orchestrator credentials from the child environment. A
tracked `agent run` without a task or Brief uses legacy execution preparation.
`--degraded` launches explicitly untracked; `--dry-run` runs the
preflight only. Degraded foreground launches exit with the child's exit code.
`--task` links the child to a task assigned to the parent orchestrator.

A delegated worker is named after its work, not its harness or the Run: the
Projects API resolves the name from the worker's session title, then the linked
Brief title, Task title, assigned Issue title and plan tasks. So `--brief` and
`--task` (set from `agent delegate` and the dispatch queue) are what name a
launch; there is no separate `--name`. Give Briefs and Tasks descriptive titles.

The Run queue is configured and populated through the Projects SDK or MCP
`dispatch_config` and `dispatch_enqueue` tools. Start its detached supervisor
with `eight76 agent dispatch --run <runId> --parent-execution <execId>`.
Retries use the configured model profiles and keep the assigned worktree.
After resolving a blocker, `dispatch_retry` can requeue the item and append
retry profiles without discarding its attempt history.

An organization can set its preferred harness order and model keys through
the SDK's `agentConfiguration.updateRouting` or MCP `agent_routing_config`.
`agent delegate --harness auto --model auto` selects an installed executable
in that order and resolves the model through an active AI-catalog binding.
If no configured model is available, automatic model selection fails with
`MODEL_UNSUPPORTED`; no model identifier is guessed. For `agent run`, automatic
routing requires `--prompt` instead of an explicit command.

Tracked launches need the same environment as the Projects MCP:
`PROJECTS_API_URL`, `PROJECTS_ORGANIZATION_ID`, `API_876_SECRET_KEY`
(or `PROJECTS_INTERNAL_KEY`), and `API_URL` for service-token exchange.

## Launch profiles

Host-local launch profiles configure model, harness, access permissions, environment overrides, and auth checks for delegated workers in `~/.876/profiles.json` (permissions `0600`).

```bash
# List launch profiles
eight76 profiles list [--json]

# Add a launch profile
eight76 profiles add fast --harness agy --model gemini-3.8-flash-high --access standard
eight76 profiles add deep --harness claude --model claude-3-7-sonnet --effort high --access standard

# Verify preflight requirements without launching
eight76 profiles check fast
eight76 profiles check

# Remove a launch profile
eight76 profiles remove fast
```

### Preflight checks

Preflight validates prerequisites before launching a delegated worker without invoking paid model APIs:

- Workspace existence and dependency installation (`package.json` with `node_modules`)
- Route health and active suspension status (`route-suspended`)
- Harness binary installation and version compatibility (`harness-unavailable`)
- Model validation against harness listing commands and the AI catalog (`invalid-model`)
- Access mode compatibility (`standard` vs `trusted`) (`access-unsupported`)
- Authentication verification via profile `authCheck` commands (`auth-required`)
- Projects MCP server responsiveness (`mcp-unavailable`)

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
