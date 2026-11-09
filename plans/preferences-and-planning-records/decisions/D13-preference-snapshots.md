---
id: D13
status: proposed
date: 2026-11-09
---

# D13: Briefs and Executions snapshot effective preferences and binding decisions

## Context

An administrator may change a brief template or a decision while workers are running. The Codex draft proposed snapshots so running contracts do not shift under a worker.

## Decision

- Creating a Brief revision stores the effective authoring preferences (template revisions, detail level, size limits, mandatory wording) and the pinned revisions of its binding Decisions.
- An Execution stores the snapshot of the Brief revision it runs.
- Writing-style changes affect only new Briefs. Enforced controls (security, model deny, feature disable, budget block) apply immediately.
- The UI marks a Brief whose pinned decision was later superseded.

## Why

Workers keep a stable contract, history shows what was actually asked, and revocations still take effect at once.
