# D03 — Children identify themselves by context propagation

Status: accepted (2026-11-08).

## Context

Today identity is pushed down by the launcher (`PROJECTS_EXECUTION_ID` + `PROJECTS_DELEGATION_TOKEN`). A child started any other way cannot say who its parent is, which is the only reason the PreToolUse gate existed. The user requires that "a sub agent should know who the parent agent is … the session that is running the sub agent … the exact session ID", without forcing launches through a gate.

## Decision

Child-side resolution order, first hit wins, never blocking:

1. Managed env: `PROJECTS_EXECUTION_ID` (+ token).
2. `PROJECTS_PARENT_SESSION` (an `agex_…` id or native ref `<harness>:<nativeSessionId>[#<agentId>]`) and optional `PROJECTS_BRIEF_ID`. Claude Code parents export it from the SessionStart hook into `$CLAUDE_ENV_FILE`, which Claude Code runs before every later Bash command (verified in code.claude.com/docs/en/hooks, "Persist environment variables"). Self-references are ignored.
3. Process ancestry against the pid registry `~/.876/pids/<pid>.json` (pid + start time).
4. Brief claim: the first `brief_context({ brief })` call attaches the session as an attempt on the Brief.
5. Otherwise a standalone root session (or nothing if 876 is not configured).

Shared implementation: `sdk/src/agent-lineage.ts` (`@876/projects/agent-lineage`).

## Why

Environment inheritance is the standard way to propagate context to child processes (as with trace context); ancestry covers harnesses that scrub env; the Brief claim covers other machines and runtimes 876 does not control.

## Consequences

- New column `Execution.nativeRef`; API resolves native-ref parents and creates the parent's root session if it does not exist yet.
- Limitation: CLIs launched from inside a Claude Code subagent link to the root session (shared env file); launch intents with `agent_id` refine it when available.
- The historical ancestry helper (`git show ccd174f2:apps/projects-mcp/src/capture/host-ancestry.ts`) is the reference for the walk.
