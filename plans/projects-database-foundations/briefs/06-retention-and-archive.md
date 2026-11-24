# Phase 6: Event tables have retention and the earlier records can be read

## Work
1. For delivery, automation, activity, issue, runtime and notice events: a `created_at` index, a stated retention in the model comment and one bounded cleanup job. Records a person can open in history are kept; raw runtime detail is kept 30 days.
2. The orchestrator takes a `pg_dump` from Neon the day it opens and restores it as `projects_archive` on hostbox, read only.
3. Add an archive reader: an old Issue, Plan, Decision or page key resolves to a read-only record marked Archived. A key that exists in both shows both.
4. Reserve the numbers the archive used before hostbox reaches them (PROJ-134).
5. Report which archived Decisions and pages should be rewritten into live records. Import nothing automatically.

## Verification
An old key cited in a commit opens its original record; a new Issue never reuses an archived key; cleanup deletes only expired rows on a fixture.

## Report
`reports/06-retention-and-archive-report.md`
