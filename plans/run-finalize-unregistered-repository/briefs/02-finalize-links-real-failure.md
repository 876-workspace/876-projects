# Find and fix the call that still fails run finalize's links step

Issue: PROJ-328 · Report: `plans/run-finalize-unregistered-repository/reports/02-finalize-links-real-failure.md`

## Objective

`eight76 run finalize --run imprun_01a243c9b03f745ea61c21b5c77e76bc --pr https://github.com/876-workspace/876/pull/1107 --plan plans/organization-industry-provisioning`, run from `/root/projects/876`, completes the Run.

## Already done

Brief 01 (merged as PR #19, live on hostbox in v0.1.0-rc.17) made `developmentLinks.create` tolerate `projects/repository-not-found` when merge evidence matches and `linkedRepoId` is null. In production the links step **still** fails with "The repository could not be found", so the failing call is another one, or `linkedRepoId` is not null. `projects_read resource repository list` returns 0 repositories. The CLI prints no "continuing without merge evidence" line, so evidence is probably sent.

## Requirements

1. **Make the failure say where it fails.** In `apps/api/src/modules/delivery/delivery.run-finalize.ts`, every place that sets `linksFailed` records which call failed and its error code, for example `links: failed, developmentLinks.create (projects/repository-not-found): The repository could not be found.` Add a test.
2. **Find the real path.** Read the code from line ~369 (`existingRunPr`, `resolveChangeRepository`, `recordCommit`, `developmentLinks.create`, `reconcilePullRequest`, `getStoredPullRequest`) and compare it with this Run's data. You may **read** the hostbox Projects database: the connection is in `/root/projects/876-projects/apps/api/.env*`. Read the development links of INV-274, the Run, and any `repositories` or `github_repositories` rows. Write nothing to it. Likely candidates:
   - `resolveChangeRepository` returns a repository the later calls cannot see (another project or tenant scope), so `linkedRepoId` is set and Brief 01's guard does not apply;
   - `recordCommit` fails with a code other than `projects/repository-not-found`;
   - an existing pull-request link with a `repositoryId` that no longer exists.
3. **Fix it.** With matching merge evidence, a missing or unusable repository never fails the links step. It records a note, and the Run completes. Without evidence, behaviour does not change. Write a test that copies the data you found.
4. Check the CLI's dry run from `/root/projects/876` with the command above plus `--dry-run`, and include its output in the report. Do not run it without `--dry-run`.

## Scope

`apps/api/src/modules/delivery/delivery.run-finalize.ts` and its test; the attribution or development-links service only if the fix belongs there, with its tests. No schema change, migration or database write.

## Constraints

- `/root/projects/876-projects` on branch `fix/run-finalize-links-diagnosis` (already checked out). Do not commit or push.
- Run checks through `eight76 heavy`, one at a time. The full projects-api typecheck runs out of memory on this host; run the delivery tests and the agent-runtime typecheck.
- Do not stop to ask for a continuation.

## Deliverables

The fix and a report at the path in the header: Summary, Cause (with the data you found), Fix, Changed files, Verification table.
