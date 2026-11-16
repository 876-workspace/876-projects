---
id: D08
status: accepted
date: 2026-11-16
decided-by: user
---

# D08: Measure in real harnesses

## Status

Accepted (user, 2026-11-16: "yes all decisions accepted").

## Context

Claude Code defers MCP tools; Codex, agy and opencode load them in full. Server-side counts don't show what a client actually loads.

## Decision

- Phase 0 records the baseline, and Phase 6 the result, for Claude Code (`/context`), Codex and agy (first-turn input tokens for the same one-line prompt, with 876 on and off).
- Phase 6 runs three scripted scenarios per harness (worker, orchestrator, read-only) and records call count, retries and failures.
- Phase 0 records whether Codex and agy forward `outputSchema`.

## Rationale

The user's goal is spending less usage, which only harness numbers show.

## Alternatives considered

- *Server-side estimates only*: what ChatGPT proposed; can't see client behaviour.

## Consequences

Measurements need the harnesses logged in, so the orchestrator runs them, not workers.
