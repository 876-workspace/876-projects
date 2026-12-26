# Projects reminders on the new Work contract

Brief 08 (`impbrf_01a2b41c96f371d9afca610c37ac2228`), which finishes Phase 7. Issue: PROJ-1446.

## Summary

Projects keeps the offset, sends Work an exact time and names the person or record on every reminder call. The 876 provider now sends those callers. Reminder, event and attendee calls ran through that provider against the real Work service.

**Not ready to release as it stands.** Repeating reminders and the organization-wide due list are refused by Work, and Console still pins the old SDK archive.

## Open before the releases

1. **Repeating reminders are refused.** `setReminderRecurrence` (`apps/work-api/src/modules/reminders/reminders.controller.ts`) accepts only a signed-in session. Projects gets `403 work/session-forbidden`. Creating a repeating reminder fails and leaves nothing behind. Adding a repeat to an existing one fails. Reading and clearing a repeat work.
2. **No list of all of an app's reminders.** `listReminders` calls `itemCaller` only; the task list also calls `recordsCaller`. `GET /reminders/due` without `createdBy` answers `projects/forbidden`. `reminder-access.ts` would need to read for such a caller too.
3. **Console's SDK pin.** `apps/console/package.json` still names `projects-sdk-fc299c8e92e10d7d.tgz`, so both archives are in `vendor/projects-sdk` and one `projects-hosted` test fails (`boundaries.test.ts`, "pins the consumed SDK artifact"). To finish: point Console at `projects-sdk-6d3cb19b386d6ee9.tgz`, delete the old archive, run `pnpm install --no-frozen-lockfile`, and fix `apps/console/src/app/(app)/apps/[slug]/ai-accounts/_lib/ai-accounts-data.ts:129`. With the new SDK the three token counts there can be `null`, and Console does not typecheck. Whether unknown counts as zero is a product choice. Both edits are outside the folders I was given.
4. **Provenance.** The archive was packed from uncommitted Projects work. After the Projects commit, run `node scripts/import-projects-sdk.mjs --source=<projects checkout> --existing` in 876.

Items 1 and 2 are in `apps/work-api`, which I was not to change.

## Cause

Work dropped `offsetMinutesBeforeDue`, requires `remindAt` and requires a named caller. The unfinished commit `479ae16c2` still had these faults:

- `sdk/src/host-contracts/work.ts`: `remindersCreateArgsSchema` had lost the input.
- The 876 provider's `resources/reminders.ts` sent no caller.
- `calendar.service.ts` `createReminder` named no record, which Work refuses.
- `updateReminder` and `removeReminder` deleted the offset row on any "not found". Work answers that for another person's reminder, so one person could erase another's offset.
- A move to another record was sent to Work, which cannot accept it.
- Changed dates reached Work only with the daily drain.

## Changes

Projects (`/root/wt/ial-02`): caller contracts, `calendar.service.ts`, the offset repository, the one-minute drain, the migration and tests.

876 (`/root/wt/cal-14`): reminder resource and caller in `projects-provider-876` and `projects-hosted`; a provider test that each reminder call names its person or record; the reminder note limit in one `projects-hosted` test (4,000, as Work); the new SDK archive.

## Decisions made here

- **Retry:** database triggers mark the offset row in the same transaction as the change. `drainReminderOffsets` runs with `/internal/automation/drain` and, on Cloudflare, with the one-minute cron. A failed call is tried again after a minute or at the next run.
- **Move:** refused with "A reminder cannot be moved to another record. Delete it and add a new one." The record it is already on is accepted.
- **Another person's reminder:** now "not found" (404), not "forbidden" (403), because Work hides it.
- **Past time:** a relative time in the past is refused. A moved date that puts it in the past cancels the reminder until the date changes again.

## Changes outside the given folders

