# Fix Phase 4, then Phase 5

Work in `/root/projects/876-projects`, branch `feature/software-understanding`. Another account's read-only auditors are running; never change Git state. Paths below are under `plans/software-understanding/`.

## Read in full first
plan.md, decisions/, runbook.md, briefs/00-shared-rules.md, briefs/04-decisions-and-glossary.md, briefs/05-one-brief.md, briefs/fix-phase4-review.md, reports/04-decisions-and-glossary-report.md, reports/05-one-brief-report.md, reports/audit/review-phase5-full-diff.md, references/launch/fix-05.md. Decisions are accepted; do not reopen them. Do not read research/ or references/ beyond the named file. Where a file below conflicts with this one, this one wins.

## Part 1: Phase 4 (uncommitted in the tree)
Do all of briefs/fix-phase4-review.md. `glossary.security.routes.test.ts` is an unfinished start by the earlier worker; check it and finish it. Review the whole Phase 4 diff, every file. Also:
- D05: a Decision is a title and one short paragraph of one to three sentences. The template, parser guidance and the 16 `.agents/adr/` files say or use paragraphs; correct them.
- Brief 04 item 6 says promote at most 20 EXISTING decisions that pass the three tests. For each of the 16, name the existing recorded decision it comes from and how it passes; remove the ones with no source. List them in the report for the owner.
- Walk Brief 04's Work and Verification lines one by one.

## Part 2: Phase 5
Do references/launch/fix-05.md: all 21 items. D06 is binding: one Brief without a parent per phase, Runs and retries are attempts on it. Write a new ordered migration or amend `20261124120000` and `20261124180000`; neither is on the live database. `20261124120000` is already applied to the retired Supabase copy; ignore that copy. No Brief text, report, note, link or Execution may be lost; prove it with row counts. Open phase-only Briefs.

## Databases: local only
In every shell, before anything else:
`export PROJECTS_DATABASE_URL=postgresql://postgres:localtest@127.0.0.1:55444/projects_test PROJECTS_DIRECT_DATABASE_URL=postgresql://postgres:localtest@127.0.0.1:55444/projects_test`
- `projects_rehearsal` on the same port is the live dump of 24 November before any of these migrations. Rehearse both migrations there with psql (`docker exec -i knowledge-fix-pg psql -U postgres -d projects_rehearsal`); copy the database first with `createdb -T` so it can be repeated.
- The `*-db` suites need `127.0.0.1:55438`. Use only the databases their config files name there; never drop or create other databases on that server.
- Never unset these variables, never use `.env` values, never connect to any host but 127.0.0.1. `prisma migrate deploy` only after printing the host and confirming 127.0.0.1. Never `migrate dev`, `db push` or `reset`. Never stop or remove a container.

## Checks
Run the delivery, plans, docs, projects, issues, releases and knowledge database suites, the API folders glossary, software, delivery, plans and docs, and the full MCP, SDK and CLI suites, one at a time with `--maxWorkers=1`, `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID`. Typechecks with `NODE_OPTIONS=--max-old-space-size=3072`; `apps/api` has about 246 older errors (PROJ-162): add none. `pnpm check:database`. Every fix has a test that fails without it. Never delete, skip or loosen a test.
Do not commit, push, deploy, start a dev server, make 876 MCP calls, launch other agents, or touch `/root/projects/876`. The orchestrator does the browser checks.

## Reports
`reports/fix-04-report.md` when part 1 is done, `reports/fix-05-report.md` when part 2 is done: each item, files, the test, exact commands with exit codes and counts, anything not done.

## Resume note (24 November, 23:26 UTC)
The first attempt stopped on its account's 5-hour limit with no report; its edits are in the tree, unreviewed. Compare the diff with every item above, finish what is missing, and trust no earlier check. `/tmp` was full until about 23:08, so earlier test runs may have failed for that reason; delete your own test folders in `/tmp`. Write the part 1 report before starting part 2, and keep both reports current as you go.

## Second resume note (25 November, 01:02 UTC): part 2 only
Part 1 has a report (reports/fix-04-report.md) and is awaiting review: do not change Phase 4 behaviour unless a part 2 fix needs it, and say so. Part 2 is partly edited by two stopped workers and has no report. Start `reports/fix-05-report.md` first with all 21 items marked unknown; compare the tree with each, then finish them one by one, updating the report as you go. No new migration exists yet, so item 5 (D06, one Brief per phase) is not proven done: rehearse it. The uncommitted edits in `scripts/`, `.agents/rules`, `.github`, `apps/api/src/providers` and the guidance and preferences repositories belong to another worker; leave them alone.
