---
name: delegation
description: Coordinate authorized AI delegation or invoke another model CLI for a scoped task.
---

# delegation

Current user and harness instructions decide whether delegation is allowed and which model to use.
This skill grants no delegation, commit, push, or external messaging permission.

Create or choose 876 Issues for the work. Launch every worker with
`eight76 agent run <harness> --run <runId> --parent-execution <session> --issue <id> [--role <role>] -- <harness command>`.
Use a short prompt pointing to the Issue; the worker reads its description and
comments, tracks progress (keep exactly one task in_progress at a time), comments findings, submits a final Execution Report,
and ends its session. Do not write repository brief, log, or report files.

Read [.agents/skills/delegation/references/cli.md](references/cli.md) only for the selected
harness and task. For a connector-only GPT Web brief, also read
[the GPT Web procedure](references/gpt-web.md). Do not load unrelated harness sections.
