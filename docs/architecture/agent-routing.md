# Agent Routing and Route Health

## Overview

876 Projects manages agent execution and worker delegation across multiple AI harness providers (such as Claude Code, Codex, Antigravity, OpenCode, and Gemini CLI). To ensure robust delegation without wasting quota or repeatedly attempting broken routes, the runtime provides launch profiles, preflight environment validation, and dynamic route health tracking.

## Launch Profiles

Launch profiles are host-local configurations stored in `~/.876/profiles.json` (managed via `eight76 profiles <list|add|remove|check>`). Each profile specifies:

- `harness`: The harness binary to invoke (e.g. `codex`, `claude`, `agy`, `opencode`).
- `model`: Model identifier (e.g. `gpt-5`, `claude-sonnet-4-5`, `gemini-3.8-flash-high`).
- `effort`: Reasoning effort level (e.g. `low`, `medium`, `high`).
- `access`: Permission mode (`standard` or `trusted`).
- `env` and `args`: Additional environment variables and command-line flags.
- `minMemoryMb` and `maxRuntimeMs`: Resource constraints and runtime limits.

When delegating, an agent can specify an explicit target profile or target harness/model/effort. If omitted, the runtime resolves the best profile based on the delegation role (`implementer`, `researcher`, `reviewer`, `verifier`, `planner`, `documenter`) and the organization's routing policy (`agent_routing_config`).

## Preflight Verification

Before spawning a worker process, the 876 daemon executes preflight checks without calling any LLM:

1. **Workspace integrity**: Verifies that the target `cwd` exists, and detects if a `package.json` exists without `node_modules` (`projects/workspace-not-installed`). If `--install` is passed, `pnpm install --frozen-lockfile` is attempted before failing.
2. **Harness availability**: Confirms that the harness CLI binary exists and executes (e.g. `--version`).
3. **Authentication**: Checks for logged-in status if an auth command is registered.
4. **Model existence**: Checks requested model against cached model listings and the AI catalog seed.
5. **Route suspension**: Checks whether the route is currently suspended for quota or auth exhaustion.

Preflight failures update the execution record to `startup_failed` with a classified end reason and return typed error codes (`projects/workspace-not-installed`, `projects/invalid-model`, `projects/harness-unavailable`, `projects/route-suspended`, etc.).

## Route Health and Suspension

When a worker process exits due to quota exhaustion or rate limits (detected via exit classification and output parsing):

- The daemon marks the route as `suspended` in `POST /delivery/route-health` with an optional parsed `resetAt` timestamp.
- Suspended routes are queried via `route_health_list` and skipped during automatic profile resolution.
- Once the reset timestamp passes (or when the route is manually observed healthy), the route is restored.

## Automatic Fallback

For managed delegations launched without an explicit target profile, if the selected profile fails at startup or exits immediately due to quota exhaustion, the daemon performs **at most one automatic fallback**:

1. Suspends the failed route with the parsed reset time.
2. Creates a single continuation attempt on the same Brief with `continuationNote: "fallback after <reason> on <profile>"`.
3. Launches the continuation on the next healthy profile in the role's routing order.
   The fallback attempt carries the note prefix `fallback after`, which prevents chained or infinite fallback loops across daemon restarts.
