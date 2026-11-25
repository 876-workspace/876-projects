# Fix the database phase 1 and daemon review

Rules, allowed paths and checks of references/launch/fix-db1-workers-sonnet.md bind (ignore its Work and resume note). Phases 4 and 5 files are still off limits. Also allowed: `apps/api/src/providers/storage` in full, `apps/api/src/scripts/seed-local-admin.ts`, and `apps/api/src/platform/ids.ts` (prefix entries only).
Read reports/review-db1-report.md in full. Fix B1 to B4, S1 to S7 and N1 to N3, each with a test that fails without the fix; confirm each in code first and say if one is wrong. Keep the plan's intent: a launch waiting for a worker never starts early; every real worker counts once; a root session and its in-process sub-agents never count.
- B1: stored hyphenated file IDs must stay readable and deletable. Check every other consumer of an ID shape you changed, across `apps`, `sdk`, `mcp`, `cli` and `src`, including regexes, length checks and Zod prefixes.
- B4: a dependency that is ended, lost, exited, cancelled or failed to start releases the launch; one that cannot be read keeps holding, says why, and after a stated limit fails the launch with a clear reason. A nonexistent ID fails at once.
- S5: use the registered prefix for a record that already has one.
- S3: if a proper SQL tokenizer is simpler than more regexes, write a small one; add no dependency. Run the checker on the real migrations and explain every baseline change.
Run every test file in the touched folders, not only the changed ones, one at a time. Append "Second round" to reports/fix-db1-workers-report.md and correct its wrong claims. Do not start a real daemon or systemd scope, in tests either.
