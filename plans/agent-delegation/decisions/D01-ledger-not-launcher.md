# D01 — 876 Projects is the ledger of agent work, not its launcher

Status: accepted (user approved the plan direction, 2026-11-08).

## Context

`eight76 agent run` was the only allowed way to start a worker. It created the child Execution, a delegation token, an observer and an observer credential before spawning (`cli/src/launch.ts:855-1031`), killed workers whose MCP did not call back in time, and a PreToolUse hook denied every other launch (`cli/src/integration/hook-run.ts:39`). The user wants delegation that works for people who use Claude Code, Codex, Cursor or T3 Code without 876 (personal use) and with 876 (work), and that does not conflict with T3 Code's orchestrator, which owns its own processes.

## Decision

876 records work done by agents launched by any means. No 876 component blocks a launch or terminates a process it did not start. When 876 is configured, agents attach themselves (D03); when it is not, harnesses behave exactly as without 876.

## Why

Every mandatory step on the launch path was a failure point that cost a model launch. A ledger can only be wrong about the past; a gate can stop work. T3 Code (and any future runtime) can coexist only if 876 observes rather than owns.

## Consequences

- The PreToolUse deny is removed (Phase 01); its parser is kept to record launch intents (Phase 03).
- Launch-time-only binding goes away (D08); identity propagates by context (D03).
- Reliability work that used to live in the launcher moves into an optional daemon (D04).
