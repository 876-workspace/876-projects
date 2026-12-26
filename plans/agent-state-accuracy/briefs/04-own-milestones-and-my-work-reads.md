# Own milestones and shorter My Work reads

Issues: PROJ-1441, PROJ-1443. Report: `reports/04-own-milestones-and-my-work-reads.md`

## Objective

A worker shows its own milestones, and My Work answers in 0.5 seconds or less. Follow D01 and `guidance/01-worker-rules.md`.

## Scope

- `apps/api/src/modules/agent-sessions/agent-session.service.ts`
- `apps/api/src/modules/delivery/delivery.milestone-service.ts`
- `apps/api/src/modules/delivery/delivery.milestone-repository.ts`
- `apps/api/src/modules/calendar`

## Today

- `agent-session.service.ts` line 860 gives every session `milestones.get(session.runId)`. `deriveRunMilestones` keeps the first entry of each kind for the whole Run, so a second worker lists the launch and report of the first.
- My Work takes 0.86 seconds. Its database statement takes 40 ms. The rest is calls to the Work service in `calendar.service.ts`: `listEvents` asks for the events of each project, then `serializeProjectWorkEvent` asks for the repeat rule of each event with one more call. `listScheduledReminders` does the same for reminders.

## Requirements

1. The root session of a Run keeps the milestones of the Run. Any other session gets those whose source is its own execution, its own reports, or a pull request or deploy linked to its execution. "First of each kind" is applied after that choice.
2. No new read for each session. Use the evidence already loaded.
3. The number of Work calls for My Work does not grow with the number of events or reminders. First read what the vendored Work client offers: a list that carries the repeat rule, a list for several records, or a filter by date. If it offers one, use it.
4. If it offers none, do not change the Work service. Ask for a repeat rule only where the resource says it repeats, and only for what My Work shows after its limits and dates are applied. Start the reads that do not depend on each other together. Write in the report what the Work service would need.
5. My Work reads only the days it shows. Other callers of `listEvents` keep their answer.
6. A failed or slow Work service leaves the other sections readable, with the same section states as today.
7. The answer has the same content and order as before.

## Cases to test

| Case | Result |
| --- | --- |
| Orchestrator and two workers in one Run | Run's milestones on the root, own ones on each worker |
| Twenty events, three repeating, five shown | Number of Work calls does not depend on the twenty |
| Work service fails | Calendar sections unavailable, others unchanged |

## Verification

The changed tests and the typecheck of `apps/api`. Count the Work calls before and after with a fake client, and put both numbers in the report. The orchestrator measures the time on live data after the release.