- Projects: `apps/api/src/worker.ts` and its test, and `apps/api/src/providers/provider-ids.test.ts`.
- 876: `pnpm-lock.yaml`, which the new archive needs to install.
- The unreleased migration gained `ON UPDATE CASCADE` to match the Prisma schema.

## Checks

| Command | Result |
| --- | --- |
| Projects `vitest run` on calendar, local work provider, provider ids, worker, automation routes and workers tests | 238 passed, 1 skipped (the database test, run separately) |
| `reminder-offset.database.test.ts` on a scratch database after `prisma migrate deploy` | passed |
| `tsc --noEmit` in `apps/api`; `pnpm typecheck` in `sdk` | passed |
| `eslint` on changed API files | 0 errors, 2 unused-name warnings |
| `projects-provider-876`: `pnpm typecheck`, `pnpm test`, `pnpm lint` | passed; 121 tests |
| `projects-hosted`: `pnpm typecheck`, `pnpm test` | typecheck passed; 767 passed, 1 failed (item 3) |
| `apps/console`: `pnpm typecheck` with its old pin | passed |
| Run through the provider against Work | 17 of 17 checks passed; output below |

Not run: `eight76 check --changed`, the full suite and builds of the apps, as the Brief and worker rules say. Packing the SDK builds `sdk`.

## Compared with Work

Calendar, event, participant, recurrence and reminder answers. No Projects schema is strict, so a new field does not fail a read. Where they differ, Projects is looser (optional fields, any colour string).

## Known limitations

- The Vercel cron for the drain is daily (`vercel.ts`, 06:00 UTC). If Vercel serves the API, a moved date can reach Work up to a day late. Which deployment serves production was not checked.
- A date changed while a reminder is being created, before its row is saved, is not picked up.
- The automation case was tested as a create by an automation actor, not through the automation worker.
- No screen was changed or opened in a browser.

## The run against Work

Work from `/root/wt/cal-14` with its test authenticator, scratch databases on 127.0.0.1:55439 and a made-up Core for the service token and the member check. Projects loaded `projects-provider-876` through `initializeProviders`, from source rather than the built package. The repeat that was read and cleared was inserted by SQL, since Work refuses to create it. Scripts are in `/tmp/ial02-real`. Both databases were dropped and both processes stopped.

