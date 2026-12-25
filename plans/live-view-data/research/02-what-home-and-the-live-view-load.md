# What Home and the live view load

Measured on 2026-12-25 at 11:31 UTC from the development machine against the production API, with `measure-reads.mjs` and an organization credential. Five calls each, one after the other. The round trip to `/health` was 13 to 33 ms.

## Question

Is Projects Home slow because it loads the whole live tree?

## Findings

**No. The live tree is the smaller part.** The Home snapshot alone takes about ten times as long.

| Read | Used by | Time in ms | Characters | Compressed |
| --- | --- | --- | --- | --- |
| `homeDashboard.retrieve` | Home | 4503, 3984, 3708, 4650, 3898 | 18,744 | 4,624 |
| `myWork.retrieve` | Home | 2674, 2257, 3099, 1388, 2320 | not measured | not measured |
| `agentSessions.list`, limit 5 | Home | 782, 377, 327, 1464, 308 | 164,826 | 22,225 |
| `agentSessions.list`, limit 50 | Agents | 308, 333, 317, 289, 305 | 164,826 | 22,225 |
| `delivery.fleet.retrieve` | Agents | 230, 200, 287, 195, 189 | 129,661 | 22,784 |
| `metrics.query`, running and queued | Home | 310, 253, 247, 237, 229 | 711 | 265 |

`myWork.retrieve` answered, but the installed client is older than the server and refused the new shape, so its size is unknown.

The live tree still costs Home more than it should, in three ways:

1. **It waits.** `home-data.tsx` starts the session list after the five other reads have finished, so its 0.3 to 1.5 seconds are added to the 4 seconds.
2. **`limit` counts trees, not sessions.** The answer had 1 orchestrator with 33 agents under it, 26 of them ended. Limits 5 and 50 gave the same 165 KB, for a card that shows one row.
3. **Each poll loads all of Home again.** `home-dashboard.tsx:371` calls `router.refresh()` after every successful poll: at once when the page opens, then every minute, and at each return to the tab. That repeats every read in the table. The slow snapshot is therefore read twice on every visit.

The Agents page reads the 165 KB every 30 seconds.

## What fills the live answer

34 sessions, about 4,850 characters each. The largest fields: `milestones` 23,764, `tasks` 21,337, `runSteps` 15,984, `runtime` 14,848, `runtimeSummary` 8,987, `identity` 8,371, `attempts` 7,333, `changedPaths` 5,844. The installed API still sends `runSteps`; the launches branch removed them from lists.

## The example of the request

6 orchestrators with 35 agents each (20 finished, 10 queued, 5 running) are 216 records. At today's 4,850 characters each, one answer is about 1,050,000 characters. This is a calculation, not a measurement.

## `agent-sessions/live`

Not in the installed build, so not timed. From the code: `live()` (`agent-session.live.ts:101`) calls `list` with every root, builds the full trees, and then drops most fields. The answer is small, but the server does all the work of the long one, plus one read for the owners.

## Uncertain

- Times come from one machine and one moment, with one active orchestrator.
- Which query makes the Home snapshot slow was not traced.
