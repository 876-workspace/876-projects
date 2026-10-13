# Vocabulary rollout and recovery checklist

## Rollout (in order, coordinated)

- [ ] Vercel quota clear (~three hours from 2026-10-13 handoff). Do not deploy before.
- [x] Confirm pre-migration backup present and restorable:
      `.876/pending-tracking/projects-before-vocabulary-20261013.dump`
      (5,413,265 bytes, restore rehearsal already verified).
- [x] Deploy database migration: applied successfully on 2026-10-13 at
      02:25:31 UTC after a full production-backup restore rehearsal.
      The rehearsal preserved historical text across 36 tables and verified
      1,338 Issues, including 89 Goal Issues.
- [ ] Deploy Projects API, shared clients, UI hosts, and MCP as one release.
      The database is migrated; production application code remains pending
      Vercel quota recovery. Mixed deployment serves the old contract.
- [ ] Run automated gates: `check:vocabulary`, schema contracts, permissions,
      Plan ownership, MCP tool metadata, rendered labels.
- [x] Run the vocabulary metrics report against real data
      (`apps/projects-api/scripts/vocabulary-metrics.ts`) and record results
      in the delivery report. Root owns this step.
- [ ] Human comprehension review and production rollout sign-off (pending).

## Recovery

- [ ] If migration fails: verify transaction rollback and migration status
      before retrying. The vocabulary migration is transactional. Restoring
      the pre-migration backup after a successful migration requires a
      coordinated recovery decision that accounts for subsequent writes;
      do not overwrite the live database automatically. No flag-based rollback
      exists by design.
- [ ] If a mixed deployment is detected (old contract served): complete the
      coordinated deploy; do not add aliases or shims.
- [ ] If tracking/Live gaps persist: follow the mandatory non-blocking
      recovery in `.agents/rules/876-projects-mcp.md`; record facts in
      `.876/pending-tracking/`; never invent leases or Brief IDs.
- [ ] Never commit `.876/`, secrets, transcripts, or the backup dump.
