# Batch runs

## Objective

One command runs the same instruction over many inputs with a fixed number of workers, and leaves room for everyone else.

## Scope

- New: `cli/src/daemon/batch/` and `cli/src/batch-command.ts`
- `cli/src/cli.ts`, `cli/src/daemon/server.ts`, `index.ts`, `engine.ts`
- `sdk/src/agent-daemon/`, `apps/api/src/modules/agent-sessions/`, `src/features/agents/presence/`
- The tests beside these files

Read `../plan.md` and `../decisions/D08-shape-of-a-batch.md` first. Phase 6 must be in your branch.

## Requirements

### 1. The commands

```
eight76 batch run --input <folder or file> --prompt <file> --name <text>
  [--workers 3] [--type implementer] [--issue <key>] [--stop-at 70%] [--retries 1]
  [--output <folder>] [launch options: --harness --model --effort --account --cwd]
eight76 batch status [<id>] [--json]
eight76 batch pause|resume|stop <id>
eight76 batch retry <id>
```

- An input folder gives one input per file, in name order. A file gives one input per line, and empty lines are skipped. Refuse an empty input, and one of more than 5,000.
- `{{input}}` in the prompt becomes the text of the line or the path of the file, and `{{output}}` the path where the result belongs. Without `{{input}}` it is added at the end.
- The launch check runs once, before the batch starts. All problems are listed at once.

### 2. How it runs

- The daemon starts a worker only while the number of the batch's queued and running workers is below `--workers`. The next one starts when one ends, not on a timer.
- `--workers` may not exceed the machine's slots minus one, so one slot stays free. Other launches come first: while another orchestrator's launch waits on this machine, the batch starts nothing new.
- At `--stop-at` percent of the account's 5-hour or weekly limit, by a fresh reading, no new worker starts. Running ones finish. The batch then waits, and continues after the reset. Without a usage reading it goes on until the tool reports its limit, and then waits for the reset time in that message, or 30 minutes.
- An input that fails is tried again up to `--retries` times, at the end of the list. A limit reached is not a failed try.
- When the first 5 inputs all fail, or 10 in a row, the batch pauses with the reason.
- The state is written to the daemon folder after each change. After a daemon restart the batch goes on, finds its running workers by their execution id, and starts none twice.
- `stop` ends the running workers and marks the rest as not done. `retry` runs only the failed ones.

### 3. What 876 shows

- The batch is one execution under the calling orchestrator, with the state in its summary: 120 of 190 done, 3 running, 2 failed, waiting until 02:30.
- Progress goes to the API at most every 30 seconds, and at the end. Store the counts and up to 100 failed inputs, and no record per input.
- The live view shows one row for the batch with its progress. Its workers appear when the row is opened. Use the row and disclosure that exist.
- The orchestrator gets one notice when the batch ends, pauses or stops, and none per worker.
- `eight76 batch status` lists the failed inputs with the reason.

## Constraints

- The queue limit of Phase 6 counts the batch as the workers it has queued.
- No input text in the API, in logs or in process arguments. The file name or line number names an input.
- No shell expansion of an input. A path in a file list must stay inside the working folder unless it is absolute and was written by the caller.

## Out of scope

Batches over several machines, and inputs from 876 records.

## Verification

- `vitest run` on every test file you change and the existing tests of every file you change, with fake timers and a fake tool binary.
- Typecheck of `sdk`, `cli`, `apps/api` and the web app if you touch it.
- New tests: 20 inputs with 3 workers never have more than 3 queued or running; another launch goes first; the usage stop and the restart after the reset; a daemon restart in the middle; the pause after 5 failures; an input with quotes, spaces and `$(...)`.

## Deliverables

The code, the tests and `plans/low-friction-agent-launches/reports/10-batch-runs.md`.
