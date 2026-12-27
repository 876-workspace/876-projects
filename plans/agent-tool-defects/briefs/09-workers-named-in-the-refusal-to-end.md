# Workers named in the refusal to end a session

Issue: PROJ-1470. Report: `reports/09-workers-named-in-the-refusal-to-end.md`

## Objective

The refusal to end an orchestrator names each worker, how it ended and the call to send again.

## Scope

- `mcp/src/agent-session-tools.ts`: only the end of a session, near line 1520
- the test file beside each of them

## Current code

- The API refuses with `agent-sessions/unfinished-children` and `details.children`: `{ id, issueId, outcome, report }` for each worker.
- `if (r.error) return toolError(r.error)` shows only "Unfinished child executions require acknowledgement."
- An end accepts `acknowledgements: [{ childId, reason }]`.

## Requirements

1. When the end is refused with this code, answer an error with the same code. Its text has one line for each worker: `<id> <outcome or "still open"> <report title, or "no report">`, at most 20 lines, then "and N more".
2. After the lines: "Send the end again with acknowledgements", and a JSON example that holds every `childId` with the reason "reviewed".
3. Put the same acknowledgements in the structured answer, as `suggestedAcknowledgements`.
4. Read `details` with a type guard or a zod schema. When it has another shape, answer as today.

## Tests to write

- Two workers: both ids are in the text, and the suggestion has both.
- 25 workers: 20 lines and "and 5 more", and the suggestion has all 25.
- Another error is unchanged.

## Verification

`pnpm --filter @876/projects-mcp exec vitest run src/agent-session-tools --maxWorkers=2`. Read `guidance/worker-rules.md` of this plan first.
