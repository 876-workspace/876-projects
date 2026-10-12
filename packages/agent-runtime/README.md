# @876/agent-runtime

876-owned agent runtime: harness detection, Projects MCP reconciliation, and
cross-harness delegation launch. Agents never edit harness configuration
directly; they invoke this trusted layer instead.

## CLI

```bash
876 mcp discover   # installed harnesses + Projects MCP registration table
876 mcp status     # compact per-harness registration state
876 mcp doctor     # checks + recommended action (exit 1 when sync is needed)
876 mcp sync       # reconcile installed harnesses with the canonical server
876 mcp ensure <harness>  # reconcile one harness (claude|codex|opencode|cline|gemini)
```

All commands accept `--json` for agent consumption. `discover`/`status`/
`doctor` are read-only. `sync`/`ensure` merge the canonical registration
into each harness's native config, back up before the first write, refuse
unparseable configs, and support `--dry-run` and `--force` (rewrite
mismatched entries). `876 agent run` (delegation launcher) arrives in a
later milestone.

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

Claude Code, Codex, OpenCode, Cline, Gemini CLI. Detection combines CLI
binary presence with known config paths; registration checks are
name-based and version-tolerant by design.
