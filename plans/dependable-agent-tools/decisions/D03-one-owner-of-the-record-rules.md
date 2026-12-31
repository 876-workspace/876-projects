# One owner of the record rules

Status: agreed

## Context

Three places say what a record needs: `RECORD_HEADINGS` and its neighbours in `sdk/src/work-lints.ts`, the handbook in `.agents/rules/projects`, and a Python script on each machine that Claude Code runs before a write. They disagree, so an agent that follows the tool help is refused by the script.

## Decision

`sdk/src/work-lints.ts` holds the rules. The check before a write, `projects_describe` and the errors of the API read them from there. The check becomes a command of `eight76` and is installed by `eight76 setup` like the other hooks. The script on the machines goes.

The check stays as strict as the script is today. One thing changes: a long Issue without a Goal passes when its text gives the reason in a line that begins with `No Goal:`.

## Consequences

A change of a rule is one change in the repository, with a test. The handbook text is edited in 876 Projects and mirrored, so its wording is not part of this plan.
