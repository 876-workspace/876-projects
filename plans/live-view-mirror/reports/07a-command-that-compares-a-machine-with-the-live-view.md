# Report: Command that compares a machine with the live view

Issues: PROJ-1830. Brief: `briefs/07a-command-that-compares-a-machine-with-the-live-view.md`.

## Read first

1. **The regular run only writes to the log.** No API lets a machine write an inbox entry, and Phase 6 would close one that a machine wrote (see "To join").
2. **Two things the Brief names are not compared.** The live record holds no folder and no to-do key of the tool.
3. **One run against live found a real difference.** An entry in progress in the tool showed as pending in 876. The live API keeps only one entry in progress (`agent-session.service.ts` at `acd513d99`). Phase 2 in this branch keeps each status as sent, so the first release should end it.

No security fault, wrong money or lost data found.

## Summary

`eight76 check live-view [--json] [--session <id>]` reads each running session from the tool's record and from the live record, and prints one line for each difference. It ends with 0, 1 or 2. The agent service makes the same comparison every ten minutes with one request, and reports a difference that stands in two runs, once.

## Cause

As the Brief says: nothing compared the two sides, so the owner found the difference.

## Changes

- New: `cli/src/check-live-view.ts`, `cli/src/check-live-view.test.ts`, `cli/src/daemon/mirror/live-view-run.ts`.
- `cli/src/cli.ts` and `help.ts`: `check live-view` and the usage of `check`.
- `mirror/sessions.ts`: `listWithoutSource`, the running sessions of tools without a `ToolSource`.
- `mirror/subagent-end.ts` and `mirror.ts`: the rule "an answer whose file rested 5 s" moved to `answeredAndRested`, used by both.
- `mirror/sources/claude.ts`: `keepMemory: false`, so the check writes nothing.

Outside the Scope: `cli/src/daemon/index.ts` (starts and stops the regular run) and `.changeset/check-live-view.md`.

## Decisions of my own

- To-dos are compared by count, title, status and order. Titles go through `normalizeTodos`, the secret removal and the cut at 300.
- A finished list that the tool cleared counts as equal, as the server keeps it.
- Activity is compared by age, not by text: the tool's line is younger than 3 minutes and 876 has none that is. The text travels with the heartbeat and can be a minute behind.
- A model differs only without its date suffix and context size.
- A sub-agent that 876 does not show running is listed as `sub-agents`. One that is quiet for 3 minutes and has no end in the parent's transcript is not judged missing.
- The one request of the regular run is the live list of the machine with its lists expanded. It holds 10 cards, 10 agents of each and 10 to-dos of each. Beyond the tenth entry it compares the total, the done count and the current entry. With more than 10 cards, later runs take the next page. A session that an answer left out is not judged.
- What stands is kept in `~/.876/mirror/live-view-check.json`, so a restart of the service does not report it again.

## To join

1. **One API call.** A route for the machine (machine credential) that writes a notice of kind `agent.out-of-date` for the person of the session, with the line as its text. Then add it to `DaemonApi` and pass it as `notify` to `createLiveViewRun` in `cli/src/daemon/index.ts`. A failed call is tried again at the next run.
2. **Its key.** `sweepOutOfDateNotifications` of Phase 6 marks done every open `agent.out-of-date` entry whose key does not start with one of its own prefixes. The entries of the check need a key start of their own, such as `check:<session>:`, that the sweep leaves alone.

## Acceptance criteria

- [x] With a list changed by hand in a copy of a task folder, the command prints that difference and ends with 1 (test server below).
- [x] The regular run reports a difference only when it stands in two runs, and once (test server below and four tests).

## Checks

| Check | Result |
| --- | --- |
| `vitest run` in `cli`, whole suite | 3,101 passed, 1 skipped, 1 failed: `launch-recipe-builder.test.ts`, agy recipe (defect 1, not from this change) |
| `tsc --noEmit` in `cli` | Passed, with `NODE_OPTIONS=--max-old-space-size=4096` |
| ESLint on the changed files | 3 errors and 1 warning in `daemon/index.ts`, all on lines this phase did not change |
| New tests on the old code | Not meaningful: the module did not exist |

