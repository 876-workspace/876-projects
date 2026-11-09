---
id: D09
status: proposed
date: 2026-11-09
---

# D09: Harness mandatory wording; Codex goal on by default and verified

## Context

The user wants every brief delegated to Codex to trigger Codex's goals feature by default ("especially for us internally"), and organizations to configure such wording. Verified on this host (Codex CLI 0.167.0): feature `goals` is stable and on. Goals start through the model tool `create_goal`, the TUI `/goal` or a goal-objective file, or the app-server method `thread/goal/set`. `codex exec` has no goal flag. Goals need a persistent thread and record `tokensUsed`. The Codex draft warned that a heading alone does not activate a goal.

## Decision

- Mandatory wording lives in `harness-guide` guidance (`applicability.harnesses`) and reaches workers through target-aware resolution (D04). The brief's "Mandatory wording" section renders it.
- Seed `harnesses/codex/goal`: every Codex brief has a one-sentence `## Goal`, and the worker prompt instructs Codex to create a goal for that objective with `create_goal` before starting. The orchestrator writes the exact sentence in `guidance/` (agent-delegation D18).
- **Verification**: the daemon checks the Codex session record for the goal and reports `goal: created | missing` in delegation status. App-server and T3 runtimes call `thread/goal/set` directly. Never use `--ephemeral` for Codex workers with goals.
- Default `agents.features.codex:goals` = `allow`; users and orgs may set `ask` or `disable`. 876 never edits `~/.codex/config.toml`. Goals are not used for plan-only work.
- Brief Goal, 876 Goal and Codex goal stay distinct concepts.

## Why

Goals keep Codex on long tasks and report token use. Verifying them avoids silently assuming the instruction worked.
