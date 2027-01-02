# Shared to-do rules and the reader of Claude Code

Issues: PROJ-1805. Parent: briefs/03-mirror-of-claude-code-in-the-agent-service.md. Report: `reports/03a-shared-to-do-rules-and-the-reader-of-claude-code.md`. Follow D01.

## Objective

The parts of Phases 2 and 3 that need no server and no loop: the rules both sides share, the interface of a source, and the source for Claude Code.

## Scope

- new: `sdk/src/session-states.ts` with its test, its export in `sdk/package.json` and `contracts`
- new: `cli/src/daemon/mirror/source.ts`, `cli/src/daemon/mirror/sources/claude.ts`, and tests with fixtures beside them

## Requirements

1. `sdk/src/session-states.ts` is step 1 of the target design in `briefs/02-state-reported-and-confirmed-by-the-machine.md`: constants, `ReportedTodo`, `normalizeTodos`, `todosFingerprint`. It runs in Node and in a Cloudflare Worker, so the hash uses `crypto.subtle`.
2. `mirror/source.ts` is step 1 of the target design in `briefs/03-mirror-of-claude-code-in-the-agent-service.md`. `MirroredSession` holds `executionId`, `nativeSessionId`, `harness`, `configDir`, `cwd`, `transcriptFile` and, for a sub-agent, `agentId`.
3. `sources/claude.ts` is step 4 there, with the facts under "What Claude Code writes". Reuse `deriveToolActivity` and `mapNativeTodos`. Nothing calls the source yet.
4. Real lists are in `/root/.claude-account2/tasks/*/`. Read them to confirm the form. Fixtures hold made-up titles only.
5. Leave out everything that sends, loops, or changes hooks.

## Tests to write

| Case | Expected |
| --- | --- |
| Double spaces, an emoji at character 300, an empty title | Normalized, the pair not split, the empty one dropped |
| Same list twice, one status changed | Same fingerprint, another one |
| Tasks 1, 2 and 10 | In this order, `key` is the id |
| `.lock`, `.highwatermark`, a half-written file, an unknown status | Ignored, ignored, unreadable, unreadable with the status |
| No folder; folder emptied after tasks were read | Absent; empty list |
| Only `TodoWrite` in a transcript of more than one block | The last list |
| Transcript that ends in a tool call, and in an answer | Its activity; waiting |
| A file that is larger than the limits | Never more bytes read than the Brief allows |

## Setup of this run

- Work in `/root/wt/PROJ-1805-claude-reader` on hz-main. Memory is small: one test file or one typecheck at a time, the typecheck through `eight76 heavy`.
- Read `plans/live-view-mirror/guidance/01-worker-rules.md` first. Do not commit, push, or start another agent.

## Verification

The new test files, and the typecheck of `sdk` and `cli`.