## Run on a test server

The real API on this machine, a database `live_view_7a_test` made for it on powerhouse (removed afterwards), the real mirror to fill it, and the command as a separate process with a home folder of its own. The task folder is a copy of a real one with 26 entries.

```text
stored: 26 tasks of the orchestrator
$ eight76 check live-view 
No differences, 2 sessions compared.
exit 0  (3 s)
requests: GET live/orchestrators/agex_root, GET live/agents/agex_root/todos, GET live/orchestrators/agex_sub, GET live/agents/agex_sub
$ eight76 check live-view 
agex_root  Claude Code  to-dos    tool 27 (1 in progress)  876 26  since 21:09
1 difference, 2 sessions compared.
exit 1  (17 s)
$ eight76 check live-view --session agex_sub
No differences, 1 session compared.
exit 0  (2 s)
$ eight76 check live-view --json --session agex_root
{
  "compared": 1,
  "differences": [
    {
      "session": "agex_root",
      "harness": "claude-code",
      "field": "to-dos",
      "tool": "27 (1 in progress)",
      "live": "26",
      "since": 1798924175
    }
  ],
  "notCompared": [],
  "failed": []
}
exit 1  (17 s)
--- regular run
pass 1: requests [GET live/orchestrators], entries so far 0
pass 2: requests [GET live/orchestrators], entries so far 1
live view differs: agex_root  Claude Code  to-dos    tool 27 (1 in progress)  876 26  since 21:09
pass 3: requests [GET live/orchestrators], entries so far 1
--- after the mirror ran again
$ eight76 check live-view 
No differences, 2 sessions compared.
exit 0  (2 s)
--- the sub-agent ended in 876 only
$ eight76 check live-view 
agex_sub  Claude Code  sub-agents  tool running  876 finished
1 difference, 2 sessions compared.
exit 1  (17 s)
--- the sub-agent ended in the tool only
$ eight76 check live-view 
agex_sub  Claude Code  sub-agents  tool ended  876 running
1 difference, 2 sessions compared.
exit 1  (17 s)
```

The scratch files of this run are removed.

## Run against live

One run of the command from this branch on hz-main, which only reads:

```text
agex_01a2d7133cf076a290c43e11fe891a1d  Claude Code  to-dos    tool 19 (2 in progress)  876 19 (1 in progress), differs at entry 15  since 20:42
1 difference, 3 sessions compared.
```

## Not run

- The agent service with the regular run in it. Its parts ran on the test server, but the ten-minute timer in `index.ts` did not.
- A run on powerhouse.
- The measure of requests and processor time (point 3 of the design), which is the lead's.

## Known limitations

- The folder is not compared: the live record has none, and the mirror does not send the one it reads.
- The to-do key is not compared: the live record has the ids of 876.
- In the first minute after a session starts again from a pause of 3 minutes or more, the command can report `activity`.
- A card that 876 shows as running for a process the machine no longer has is not found: only sessions of the tool are read.
- A closed Issue means the status `done` or `canceled`. A workflow state of another name is not found.
- A managed worker whose launcher recorded a model name that the transcript writes differently would show as `model`.

## Defects noticed

1. `cli/src/daemon/launch-recipe-builder.test.ts:230` expects the agy prompt file to hold plain text. `e3c9745de` changed `cli/src/harnesses/worker-prompt-input.ts:49` to write a JSON message and did not change this test, so the suite of `cli` fails. Ran. Sure.
2. `pnpm typecheck` in `cli` runs out of memory with the default heap of Node on hz-main (`cli/package.json`, script `typecheck`). It passes with 4 GB. Ran. Sure.
3. `cli/src/daemon/mirror/mirror.ts` ends a sub-agent and does not remove it from `children` in the session state. After a restart of the service, `scanForEnds` with no offset reads only the last 256 KB (`subagent-end.ts`), so an older end is missed and the sub-agent is reported as running until the server refuses it, again every 10 minutes. Read only. Fairly sure; a run with a restart after a long transcript would settle it.
