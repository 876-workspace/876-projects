# Projects owns restarts after a Rex or host restart

## Context

Rex has a program resume protocol (OSC 7577) with trust rules. Projects has `resume.ts` (`RESUME_COMMANDS`, `resumeCommandFor`, `buildResumeMetadata`). If both act, a harness can run twice on the same worktree.

## Decision (agreed 2026-12-19)

Projects owns restarts through `resume.ts`. The wrapper does not register a Rex resume command. A restart creates a new attempt on the same Execution, never a continued process. Phase 5 confirms or changes this after observing Rex's resume behaviour on powerhouse.

## Blocks

Only the restart part of Phase 5.
