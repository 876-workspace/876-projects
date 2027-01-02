# Shared to-do rules and the reader of Claude Code

Issues: PROJ-1805. Brief: `briefs/03a-shared-to-do-rules-and-the-reader-of-claude-code.md`.

## Summary

The rules for a reported to-do list, the interface of a source and the source for Claude Code are written and tested. Nothing calls the source yet, and nothing sends, loops or changes a hook.

## Cause

Not a repair. These are the parts of Phases 2 and 3 that need no server.

## Changes

- `sdk/src/session-states.ts` with `session-states.test.ts`: constants, `ReportedTodo`, `normalizeTodos`, `todosFingerprint` (SHA-256 through `crypto.subtle`).
- `sdk/package.json`: export `./session-states`. `sdk/src/contracts.ts`: re-export.
- `sdk/public-exports.json` (not in the Scope): `./session-states` listed as runtime neutral, which the boundary test asks of each export.
- `cli/src/daemon/mirror/source.ts`: `MirroredSession`, `TodosReading`, `ToolState`, `ToolSource`.
- `cli/src/daemon/mirror/sources/claude.ts`: `createClaudeSource`, with `claude.test.ts` and `__fixtures__/claude/`.

The form of the real task files was read in `/root/.claude-account2/tasks/`: 138 files, each with `id`, `subject`, `description`, `status`, `blocks`, `blockedBy`; `id` is a string. The fixtures hold made-up titles.

## Decisions of my own

- A `TodoWrite` call whose result is an error is not the list. A sub-agent without the tool would otherwise get the source `tool`, and D03 would then drop its list by hand.
- A `TodoWrite` entry has no id, so `key` is its position, from 1. Phase 4 has to use the same rule if a hook sends such a list.
- After an answer, a new prompt or a tool call gives `Thinking` (kind `thinking`), so the card does not say waiting while the agent works. `[Request interrupted` counts as the end of a turn. The waiting text is the one the hooks use, `Waiting for the next prompt`.
- More than 200 task files or `TodoWrite` entries read as unreadable. The server refuses the whole request for such a list (Phase 2), which would also stop the other sessions in it.
- The task files of one read may hold 768 KB together, so that with the tail the read stays within 1 MB. A larger file reads as unreadable.
- A task folder without a task file, with no tasks read before, is also searched for `TodoWrite`, not only a missing folder.
- `folder` and `branch` are filled from `cwd` and `gitBranch` of the transcript.
- `createClaudeSource({ onRead })` reports the size of each read, to measure the limits.

## For Phase 3

- What the source remembers (tasks read before, how far the transcript was searched) hangs on the state object it returned. The loop must pass that object back as `before`, not a copy. A copy costs a new search and turns an emptied list into absent.
- `places()` lists each task file besides the folder, because a file written in place does not change the time of the folder.

## Checks

| Check                                                                                          | Result                                                    |
| ---------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `vitest run` of `session-states.test.ts`, `boundaries.test.ts`, `publication.test.ts` in `sdk` | 17 passed                                                 |
| `vitest run src/daemon/mirror` in `cli`                                                        | 8 passed                                                  |
| `eight76 heavy -- pnpm typecheck` in `sdk`                                                     | Passed                                                    |
| `eight76 heavy -- pnpm typecheck` in `cli`                                                     | Failed: out of memory at the default heap, no type result |
| The same `tsc --noEmit` in `cli` with `--max-old-space-size=4096`                              | Passed                                                    |
| `eslint` and `prettier --check` on the changed files                                           | Passed                                                    |

The code is new, so there is no old code to fail on. Instead the source was broken on purpose, one rule at a time, and the matching test failed each time: pair split, trim after the cut, order of ids, failed call taken, no task budget, no search memory, tasks of the parent read for a sub-agent.

One run by hand read real sessions of `/root/.claude-account2` on hz-main and printed counts only:

| Session                          | Transcript    | First read                  | Next read               |
| -------------------------------- | ------------- | --------------------------- | ----------------------- |
| Five with task files             | 2.1 to 8.1 MB | 6 to 33 ms, about 264 KB    | 3 to 4 ms, about 264 KB |
| Two without tasks or `TodoWrite` | 14 and 27 MB  | 92 to 119 ms, 8 MB          | 4 to 7 ms, 256 KB       |
| Two sub-agents                   | about 1 MB    | 22 to 26 ms, the whole file | 2 to 5 ms, 256 KB       |

## Not run

The full suites of `sdk` and `cli`, the build of `sdk` and `verify-sdk-package`, and anything against a server. The 20 ms for 20 quiet sessions belongs to the loop of Phase 3 and was not measured.

## Known limitations

- When more than about 700 KB were added between two reads of a session that has no task files, the search of the added part takes the read above 1 MB, up to 8 MB. Stopping early could miss a `TodoWrite` and keep an old list.
- A `TodoWrite` more than 8 MB from the end is not found.
- When the last line of a transcript is larger than 256 KB, the read keeps the activity and model from before, and has none right after a start.
- The list of a sub-agent comes from `TodoWrite` only. `TaskCreate` and `TaskUpdate` in its transcript are not replayed. In the one transcript found that called `TaskCreate`, the first call was refused as not available.

## Defects noticed

No security, money or lost-data defect.

1. `cli/src/daemon/taps/claude-transcript.ts:18-26`: `KNOWN_TRANSCRIPT_TYPES` lacks the line types Claude Code 2.1.358 writes (`attachment`, `last-prompt`, `data-flow-records`, `api-request-route`, `session-owner` and others). `taps/runner.ts:36` and `:301-309` send an `observer.warning` `unknown-format` after three such lines in a row. They should be known and skipped. Whoever reads the events of a Claude chat sees a false warning. Read the code; in one real transcript the longest such run was 23 lines. I did not see the warning on a server. High confidence.
2. `cli/src/integration/hook-normalize.ts:393` and `:438`, `:467`: titles are cut with `slice(0, 300)`, which can split a surrogate pair. They should cut as `normalizeTodos` does. Seen as a broken last character. Read. High confidence.
3. `cli/src/integration/hook-normalize.ts:404` (`slice(0, 50)`) and `:450` (`slice(-50)`): a list of more than 50 entries loses entries without a word, while the new shared limit is 200. Read. High that it happens; not confirmed that a limit further on makes it intended.
4. `cli/src/integration/hook-normalize.ts:398`: an unknown to-do status becomes `pending`. It should not be guessed (D01). Read. High confidence.
5. `cli/package.json`, script `typecheck`: `tsc --noEmit` ran out of memory at the default heap on hz-main, while `sdk` sets 4096 MB. Ran once. Not confirmed that it fails without this change too; one run on the base commit would settle it, and this change adds three small files.
