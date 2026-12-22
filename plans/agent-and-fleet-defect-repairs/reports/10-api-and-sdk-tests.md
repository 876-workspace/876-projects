# API and SDK test repairs outside delivery

## Summary

The SDK suite passes in full (2938 of 2938). The API suite outside `src/modules/delivery` and
`src/modules/agent-sessions` has one failing test left (5898 passed, 300 skipped). That test reports
three imports of another module's repository. Each needs an edit in a folder this Brief may not
change, and the exact edits are under Known limitations. The objective is therefore not fully met.

Both typechecks, `pnpm check:architecture` and `pnpm check:database` pass.

No case was found where a person, worker or service reaches a private project it should not. Some
repaired tests first returned 200 where 404 is expected. The cause was test fixtures whose
`resolveProject` mock left out `visibility`, which the real function always returns. The code was
correct.

At the start the API run had 86 failing tests and 2 files that could not load, and the SDK had 2
failing tests. `origin/main` (817c15379) gave the same totals, so this branch introduced none of
them.

## How it works now

- Tests of private project access supply the tenant and the Core directory through
  `apps/api/src/test/core-directory.ts`, and mock the roster reads the code really makes.
- The issues and tenants modules reach templates, projects and preset custom fields through the
  owning module's public service. Three imports still go to a repository directly.
- The SDK module registry is built from `PROJECTS_MODULES`, so a new module appears in it without a
  second edit.
- The repository glossary has no term limit in tests. It must fit the sync limit of 256,000
  characters.

## Changes

Commit `096236171` is the initial public release. A sample of seven affected files run at that
commit already failed with the same errors, so those mocks were stale before the public history
begins.

### Missing tenant, roster and directory mocks

- **Affected.** `behaviour.service`, `glossary.security.routes`, `glossary.sync`, the `software`
  tests, the three `docs` tests, `external-work-items.routes`, `project-reads.routes` and
  `linear-import.routes`.
- **Cause.** Project access reads the tenant, the Core directory, `projectMember.findMany` and
  `projectTeam.findMany`. The mocks had none or only some of these (`096236171`). The export check
  also reads the tenant's export policy (`a5c256374`).
- **Wrong side.** The tests.
- **Fix.** A shared helper, `apps/api/src/test/core-directory.ts`, supplies Core directory people
  and the tenant table. Expected statuses and existing assertions are unchanged.

### Mocked modules that lacked a function

| Missing | Changed by | Fix in the test |
| --- | --- | --- |
| `allocateDecisionNumber` | `096236171` | Supplies the real allocator |
| `projectMember.findMany` | `096236171` | Mocks `findMany` |
| `$queryRaw` | `f6a5d312e`, `4cba96114` | Mocks it and also asserts the tenant, Team and project values sent to the query |
| `listPullRequestFiles`, `requireInternalKeyOrSession` | `096236171` | Added to the mocks |
| `readDependencyOrderChecks` | `116ee1f5e` | Added to the mock |
| Goal read by key | `24ffa374a` | The fixture Goal id now starts with `ms_`, as real Goal ids do |

All of these were wrong tests.

### Results with more fields or calls than expected

- **Calendar and work structure.** Goals gained a Team and a person, and My work gained sections
  (`94d9c2d09`). The expectations now include them. Wrong side: tests.
- **Issue transitions and automatic assignee.** The code does not do the work twice. It records two
  different events, `work-item.property-changed` and `work-item.updated`, with separate consumers
  (`540421946`): property events are kept off webhooks, and provider sync runs on the update only.
  The tests now assert both event types by name. Wrong side: tests.
- **Report executors.** The query changed when blocking relations became dependencies
  (`4a01de7e1`). Wrong side: the test's SQL matcher.

### Tests that reached for a real database (PROJ-1151)

Two planned dependency conflict cases in `issues.test` now stub the project preference read that
project date boundaries added (`53ee6e2c8`). Wrong side: tests.

### Module boundaries

Wrong side: code. Three of the six imports and the re-export in the delivery index are fixed.

- `issue-drafts.routes.ts` reads templates through the templates module. A new test checks that only
  a template of this organization that fits the Team is accepted.
- `issue-links.service.ts` resolves projects through the projects module.
- `tenants.repository.ts` seeds preset custom fields (`2bdfa174a`) through the work structure
  service, loaded inside the transaction because that module imports this one back.
- `delivery/index.ts` no longer re-exports from its repository. `delivery.service.ts` wraps the
  function.

### OpenAPI

Regenerated with `openapi:export`. The file is byte-identical to what `origin/main` code builds. No
path is added or removed. The difference is fields and query parameters already in the code, and the
nullable notation. Wrong side: the committed file.

### Permission catalog

The SDK module registry listed 16 modules by hand and the product has 21. It now lists every value
of `PROJECTS_MODULES`. The newer modules were added on purpose (for example `67fab75cd`), so the
registry code was wrong. Nothing outside its file reads the registry.

### Glossary test

