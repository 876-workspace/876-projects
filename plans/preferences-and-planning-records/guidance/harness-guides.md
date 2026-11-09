# Harness guides (kind `harness-guide`, shared by both editions)

Seeded by Phase 03a into a new `harnessGuides` array in `sdk/src/guidance/seed.ts`. Each entry is `{ slug, name, summary, rules, harnesses, roles, workIntents, enforcement }`; `applicability` = `{ harnesses, roles, workIntents }`. Install exactly.

## `harnesses/codex/goal` (D09)

- name: `Codex goal for every Brief`
- harnesses: `['codex']`
- roles: `[]` (all roles)
- workIntents: `['implementation', 'verification', 'review', 'documentation']`
- enforcement: `recommended`
- summary: `When Codex works on a Brief, it first creates a Codex goal for the Brief's objective, so it keeps working until the objective is met or truly blocked.`
- rules:
  - `Orchestrators: give every Brief for Codex a one-sentence objective under the heading Goal, and start the worker prompt with the Codex goal line.`
  - `Codex workers: before any other work, call create_goal with the Brief's objective as the goal objective.`
  - `Do not create a goal for planning-only work, and do not run Codex with --ephemeral when it must keep a goal.`
  - `When the objective is met, mark the goal complete with update_goal; mark it blocked only after the blocker repeats.`

The Codex goal line that `delegate` adds to a Codex worker's prompt is in `runtime-text.md` §5.

## Trigger words

Never install these words anywhere in 876 text unless the feature they trigger is allowed for that session (D10). Phase 06 tests every seeded text against this list.

| Word         | Harness     | Effect                                                                                           |
| ------------ | ----------- | ------------------------------------------------------------------------------------------------ |
| `ultracode`  | Claude Code | Opts the turn into the Workflow tool (dynamic multi-agent orchestration). Trigger on by default. |
| `ultrathink` | Claude Code | Raises thinking budget for the turn.                                                             |
