# @876/agent-runtime

876-owned agent runtime: harness detection, Projects MCP reconciliation, and
cross-harness delegation launch. Agents never edit harness configuration
directly; they invoke this trusted layer instead.

## CLI

```bash
eight76 projects init --dry-run  # preview managed repository files and MCP registration
eight76 projects init --harness codex
eight76 projects doctor --check # contract health; registration is not activation/Live
eight76 mcp discover   # installed harnesses + Projects MCP registration table
eight76 mcp status     # compact per-harness registration state
eight76 mcp doctor     # checks + recommended action (exit 1 when sync is needed)
eight76 mcp sync       # reconcile installed harnesses with the canonical server
eight76 mcp ensure <harness>  # reconcile one harness (claude|codex|opencode|cline|gemini|agy)
```

Repository setup owns only marker-delimited blocks and the generated
`.agents/rules/876-projects.md`. It preserves customer content, respects Claude
imports of AGENTS, and refuses corrupt markers, hand-edited managed content and
write-through symlinks. `--repo <path>` selects a checkout; `--all-installed`
reconciles installed adapters. No full guide library or legacy alias is installed
into a customer repository. See [guidance architecture](../../docs/architecture/projects-guidance.md).

All commands accept `--json` for agent consumption. `discover`/`status`/
`doctor` are read-only. `sync`/`ensure` merge the canonical registration
into each harness's native config, back up before the first write, refuse
unparseable configs, and support `--dry-run` and `--force` (rewrite
mismatched entries).

## Delegated launch

```bash
eight76 agent run codex --run <runId> --parent-execution <execId> \
  --issue <issueId> --ensure -- node -e "console.log('hi')"
```

`agent run` executes the delegation preflight (installed + Projects MCP,
optionally `--ensure` to reconcile), creates the child execution, issues
a short-lived scoped delegation token, launches the command with only
child-scoped credentials in its environment (orchestrator secrets are
stripped, stale tokens never inherited), observes termination, then
reconciles the execution to completed/failed and revokes the token.
`--degraded` launches explicitly untracked; `--dry-run` runs the
preflight only. The launcher exits with the child's exit code.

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

Claude Code, Codex, OpenCode, Cline, Gemini CLI, Antigravity (`agy`).
Detection combines CLI binary presence with known config paths;
registration checks are name-based and version-tolerant by design.
Antigravity uses the global `~/.gemini/config/mcp_config.json`
(`mcpServers` key, also managed by `agy mcp`).
