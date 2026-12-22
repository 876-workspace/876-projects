# Repair the failing API and SDK tests outside delivery

Phase 10 · Issue PROJ-1135 · Also delivers PROJ-1151

## Objective

The SDK suite passes in full, and so does the API suite outside `src/modules/delivery` and `src/modules/agent-sessions`.

## Current state (2026-12-22, integration branch at 03805c7f6)

The API run without those two folders has 86 failing tests and 2 files that cannot load, with 5,793 passing. The SDK has 2 failing tests, with 2,936 passing. Most API failures share a few causes:

| First error | Files under `apps/api/src/modules` unless noted |
| --- | --- |
| `Cannot read properties of undefined (reading 'findUnique')`, or a 500 where another status is expected. Probably a Prisma mock without `tenant` | `behaviour/behaviour.service`, `glossary/glossary.security.routes`, `software/` (`knowledge.auth.routes`, `knowledge.walkthroughs.routes`, `software.book`, `software.routes`, `software-bindings-and-lifecycle`, `software-relations`, `software.system-map`), `docs/` (`docs.archive`, `docs.page-reads-stop`, `docs.page-reads.routes`), `external-work-items.routes`, `projects/project-reads.routes`, `imports/linear-import.routes` |
| A mocked module or client lacks a function: `allocateDecisionNumber`, `projectMember.findMany`, `$queryRaw`, `listPullRequestFiles`, `requireInternalKeyOrSession`, `retrieveGoalByKey`, `readDependencyOrderChecks` | `glossary/glossary.sync`, `development-links/smart-commits`, `src/http/__tests__/review-11-route-access`, `code/code.delivery`, `releases/releases.controller`, `portal/client-visibility`, `src/workers/__tests__/development-automation` |
| A result has more fields or calls than expected | `calendar/calendar`, `issues/issue-transitions`, `issues/issues.auto-assignee`, `reports/report-executors`, `work-structure/work-structure` |
| `PrismaClientKnownRequestError`: the test reaches for a real database (PROJ-1151) | `issues/issues`, two planned dependency conflict cases |
| Architecture rule broken: 6 imports of another module's repository, and `delivery/index.ts` exports a repository | `src/modules/__tests__/module-boundaries` |
| The checked-in OpenAPI file is out of date | `integration/integration.openapi` |
| Glossary has 68 terms against a limit of 25 | `sdk/src/knowledge-files` |
| Permission catalog differs from the product vocabulary, 16 entries against 21 | `sdk/src/product` |

## Requirements

1. Repair every failing test. For each group, find the commit or pull request that last changed the behaviour, decide whether the code or the test is wrong, and give the evidence in the report.
2. Many of these tests check who may see or change a private project. When you repair a mock, keep the exact status and the assertions the test already makes. If the repaired test then shows that a person, worker or service can reach something it should not, fix the code.
3. Where many files need the same mock, add one shared test helper beside the existing ones instead of copying the mock.
4. Fix the module boundary failures in the code, by calling the other module's public service. Add no exception to the rule. If a fix needs a file listed under Boundaries, leave that one import, and give the exact edit in the report.
5. For the unexpected second call in `issue-transitions` and `issues.auto-assignee`, find out whether the code now does the work twice. If it does, fix the code.
6. Regenerate the OpenAPI file with `pnpm --filter @876/projects-api run openapi:export`, and check that the difference contains only routes already on this branch.
7. For the glossary limit and the permission catalog, find which side was changed on purpose. Do not raise the limit or edit the expected list only to pass.

## Boundaries

Phase 1 is changing `apps/api/src/modules/agent-sessions/`, `execution-requests/`, `issue-claims/`, `delivery.execution-request-service.ts`, and in the SDK `execution-requests.ts`, `live-view.ts`, `machines.ts`, `index.ts` and the agent session files. Phase 3 is changing `apps/api/src/http/errors.ts`, `apps/api/src/modules/reviews/reviews.service.ts`, most of `apps/api/src/modules/delivery/`, and in the SDK `contracts.ts`, `delivery-enums.ts`, `planning-folder.ts`, `types.ts` and `index.ts`. Leave those files alone.

## Verification

The full SDK suite, then `pnpm --filter @876/projects-api exec vitest run --exclude "src/modules/delivery/**" --exclude "src/modules/agent-sessions/**"`, both in a shell without the `PROJECTS_*` variables. Then typechecks of api and sdk, `pnpm check:architecture` and `pnpm check:database`.

## Constraints

- Work only in `/root/wt/proj-repairs-p10` on branch `fix/api-and-sdk-tests` (already checked out, dependencies installed). Edit and report; the orchestrator commits, pushes and merges.
- Reproduce each defect in a failing test before you change the code.
- Pre-launch: replace wrong code outright. Add no compatibility layers or version fields.
- Leave generated files alone unless the package script regenerates them. Do not start servers, deploy, or call the live service to change data. Do not start other agents.
- Run changed test files with `pnpm --filter <package> exec vitest run <files>`, one command at a time. Packages: `@876/projects-api`, `@876/projects-mcp`, `@876/agent-runtime` (cli), `@876/projects` (sdk). Typecheck each package you changed with `pnpm --filter <package> typecheck`; build the sdk first if types look stale.
- If a test fails, check whether it also fails on `origin/main` and record the result. Never delete or weaken a test to make it pass.
- Finish every item without stopping to ask. If one can't be done, finish the rest and say why in the report.
- Write plain English in text people read: full sentences, no internal nicknames.

## Deliverables

The changes, and `plans/agent-and-fleet-defect-repairs/reports/10-api-and-sdk-tests.md` with: Summary, Changes (one entry per group with cause, wrong side and fix), Changed files, Verification (table), Deviations, Known limitations.
