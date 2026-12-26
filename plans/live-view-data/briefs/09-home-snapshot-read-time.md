# Read time of the Home snapshot

## Objective

`homeDashboard.retrieve` and `myWork.retrieve` answer in under 500 ms in production, where they took about 4 and 2.3 seconds on 2026-12-25. First find where the time goes, then remove it. The answers stay the same.

You run on powerhouse, in the folder the launch opened, on its branch. Edit and report. Do not commit, push, deploy or launch agents. Another agent builds `modules/agent-sessions/live-record.*`: do not touch `modules/agent-sessions`.

## Scope

- `apps/api/src/modules/home-dashboard`
- `apps/api/src/modules/my-work`
- `apps/api/src/modules/teams`
- `apps/api/src/modules/ai-catalog`
- `apps/api/src/modules/issues`
- `apps/api/src/modules/projects`
- `apps/api/prisma/migrations`
- `plans/live-view-data/research`

Find the real folder of My Work with `git grep "myWork"`. In `teams`, `ai-catalog`, `issues` and `projects`, change only a read these two use, and only when it cannot be done beside it.

## What is known

- Production runs the API as a Cloudflare Worker, and PostgreSQL is in Germany behind Hyperdrive. Earlier traces (plan `instant-app-loading`) measured about 0.28 s for each step that waits for the one before. So 4 seconds is about 14 steps in a row, more likely than one slow query. This is a guess for the snapshot: nobody has traced it.
- `home-dashboard.service.ts`: `resolveCompletedView` awaits team reads one after another. `loadClosingPeople` calls the identity service once for each person, after the feed is read. `loadCloserCatalog` reads the whole AI catalog. `listIssues`, `listProjects` and `listWorkflowStates` are full list reads of other modules, each with its own tenant and access steps.
- `db/json-sections.ts` `readSections` reads several things in one statement. `withDatabaseQueryCount` counts statements in tests.

## Requirements

### 1. Trace

Write `research/03-where-the-home-snapshot-spends-its-time.md`: every statement and every call to another service in one request of each read, in order, and which of them wait for which. Give the number of steps in a row. Use the scratch PostgreSQL on 127.0.0.1:55439 with generated data of a realistic size (30 Projects, 3,000 Issues, 400 closed in a week, 20 Goals, 10 people) and `EXPLAIN (ANALYZE, BUFFERS)` for each statement over 20 ms. Never connect to port 5432: it holds live data.

### 2. Repair

- The snapshot takes at most 4 steps in a row, and My Work at most 3, the tenant and access steps of the service included. Reads that do not need each other start together.
- Names and pictures of people: one read for all of them, or cached for a few minutes with the module's existing cache if there is one. If the identity service has no read by a list of ids, start the calls beside the other reads, and say so.
- Read only the columns the answer shows. A list read that builds full Issues to show six fields gets a read of its own in this module's repository.
- An index only where a plan shows it is needed, as an additive migration.
- The answer of both reads is byte for byte the same for the same data, apart from times. Prove it with a test that compares the old and new code on the generated data, then remove the old code.

### 3. Access

Every read keeps its rule for hidden Projects and private teams. List each one before and after in the report.

## Verification

- The tests of the two modules, and a test that fixes the number of statements and does not grow with Issues, closed work or people.
- The access matrix test for both routes: `src/http/__tests__/project-access-matrix.integration.test.ts`. It has two older failures (`accounts for every mounted GET route`, and `milestone-promotions/origin`); do not repair them.
- `NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit` in `apps/api`, once, at the end, when `free -m` shows at least 10 GB available.

## Deliverables

The code, the tests, a changeset for `@876/projects-api` (patch), the research file, and `plans/live-view-data/reports/09-home-snapshot-read-time.md` with statements, steps in a row and local times before and after. The orchestrator measures production after the release.
