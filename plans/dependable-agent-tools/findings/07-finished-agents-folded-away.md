# Findings: finished agents folded away

Line numbers are those of `main` at `5cfd65ee8`. None is about security, money or lost data.

## Queued agents are missing from the plan map

- Where: `src/features/agents/presence/plan-map.tsx:49`
- What is wrong: `shown` joins `live`, `attention` and `done`, and leaves out `queued`. A queued agent, on a step or on none, has no row in the plan map, while the card's header counts it ("1 queued").
- What should happen: queued agents show after the running ones, as in the list of agents and in the run timeline.
- Basis: read. Confidence: high.

## A failed worker with a final report reads "Done"

- Where: `src/features/agents/presence/row-status.ts:330`
- What is wrong: `endedStatus` returns "Done" for any final report before it looks at `outcome === 'failed'`. A worker that failed for a reason outside `ATTENTION_REASONS`, such as `oom` or `max-runtime`, or for no recorded reason, and that had filed a final report, shows a green "Done" and counts as done.
- What should happen: the row says that it stopped and why, and counts as needing attention.
- Basis: read. Confidence: high for the order of the checks, medium for how often it happens.
