# One Codex worker per phase, one at a time

## Context

The fleet rules put Codex Sol first for implementation. On 2026-12-01 the Gemini accounts were exhausted, and the main host's swap was full.

## Decision

Each phase goes to one Codex worker (`gpt-6.2-sol`, medium effort) launched through `eight76 run --brief`, in the worktree `/root/wt/projects-design-system`. Only one worker runs at a time. Phase 8 (documentation) goes to Gemini Neon or Hydrogen when their quota returns, otherwise to a free model. The orchestrator reviews each phase's full diff and commits it.

## Consequences

The delivery is sequential: eight phases in order.
