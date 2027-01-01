# Record check and to-do reminder in the repository

## Summary

The rules for a new or changed Goal or Issue now stand in `sdk/src/work-lints.ts` alone. `projects_describe` shows them, and `eight76 hook record-check` refuses a write that breaks them. `eight76 setup` installs that check in place of the script on the machine. The to-do reminder comes once for each step.

## Cause

Confirmed in the code. `RECORD_HEADINGS` had no needed headings for Goals and Issues, and its example of a feature had no headings, so the tool help could not lead to a write that the script accepts. `todoReminder` repeated itself every 15 minutes for the same step.

The script itself is not in the repository. The table in the Brief was taken as its full description.

## Changes

- `sdk/src/work-lints.ts`: `needs` for `goal`, `issue:bug`, `issue:feature` and `issue` (over 300 characters), new examples, the title rule, `RECORD_WRITE_RULES` in place of `ISSUE_CREATE_RULE`, and `checkRecordWrite(resource, action, input)`. The codes of the Brief lints moved from the table into `lintBriefStructure`.
- `mcp/src/gateway/describe.ts`: shows the needed headings, from which length they count, and the rule for summary and Goal, for create and update.
- `cli/src/record-check-hook.ts`: the check. `cli/src/hook-stdin.ts` holds `readHookStdin`, so the check does not load the client of the daemon.
- `cli/src/bin.ts` routes the check before the command line loads. `cli/src/cli.ts` only changes an import. The Brief expected the route there, but `path-check` takes half a second that way.
- `cli/src/integration`: setup installs the check, takes out a command that ends in `876-record-check` and keeps the other hooks of the same entry. Doctor reports a missing check.
- `cli/src/integration/hook-todos.ts` and `sdk/src/agent-session-state.ts`: `remindedFor` holds the step that was named last. `hook-run.ts` passes the tasks to the first, cheap look too; without that a new step could go without its reminder.
- `cli/README.md`, the two hook templates and a changeset.
- `apps/api` is unchanged: its refusal reads the table, so its example changed by itself.

## Which tools can refuse the call

| Tool | Can its hook match the call and refuse it | Installed |
| --- | --- | --- |
| Claude Code | Yes | Yes |
| Codex | Yes, with the answer of Claude Code | Yes |
| agy | Yes, with `{"decision":"deny"}`; most calls arrive as `call_mcp_tool` | Yes |
| Gemini CLI | Yes, with `{"decision":"deny"}` | Yes |
| Cursor | Not confirmed: its page about hooks could not be read | No |
| OpenCode | Has no declared hooks; its plugin forwards events only | No |

The answers for Codex, agy and Gemini CLI follow the pages of their makers, read on 2026-12-31. They were not tried in the tools themselves. A wrong form lets the call through.

## Own decisions

- A heading counts when its line holds only the name, as `##` or `###`, in any case.
- `No Goal:` counts in any case too, at the start of a line.
- An Issue type that the table does not know needs a summary and, when long, a Goal. It needs no headings.
- A session whose list has no open step is treated like one without a list: at most one reminder an hour.
- Sending the same step again does not earn another reminder.

## Checks

| Check | Result |
| --- | --- |
| `sdk`: `work-lints.test.ts` | 77 passed |
| `cli`: `src/integration`, `record-check-hook`, `path-check-hook`, `delegation` | First run: 291 passed, 1 failed on an outdated list of hooks. Corrected, and all passed in the whole suite after that |
| `mcp`: `describe.test.ts`, `sizes.test.ts` | 12 passed, 3 expected failures |
| New and changed tests on the old code | 14 fail in `cli`, 1 in `mcp`, 26 in `sdk` |
| Whole suite of `sdk` | 2,180 passed |
| Whole suite of `mcp` | 1,193 passed, 3 expected failures |
| Whole suite of `cli` | 2,921 passed, 4 failed, 1 skipped. Tests in the same three files fail without this change; see the findings |
| Typecheck of `sdk`, `cli`, `mcp` | Passed |
| Typecheck of `apps/api` | Passed. The first try was stopped for lack of memory while the others ran |
| Time of the check, 20 runs, 25 long Issues in one call | 62 ms median, 53 to 73 ms. `node -e 0` takes 26 ms and `path-check` 532 ms on the same machine |

## After the review

- The check also reads `typeKey`, the earlier name of `type` that the server still takes. `type` comes first.
- An entry of a to-do list that is not an object with a title is skipped. Before, it made the reminder throw, and the notices of finished workers were lost for that call.
- Each has a test that failed before the repair. After it, the 56 tests of the hooks and the 77 of the record rules pass, and so do the typechecks of `sdk`, `cli` and `mcp`. The whole suites above are from before the review.

## Not run

- The checks on GitHub for the last commit run after the push; the pull request shows them. Before the plan branch repaired `ReminderOffset.retryAt`, `verify` stopped at the schema check.
- No check in a real Claude Code, Codex, agy or Gemini CLI session.
- No database tests: the Brief names none.

## Known limitations

- The handbook still says that a long Issue needs a Goal and does not name the `No Goal:` line. Its text is edited in 876 Projects.
- The check reads only what the call sends. It cannot know that an Issue being updated is already a bug.
- Each machine needs `eight76 setup` after the release. Until then the old script stays.
