# Modern work vocabulary release notes (breaking)

Coordinated breaking update. There are no aliases, compatibility shims,
transitional flags, or hints. Deploy the database migration, Projects API,
shared clients, UI hosts, and MCP together; a mixed deployment serves the
old contract and breaks modern client tracking recovery.

## Canonical vocabulary

Goal, Milestone, Plan, Run, Step, Execution, Brief, Report, Verification.
Planning term is Milestone, not Outcome. Session is the runtime connection
of an agent; it is not a Run and not an Execution. Full definitions live in
the generated `terminology.md` (source: `packages/projects/src/vocabulary.ts`).

## What changed

- New read-only vocabulary measurement report in the reports module:
  `reports.vocabulary-repository.ts` (DB access) and
  `reports.vocabulary-service.ts` (aggregation), exported through the
  reports public index. Aggregates only: Goal creation counts in a
  Unix-seconds window, Issues with/without Milestone, Milestones by Issue
  count (zero/single/multiple), Cycle assignment counts. Agent structure
  correction counts return `unavailable`: Issue/Milestone events carry only
  `actorUserId` with no execution linkage, so no reliable provenance exists.
- New administrative script `apps/projects-api/scripts/vocabulary-metrics.ts`
  with strict args `--tenant-id/--project-id/--since/--until`. Run through
  the reports public module, e.g.:
  `tsx scripts/vocabulary-metrics.ts --tenant-id=<id> --since=<unix> --until=<unix>`.
- New repeatable terminology generator
  `scripts/generate-projects-vocabulary.ts` (stdout) producing the
  checked-in `terminology.md`. Never hand-maintain duplicate term definitions.

## Known state at release time

- Production database migration applied successfully. Pre-migration backup at
  gitignored `.876/pending-tracking/projects-before-vocabulary-20261013.dump`
  (5,413,265 bytes) with a verified restore rehearsal. Backup and secrets are
  never committed.
- Vercel usage is blocked for ~three hours from handoff; do not deploy until
  the quota clears.
- Tracking mismatch observed: Brief key `vocabulary-opencode-measurement`
  has no Brief ID or Live lease yet (pending documented tracking repair).
  No leases invented.
- Real human comprehension review and production rollout are still pending.
  No evaluation numbers are claimed.