- **Term limit.** `GLOSSARY.md` had 22 terms at `096236171` and has 68 now. It was grown on purpose
  (`54c50ac91`), and neither the parser nor the API limits terms. The limit of 25 existed only in
  the test, so the test was wrong. The limit is removed for the repository glossary, and the test
  now checks that the file fits the sync contract (256,000 characters). Please confirm this call: if
  the 25 term limit is a real product rule, the glossary must be split instead.
- **Seed drafts.** Once the limit passed, the same test failed on missing files under
  `plans/software-understanding/seed/876/`. Those files are not in `096236171` and plan folders are
  not published here. That part of the test is removed. The inline tests in the same file still
  parse a glossary map with the same three paths.

## Changed files

38 files changed and 1 added.

- **Code:** `delivery/delivery.service.ts`, `delivery/index.ts`, `issues/issue-drafts.routes.ts`,
  `issues/issue-links.service.ts`, `tenants/tenants.repository.ts`,
  `work-structure/work-structure.service.ts` (all under `apps/api/src/modules/`) and
  `sdk/src/shared/core/modules.ts`.
- **Generated:** `apps/api/openapi/integration.json`.
- **Tests:** 30 test files, including `sdk/src/knowledge-files.test.ts`.
- **Added:** `apps/api/src/test/core-directory.ts`.

## Verification

Test runs used a shell without `PROJECTS_*` variables.

| Command | Result |
| --- | --- |
| `pnpm --filter @876/projects exec vitest run` | Observed: 275 files and 2938 tests passed |
| `pnpm --filter @876/projects-api exec vitest run --exclude "src/modules/delivery/**" --exclude "src/modules/agent-sessions/**"` | Observed: **1 failed**, 5898 passed, 300 skipped. The failure is `module-boundaries` with 3 imports |
| `pnpm --filter @876/projects-api typecheck` | Observed: passed |
| `pnpm --filter @876/projects typecheck` | Observed: passed |
| `pnpm check:architecture` | Observed: passed |
| `pnpm check:database` | Observed: passed (200 known violations in the baseline) |
| ESLint on changed files | Observed: one error and one warning, both on lines that predate this work (`development-automation.test.ts` `any`, `calendar.test.ts` unused `eventRow`) |
| Prettier | Changed lines formatted where they merged cleanly. Many files were already unformatted before this work and were not reformatted whole |
| Tests under `src/modules/delivery` and `src/modules/agent-sessions` | Not run |
| Database test suites (`test:*-db`) | Not run |

## Deviations

- `delivery/index.ts` and `delivery/delivery.service.ts` are in a folder another phase is changing
  "most of". Neither of those two files was changed in that worktree when checked, so the fix was
  made here.
- Assertions were removed from `sdk/src/knowledge-files.test.ts`, as described under Glossary test.
- `docs.check` did not run. Without a project it asked for one, and with `PROJ` it answered that the
  project is outside this session's authorized scope. No documentation was changed.
- No todo tool is available in this harness, so the plan was kept in the session tasks.

## Known limitations

### Three imports still cross a module boundary

Paths are under `apps/api/src/modules/`.

1. `agent-sessions/agent-session.service.ts:43`. Add to `issues/issues.service.ts`:

   ```ts
   export function setIssueGoalIfMissing(
     ...args: Parameters<typeof repository.setIssueGoalIfMissing>
   ) {
     return repository.setIssueGoalIfMissing(...args)
   }
   ```

   Then delete line 43 and add `setIssueGoalIfMissing` to the `'../issues/index.js'` import on
   line 42. Add it to the `'../issues/index.js'` mock in `agent-session.service.test.ts`.

2. `issue-claims/issue-claim.uncommitted.ts:5`. The wrapper already exists in
   `issues/issue-claim-history.ts`. Add to `issues/index.ts`:

   ```ts
   export { recordEarlyClaimRelease } from './issue-claim-history.js'
   ```

   Then import it from `'../issues/index.js'`, and add it to any factory mock of that module in the
   issue claim tests that reaches this code.

3. `delivery/delivery.machine-service.ts:31`. Add to `agent-sessions/agent-session.service.ts`:

   ```ts
   export function listOpenOnMachine(
     ...args: Parameters<typeof repository.listOpenOnMachine>
   ) {
     return repository.listOpenOnMachine(...args)
   }
   ```

   Add `export { listOpenOnMachine } from './agent-session.service.js'` to
   `agent-sessions/index.ts` and import it from `'../agent-sessions/index.js'`. The two modules
   import each other, so run both modules' tests. If the static import fails to load, import inside
   the function as `tenants.repository.ts` does.

These edits were not applied or tested.

### Found by reading code, not changed or reproduced

- `preferences.service.ts` resolves the tenant through the delivery module gate. With the delivery
  module off, reading a project preference would return the module-disabled error, so Issue date
  writes on a project with start or target dates would be refused.
- A session caller for an organization with no Projects tenant gets
  `projects/identity-unavailable` from the session guard before any tenant-not-found error.