```text
create 2 days before due
    POST /reminders 201
  PASS Work has the exact time, answer has the offset
list
    GET /reminders 200 ; GET /reminders/reminder_ID/recurrence 200
issue moved three days, drain
    GET /reminders/reminder_ID 200 ; PATCH /reminders/reminder_ID 200
  PASS Work time three days later
due date removed, drain
    GET /reminders/reminder_ID 200 ; PATCH /reminders/reminder_ID 200
  PASS canceled, row kept
due date set again, drain
    GET /reminders/reminder_ID 200 ; PATCH /reminders/reminder_ID 200
  PASS scheduled again
goal without a date
  ERROR projects/invalid-request: Set a due date before adding a relative reminder.
Work unreachable while the issue moved
  PASS issue saved, row still pending
Work back, drain
    GET /reminders/reminder_ID 200 ; PATCH /reminders/reminder_ID 200
  PASS corrected
automation actor, relative
    POST /reminders 201
  PASS automation reminder stored
another person's update
  ERROR projects/reminder-not-found: The reminder could not be found.
    GET /reminders/reminder_ID 404 work/reminder-not-found
another person's delete
  ERROR projects/reminder-not-found: The reminder could not be found.
    GET /reminders/reminder_ID 404 work/reminder-not-found
  PASS row and reminder survive
turn off
    GET /reminders/reminder_ID 200 ; PATCH /reminders/reminder_ID 200 ; GET /reminders/reminder_ID/recurrence 200
turn on
    GET /reminders/reminder_ID 200 ; PATCH /reminders/reminder_ID 200 ; GET /reminders/reminder_ID/recurrence 200
change offset to one day
    GET /reminders/reminder_ID 200 ; PATCH /reminders/reminder_ID 200 ; GET /reminders/reminder_ID/recurrence 200
  PASS new offset in Work
move to a goal
  ERROR projects/invalid-request: A reminder cannot be moved to another record. Delete it and add a new one.
    GET /reminders/reminder_ID 200
change to an absolute time
    GET /reminders/reminder_ID 200 ; PATCH /reminders/reminder_ID 200 ; GET /reminders/reminder_ID/recurrence 200
  PASS offset row dropped
repeat on an existing reminder
  ERROR projects/internal-error: Something went wrong. Please try again.
    GET /reminders/reminder_ID 200 ; GET /reminders/reminder_ID/recurrence 200 ; PATCH /reminders/reminder_ID/recurrence 403 work/session-forbidden
clear repeat
    GET /reminders/reminder_ID 200 ; DELETE /reminders/reminder_ID/recurrence 200
create repeating
  ERROR projects/internal-error: Something went wrong. Please try again.
    POST /reminders 201 ; PATCH /reminders/reminder_ID/recurrence 403 work/session-forbidden ; DELETE /reminders/reminder_ID 200
  PASS no one-time reminder left behind
due, one person
    GET /reminders 200
due, whole organization
  ERROR projects/forbidden: This credential does not have permission for that operation.
    GET /reminders 400 work/caller-required
delete
    GET /reminders/reminder_ID 200 ; DELETE /reminders/reminder_ID 200
create event
    POST /calendars/primary 200 ; POST /events 201
retrieve event
    GET /events/event_ID 200
list events
    GET /events 200
reminder on the event
    GET /events/event_ID 200 ; POST /reminders 201
move the event
    GET /events/event_ID 200 ; PATCH /events/event_ID 200 ; GET /events/event_ID/recurrence 200
drain
    GET /reminders/reminder_ID 200 ; GET /events/event_ID 200 ; PATCH /reminders/reminder_ID 200
  PASS event reminder moved
repeat the event weekly
    GET /events/event_ID 200 ; GET /events/event_ID/recurrence 200 ; PATCH /events/event_ID/recurrence 200
stop repeating
    GET /events/event_ID 200 ; DELETE /events/event_ID/recurrence 200
add attendee
    GET /events/event_ID 200 ; POST /events/event_ID/participants 201
respond
    GET /events/event_ID 200 ; PATCH /events/event_ID/participants/participant_ID 200
remove attendee
    GET /events/event_ID 200 ; DELETE /events/event_ID/participants/participant_ID 200
remove event
    GET /events/event_ID 200 ; DELETE /events/event_ID 200
drain
    GET /reminders/reminder_ID 200 ; PATCH /reminders/reminder_ID 200
  PASS event reminder canceled and row gone
goal reminder
    POST /reminders 201
goal moved, drain
    GET /reminders/reminder_ID 200 ; PATCH /reminders/reminder_ID 200
  PASS goal reminder moved
goal deleted, drain
    GET /reminders/reminder_ID 200 ; PATCH /reminders/reminder_ID 200
  PASS deleted target loses its row
reminder to repeat
    POST /reminders 201
list with a repeating reminder
    GET /reminders 200 ; GET /reminders/reminder_ID/recurrence 200 ; GET /reminders/reminder_ID/recurrence 200 ; GET /reminders/reminder_ID/recurrence 200
  PASS list shows the repeat
turn a repeating one off
    GET /reminders/reminder_ID 200 ; PATCH /reminders/reminder_ID 200 ; GET /reminders/reminder_ID/recurrence 200
clear the repeat
    GET /reminders/reminder_ID 200 ; DELETE /reminders/reminder_ID/recurrence 200
  PASS repeat cleared in Work
provider retrieve by person
    GET /reminders/reminder_ID 200
provider retrieve by record
    GET /reminders/reminder_ID 200
provider list, user_id without acting_user_id
  ERROR work/caller-required: This request must name the person or record it is for.
    GET /reminders 400 work/caller-required
```
