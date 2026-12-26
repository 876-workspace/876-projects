# Projects reminders on the new Work contract

Issue: PROJ-1446. Report: `reports/07-projects-reminders-on-the-new-work-contract.md`

## Objective

Projects works with the Work service that is on `main` of 876, and "2 days before due" still follows the due date. Follow `guidance/01-worker-rules.md`.

## Scope

- `apps/api/prisma`
- `apps/api/src/modules/calendar`
- `apps/api/src/modules/automation`
- `apps/api/src/modules/issues/issues.service.ts`
- `apps/api/src/providers/work`
- `apps/api/src/workers/automation.ts`
- `sdk/src/host-contracts/work.ts`
- `sdk/src/shared/work/types.ts`

The 876 repository is at `/root/rel-876-1226` on this machine, at the commit to be released. Read it. Change nothing in it.

## Today

Work changed in 876 (WORK-35, WORK-36). Read `apps/work-api/src/http/caller.ts`, `packages/work/src/types.ts` and `packages/projects-provider-876/src/providers/work` there.

- `offsetMinutesBeforeDue` is gone. `remindAt` is required on create and cannot be cleared.
- A service call for one reminder must name the record (`caller_context` with service `projects`) or a person (`acting_user_id`). Otherwise Work answers `work/caller-required`. A list with `user_id` passes.
- `calendar.service.ts` here sends the offset on create and update, and names nobody on `retrieve`, `update`, `delete` and the three `recurrence` calls. `sdk/src/shared/work/types.ts` and `sdk/src/host-contracts/work.ts` require the offset in answers.
- The offset comes from people (`src/features/projects/components/reminders-panel.tsx`) and from automations (`src/lib/automation-mappers/index.ts`).
- The live Work database has no reminder, so nothing is moved.

## Requirements

1. The Work contracts in `sdk` match the new Work, with the caller types that events already use (`WorkRecordCaller`, `WorkActingCaller`). The Projects contracts that people and automations use keep `offsetMinutesBeforeDue`.
2. Projects keeps the offset. A new table holds, for each Work reminder id: tenant, target kind and id, the person, the offset. The migration only adds.
3. Create and update work out `remindAt` from the target and the offset. When the target has no due date, refuse with a clear message that asks for a due date. Never send a time in the past as if it were due: follow what the panel does today for a past time.
4. When the due date of an Issue, the target date of a Goal or the start of an event changes, the open reminders with an offset get their new time in Work. When the date is removed, the reminder is canceled in Work and its row stays, so that a new date schedules it again. A deleted reminder or target loses its row.
5. A failed Work call never undoes or blocks the change of the Issue, Goal or event. It is tried again: use the way this module already repeats work, and say which.
6. Every reminder call names the person it is for, or the record.
7. Reads answer the same fields as today, the offset among them, filled from the table with one read for a list.
8. Compare every other Work answer the provider reads with the new Work: events, calendars and participants. A new field in an answer must not make a read fail. Say in the report what you compared and what you changed.
9. No change to how a screen looks.

## Cases to test

| Case | Result |
| --- | --- |
| Create "2 days before due" | Work gets the exact time, the answer has the offset |
| Issue moved by three days | One update in Work, three days later |
| Due date removed, then set again | Canceled, then scheduled |
| No due date | Refused with the message |
| Work fails while the Issue is moved | Issue saved, reminder corrected later |
| Automation creates a relative reminder | Works |
| Someone else's reminder | Refused as today |
| List of twenty reminders with offsets | One extra read |

## Verification

The changed tests, a database test on a scratch database, the typechecks of `sdk` and `apps/api`, and one run of the reminder and event calls against the real Work service of `/root/rel-876-1226` on a scratch database. If that service cannot be started with made-up settings, say so and describe how far you got. Never use the files in `/root/rel-876-1226/.secrets`.
