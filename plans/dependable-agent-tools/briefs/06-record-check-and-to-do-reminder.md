# Record check and to-do reminder in the repository

Issues: PROJ-1481, PROJ-1535, PROJ-1532, PROJ-1548. Report: `reports/06-record-check-and-to-do-reminder.md`. Follow D03.

## Objective

An agent that follows `projects_describe` passes the record check at the first try, and the to-do reminder comes once for each step.

## Scope

- `sdk/src/work-lints.ts`
- `mcp/src/gateway/describe.ts`
- `cli/src/integration`: the new check, `hook-config.ts`, `setup.ts`, `doctor.ts`, `hook-todos.ts`
- `cli/src/cli.ts`, one line that routes the hook
- `apps/api/src/modules/issues/issues.service.ts`, only if the table changes its error text

## Current code

A Python script on each machine runs before `mcp__876-projects__projects_write` in Claude Code. It reads the call from stdin and answers with a `PreToolUse` decision. This is all it checks, for each item:

| Record | Condition | Refusal |
| --- | --- | --- |
| Goal, create, or update with `summary` | `summary` is empty | Goal needs a one-paragraph summary |
| Goal, create, or update with `description` | One of the headings `Summary`, `Success measures`, `Out of scope` is missing | Names the heading |
| Issue, create | `summary` is empty | Issue needs a plain-language summary |
| Issue, create, type `task` or none | `description` over 300 characters without `Objective` | Names `Objective` and `Requirements`, and the type `feature` |
| Issue of type `feature`, create, or update with `type` and `description` | `Problem or use case` or `Proposed capability` is missing | Names the heading |
| Issue of type `bug`, the same | `Steps to reproduce`, `Expected behaviour` or `Actual behaviour` is missing | Names the heading |
| Issue, create | `description` over 300 characters and no `goal` | "Link the Issue to its Goal (goal) or say why it has none." No reason is accepted. |

A heading is a line of `##` or `###` with the name, in any case. Any error in the script lets the call through.

What the agent reads before the call says something else:

- `RECORD_HEADINGS` in `work-lints.ts:523` has `needs: []` for Issues and Goals, so `projects_describe` shows nothing as needed. Its example for `issue:feature` has no headings at all and is refused by the script.
- `TITLE_RULE` (`:607`) and `ISSUE_CREATE_RULE` (`:611`) ask for "a plain outcome". The handbook (`.agents/rules/projects/titles.md`) says: name the thing, and an outcome does not belong in a title.

In four days the check refused 48 calls, most of them with several Issues.

## Target design

1. `work-lints.ts` holds the table above. `needs` names the required headings for `goal`, `issue:bug`, `issue:feature`, and `issue` over 300 characters. One pure function, for example `checkRecordWrite(resource, action, input)`, returns the problems. Every example in the file passes it.
2. A long Issue without `goal` passes when its description has a line that begins with `No Goal:` and at least three words after it. The refusal says exactly that: `Link its Goal (goal), or add a line "No Goal: <why>".`
3. `TITLE_RULE` becomes: "Name the thing in plain sentence case, about 80 characters, without Issue keys, labels, bracketed tags or an outcome claim." Look for the old sentence in the whole repository, also in templates and tool help.
4. `projects_describe` for `create` and `update` shows the needed headings and the rule for the Goal, within its size limits.
5. `eight76 hook record-check` reads the call from stdin and answers as the script does: the same JSON, all problems of all items in one answer, exit code 0. It accepts any server name that contains `876` and the tool `projects_write`. It needs no network and no saved login. It lets the call through on every error, and it answers within 300 milliseconds on a normal machine: do not load the whole command line for it. Look at how `path-check` does it.
6. `eight76 setup` installs it for Claude Code as a `PreToolUse` entry with a timeout, beside `path-check`, and replaces an entry whose command ends in `876-record-check`. Other entries of the user stay untouched. For Codex and the other tools, add it only where their hooks can match an MCP tool and refuse it; name in the report which can. `eight76 doctor` reports when it is missing.
7. `todoReminder` (`hook-todos.ts`) reminds once for each step in progress. The step is the title in the list it read. A new list with another step resets it. A session that never sent a list is reminded as today, and at most once an hour.

## Tests to write

| Case | Expected |
| --- | --- |
| Each row of the table | The refusal |
| Every example of `RECORD_HEADINGS` as a create | Accepted |
| Long Issue with "No Goal: single defect of the hooks." | Accepted |
| Long Issue with "No Goal:" and nothing after it | Refused |
| 13 Issues in one call, two of them wrong | One answer that names the two by their number |
| Broken JSON, another tool, a read | Let through |
| Setup over settings with the old script and an entry of the user | Old replaced, the other kept; a second run changes nothing |
| Same step for 60 minutes | One reminder |
| Next step, again 15 minutes | One more |

## Constraints

- The check gets no weaker and no stricter, apart from `No Goal:`.
- The text of the handbook files with `876:shared` at their top is not edited here.
- The check does not look at whether the agent read the guide (PROJ-1541).

## Acceptance criteria

- [ ] What `projects_describe` shows is enough to pass the check.
- [ ] The rules exist in one place.

## Verification

The tests of `sdk/src/work-lints`, `cli/src/integration`, `mcp/src/gateway/describe.test.ts` and `sizes.test.ts`, and the typechecks of `sdk`, `cli`, `mcp` and `apps/api`. Give the measured time of the hook over 20 runs.
