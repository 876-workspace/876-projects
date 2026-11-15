# L01: scheduled release trains

**Trigger:** a unit uses `releasePolicy: train` and releases more than once a week. Decision D19 (I3), Linear's scheduled
pipelines. Text: `guidance/later.md` § L01. One dependency allowed: `cron-parser` (MIT).

## Do

1. `ReleaseUnit.trainConfig` JSON: `{ cron, minEntries (default 1), freezeHoursBefore (default 0), carryOver (default true) }`.
2. Scheduler: the automation module's scheduled evaluator (`apps/api/src/modules/automation`, and the cron route list in
   `vercel.ts` / `deploy/netlify/api/functions/cron-*.mts`) checks units with a train each hour. At a cut time with at
   least `minEntries` unreleased entries it calls `prepare` (draft) and notifies Project admins. Never publishes or
   deploys.
3. Freeze: from `freezeHoursBefore` before the cut, new change entries for the unit go to the next train (field
   `targetTrainAt` on the entry, derived; no new table).
4. Carry-over: when a train's release is published, open Issues linked to it move to the next draft (Linear's "move open
   issues to the next release").
5. `nextTrainAt` in `release_units_list`, `release_status` and the unit header.

## Tests

Next-cut computation, draft created once per cut, below `minEntries` nothing, freeze window, carry-over.
