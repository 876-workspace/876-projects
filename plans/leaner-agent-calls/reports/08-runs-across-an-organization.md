# Runs across an organization

Implemented, not committed. An earlier attempt wrote most of the code and ended
without a report. This attempt checked it against the Brief, fixed one defect and
ran the checks.

## Changes

- `GET /delivery/runs` lists the Runs of every readable project
  (`delivery.run-list.ts`), with the Brief's filters, order and cursor. A
  delegated orchestrator sees only the Runs of its project.
- New index on Run tenant, status and `updatedAt`
  (migration `20261225010000_run_status_updated_index`).
- SDK: `delivery.runs.listAll`.
- MCP: `run.list` takes the same filters, `ref` is now `issue` and is optional,
  and each Run is one line of text.
- `run.complete` with `completed` accepts a `ready` or `implementing` Run. The
  steps to `verifying` and their events are written in the completion
  transaction, only after all checks pass. A `blocked` Run is refused with the
  reason.
- Fixed in this attempt: the list queried the Plans table from the delivery
  module, which failed the module boundary test. The query is now
  `listPlanIdsByRef` in the plans module.

## For the reviewer

- Finalize takes each step with `updateRun`, which cannot join the completion
  transaction. Completion uses the same table, `TRANSITIONS_TO_VERIFYING`, and
  writes the events itself.
- So a `ready` Run that is completed does not first move its Issue to started.
  Completion moves the Issue as before.
- Read the access filtering in `delivery.run-list.ts` line by line, as the Brief
  asks.

## Checks

| Check | Result |
| --- | --- |
| Typecheck of `apps/api`, `sdk`, `mcp` | Pass. `apps/api` needs `--max-old-space-size=8192` |
| Delivery database tests: run list, finalization, auto-close | 57 of 57 pass, with `--testTimeout=60000` |
| API tests: `src/modules/delivery`, module boundaries, two customers files | 1654 pass, 195 skipped, after the fix |
| API full unit run, before the fix | 6944 pass, 3 fail: the module boundary (fixed) and two customers tests that pass when run again |
| `mcp` tests | 1136 pass, 2 timed out in `agent-session-tools.test.ts`; that file then passed, 37 of 37 |
| `sdk` tests | 2080 of 2080 pass |
| `check:database` | Pass |
| `delivery.worker-auth` database tests | 4 fail, the same 4 as on unmodified HEAD |
| Project access matrix | 2 of 5 fail, on the same assertions as on unmodified HEAD. `/delivery/runs` is not among the uncovered routes |
| ESLint on changed areas | One error in `delivery.run-finalize.ts:146`, a file this work does not change |
| All migrations on a new, empty database (dropped afterwards) | Pass, the index exists |

## Left

- Documentation is not published. `docs.check` was refused: "project is outside
  the authorized scope". Pages are needed for the new route, `runs.listAll` and
  the `run.list` tool.
- The four `worker-auth` and two access matrix failures that HEAD already has.
