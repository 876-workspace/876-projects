# Fix the second Phase 3 review

Read `plans/software-understanding/reports/review-phase3-fixes.md` in full. In /root/projects/876-projects (branch feature/software-understanding) fix: Blockers 1, 2, 3; Should fix 1, 2, 3, 4, 5, 6, 7, 8; and the nits "no-op PATCH on glossary term" and "upsertSetting expectedRevision on create". Edit only what each finding names. No compatibility shims, no version fields, never delete, skip or loosen a test. Add a test per fix.

Specifics:
- Blocker 1: service keys without an actor and delegated workers (pjdt_) must pass the Team authorization middlewares when no person identity exists (they are authorized by their key or grant, enforced elsewhere); persons still get Team checks. Write the test with `resolveTeamFlags` returning the enforcement flag ON, covering service key, worker, person without team access, person with.
- Blocker 2: partition the migration cleanup by run_id as well; make the unique index per (run_id, phase_id) root; keep it consistent with `plans.prisma`, `delivery.phase-service.ts` and its test. Update the Prisma schema to match.
- Blocker 3: make `projects.service.retrieve` (or the two callers) resolve by id OR key like `resolveProject`; add a test through the real service, not a mock that accepts 'PROJ'.
- Should fix 5: fix `sdk/src/resources/knowledge.ts` generics so `pnpm --filter @876/projects-mcp typecheck` has zero new errors, and fix the three test fixtures and the SDK test fixture. Judge by exit code and error count; use `NODE_OPTIONS=--max-old-space-size=4096`.
- Should fix 7: replace CASCADE on glossary terms with SET NULL plus a trigger/rule so terms survive repository deletion as manual terms.
- Should fix 8: fix the `.876/project.json` assumption in the test (do not edit the manifest) and trim WORKER_INSTRUCTIONS to 480 words or fewer without dropping a rule.

Rules: no migration against any real database, no commit, no push, no dev server, one scoped suite at a time with --maxWorkers=1. Free disk is tight: install and build nothing large.
Write `plans/software-understanding/reports/fix-phase3-review-2-report.md`: per finding fixed or not, with the test and the exact commands with exit codes and counts. Say plainly what you did not do.
