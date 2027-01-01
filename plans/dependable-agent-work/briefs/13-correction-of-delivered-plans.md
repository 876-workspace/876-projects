# Correction of delivered plans

Issues: PROJ-1618, PROJ-1619. Report: `reports/13-correction-of-delivered-plans.md`.

## Objective

Plans that were delivered before this release get their true state, once, after a person has seen the list. Lists of Decisions tell the truth about how many there are.

Read `../decisions/D06-decisions-of-delivered-phases.md` and `../decisions/D07-issues-drive-the-state-of-a-plan.md` first. Phase 12 must be in your branch.

## Scope

- `apps/api/src/modules/delivery/delivery.plan-reconcile.ts`
- `apps/api/src/modules/delivery/delivery.decision-inbox.ts`, its route, and its callers in `sdk`, `mcp` and `src/app/(app)/projects/[projectId]/decisions`
- `cli/src/plans.ts`, `plans reconcile`

## Faults to repair

| Issue | Fault | Where | What is wrong | Wanted |
| --- | --- | --- | --- | --- |
| PROJ-1618 | Old plans keep a wrong state | `delivery.plan-reconcile.ts`, step 1b | `hasStarted` looks at Briefs, the status of the Run and the main Issue, not at the Issues of phases. Decisions are read only for Runs that are still open. | The same rules as Phase 12, for ended Runs too. |
| PROJ-1619 | List of Decisions ends at 200 | `delivery.decision-inbox.ts:27`, `INBOX_LIMIT` | 200 rows come back without a total. The tool then says `totalCount: 200` and `hasMore: false`. | The true total and a cursor. |

Confirm each one in the code first.

## Target design

### 1. Reconcile

For each Plan of the project that is not superseded, from the state of its phase Issues:

1. A phase with a started or completed Issue becomes active. A phase whose Issues are closed with one done becomes done.
2. The Plan and its open Run start, as in Phase 12.
3. Decisions of delivered phases are accepted with `acceptedVia: delivered`. This holds also for a Plan whose Run is completed. A Run that failed or was canceled proves nothing; only its phases count.
4. A Plan without phases counts as delivered when its Run is completed with the result `completed`.

Use the functions of Phase 12. The reconcile decides what to call and has no second copy of a rule. The dry run makes the same choices without writing.

### 2. Preview

The dry run stays the default. Each line names the record, its title, from, to and the evidence, for example "Phase 3 delivered: CORE-522 done". Decisions that stay proposed are listed with one reason each: open question, no delivered phase, no linked Issue, setting `human`, changed or rejected by a person. The end gives counts for each kind.

`eight76 plans reconcile --project <key> --json` gives the same as data. `--except <Decision or Plan>…` leaves records out, so the owner can strike lines from the list. `--apply` with `--expect <digest>` writes only when the list is still the one that was shown; otherwise it shows the new list and writes nothing.

A project that needs longer than the time limit goes on with a cursor. It never stops halfway and says that it is done.

### 3. Lists of Decisions

`listProjectDecisions` takes `limit` and `cursor`, ordered by a stable key, and gives the total. The tool, the command line and the page use them. The page loads further rows as the other lists do. Search other places for a fixed limit on Decisions and write what you find in `findings/`.

## Tests to write

| Case | Expected |
| --- | --- |
| A draft Plan with a proposed Run and 3 of 5 phases done | Plan active, Run implementing, 3 phases done, only their Decisions accepted |
| A completed Run with proposed Decisions | Accepted as delivered |
| A failed Run without a delivered phase | Nothing |
| An open question in a delivered phase | Listed, unchanged |
| `--apply` twice | The second writes nothing |
| `--apply --expect` after an Issue changed | Nothing written, the new list |
| `--except` for one Decision | That one stays |
| A project of more than 200 Decisions | The true total, and every one exactly once over the pages |

## Constraints

- No migration changes states. Only the reconcile does, so that a person sees the list first.
- Never run it against a live database. The orchestrator does.

## Acceptance criteria

- [ ] On a filled test database the preview and the result of `--apply` are the same list.
- [ ] No rule of Phase 12 exists twice.
- [ ] Every Decision that stays proposed has a reason in the list.

## Verification

`pnpm test:api:delivery-db` with PostgreSQL, the changed test files, and the typecheck of `apps/api`, `sdk`, `mcp`, `cli` and the web app.
