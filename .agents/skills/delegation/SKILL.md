---
name: delegation
description: Coordinate authorized AI delegation or invoke another model CLI for a scoped task.
---

# delegation

Current user and harness instructions decide whether delegation is allowed and which model to use.
This skill grants no delegation, commit, push, or external messaging permission.

Create or choose 876 Issues for the work. Launch every worker with
`eight76 agent run <harness> --run <runId> --parent-execution <session> --issue <id> --brief <briefId> [--role <role>] -- <harness command>`.
Keep Issues product-level (what, why and acceptance). Create and link a Plan with
`plan_create` / `plan_links_update`, pin its revision on the Run, create phases with
`run_steps_create` and worker assignments with `briefs_create` (scope paths,
forbidden paths, verification). Retry with a successor Brief and
`continuationReason`; do not replace Issue descriptions with implementation text.
Use a short prompt pointing to the Brief ID; the worker reads `brief_context` and Issue
comments, tracks progress (keep exactly one task in_progress at a time), comments findings, submits a final Execution Report,
and ends its session. Do not write repository brief, log, or report files.

Read [.agents/skills/delegation/references/cli.md](references/cli.md) only for the selected
harness and task. For a connector-only GPT Web brief, also read
[the GPT Web procedure](references/gpt-web.md). Do not load unrelated harness sections.
