# Agent session project access and manifest diagnostics

## Summary

Ordinary agent sessions can list and work across projects their launcher can access in the organization. `eight76 doctor` reports the manifest path and both organization IDs when the active credential and manifest disagree.

## Cause

`resolveAgentLauncher` used the Execution’s Run project as `delegatedProjectId` for ordinary service-authenticated sessions. The shared project access resolver used that field to limit project lists and Issue access to the Run’s project. The daemon machine enrollment credential serves machine operations. The MCP uses a separate Projects credential.

## Fix

`resolveProjectActor` validates the session against the request’s tenant and resolves the launcher through the organization directory. The shared project access rules use the launcher’s current roster and Team permissions for reads and writes. A service-authenticated Execution without a launcher identity is denied, even when the Run has a creator. A delegated worker uses its credential’s project scope and retains the existing Run project fallback.

`runDoctor` compares the manifest organization against the active Connect or legacy login credential before looking up the project. It tells the user to correct the manifest’s organization or sign in to the manifest organization.

## Changed files

- `apps/api/src/modules/software/project-access.ts` keeps the Run project fallback in the delegated credential path.
- `apps/api/src/modules/software/__tests__/review-11-core-access.test.ts` checks the project list scope, Issue reads and writes by key, the launcher’s permission ceiling, and delegated access.
- `cli/src/integration/doctor.ts` reports organization mismatches and the correction.
- `cli/src/integration/doctor.test.ts` covers both credential modes and checks that a mismatch skips the project lookup.

## Verification

| Check                                                                                                                                                                                                                             | Result                                                                                                                                                                                                                 |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `gh issue view 221`                                                                                                                                                                                                               | Observed. Confirmed the requested behavior and live acceptance criteria.                                                                                                                                               |
| `eight76 heavy --class test -- pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts src/modules/software/__tests__/review-11-core-access.test.ts src/modules/software/project-access.test.ts --maxWorkers=1` | Observed. 27 passed, including foreign-tenant session denial.                                                                                                                                                          |
| `eight76 heavy --class test -- pnpm --filter @876/agent-runtime exec vitest run src/integration/doctor.test.ts --maxWorkers=1`                                                                                                    | Observed. 18 passed.                                                                                                                                                                                                   |
| `pnpm --filter @876/projects-api exec eslint --config eslint.config.mjs src/modules/software/project-access.ts src/modules/software/__tests__/review-11-core-access.test.ts`                                                      | Observed. Passed with the Next.js pages directory notice.                                                                                                                                                              |
| `pnpm --filter @876/agent-runtime exec eslint src/integration/doctor.ts src/integration/doctor.test.ts`                                                                                                                           | Observed. Passed with the Next.js pages directory notice.                                                                                                                                                              |
| `git diff --check`                                                                                                                                                                                                                | Observed. Passed.                                                                                                                                                                                                      |
| `pnpm exec prettier --check plans/agent-session-project-scope/reports/01-session-project-scope-report.md`                                                                                                                         | Observed. Passed after formatting the report.                                                                                                                                                                          |
| `pnpm exec prettier --check apps/api/src/modules/software/project-access.ts apps/api/src/modules/software/__tests__/review-11-core-access.test.ts cli/src/integration/doctor.ts cli/src/integration/doctor.test.ts`               | Observed. The API regression test file passed. The other three files also fail against HEAD via `git show "HEAD:$path" \| pnpm exec prettier --stdin-filepath "$path" --check`. Existing formatting was left in place. |
| `projects_workflow docs.check` for changed paths with `project=PROJ`                                                                                                                                                              | Observed. Delegated scope denied access.                                                                                                                                                                               |
| Live project list and PROJ and CORE Issue lookups                                                                                                                                                                                 | Not run against the patched code. They require a release of the API change.                                                                                                                                            |
| Live `eight76 doctor`                                                                                                                                                                                                             | Not run against the patched code. The CLI was verified in the scoped test file.                                                                                                                                        |

## Known limitations

The credential can update this Execution but cannot read the project and Run metadata directly. The 876 session task list tracked progress because this harness exposed no native todo tool.

## Follow-up actions

After release, verify the full project list and PROJ and CORE Issue lookups from an ordinary session, and run `eight76 doctor` with the updated CLI. Complete the documentation impact check with a PROJ-authorized credential.

## Correction

An ordinary session without launcher headers uses its tenant-validated Run creator as the launcher. It can list and work across the creator’s accessible projects under the creator’s current permissions. A session with neither launcher headers nor a Run creator is denied. The regression tests cover cross-project access, read and write permissions, and denial when the Run has no creator.

The delegated 876 credential was denied access to `docs.check` for the three changed paths in PROJ.

| Check                                                                                                                                                                                                                             | Result                                                                                                              |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `eight76 heavy --class test -- pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts src/modules/software/__tests__/review-11-core-access.test.ts src/modules/software/project-access.test.ts --maxWorkers=1` | Observed. Before the fix, the new regression test received empty project lists. After the fix, all 28 tests passed. |
| `eight76 heavy --class test -- pnpm --filter @876/agent-runtime exec vitest run src/integration/doctor.test.ts --maxWorkers=1`                                                                                                    | Observed. All 18 tests passed.                                                                                      |
| `pnpm --filter @876/projects-api exec eslint --config eslint.config.mjs src/modules/software/project-access.ts src/modules/software/__tests__/review-11-core-access.test.ts`                                                      | Observed. Passed with the Next.js pages directory notice.                                                           |
| `pnpm exec prettier --check apps/api/src/modules/software/project-access.ts`                                                                                                                                                      | Observed. Reports existing formatting differences. The same check against HEAD also failed.                         |
| `pnpm exec prettier --check apps/api/src/modules/software/__tests__/review-11-core-access.test.ts plans/agent-session-project-scope/reports/01-session-project-scope-report.md`                                                   | Observed. Passed.                                                                                                   |
| `git diff --check`                                                                                                                                                                                                                | Observed. Passed.                                                                                                   |
