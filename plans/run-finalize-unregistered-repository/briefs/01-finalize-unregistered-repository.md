# Finalize a merged PR whose repository is not registered

Issue: PROJ-328 · Report: `plans/run-finalize-unregistered-repository/reports/01-finalize-unregistered-repository.md`

## Objective

`eight76 run finalize --pr <merged PR>` completes the Run and its Issues when the PR's repository is not registered in 876 Projects, using the merge evidence the CLI reads from GitHub.

## Current code

- Server: `apps/api/src/modules/delivery/delivery.run-finalize.ts`, links step (lines ~369 to ~556). `linksFailed` is set by three calls:
  1. `attribution.recordCommit`: `projects/repository-not-found` is tolerated only when `mergeEvidence` is set (lines ~468 to ~475).
  2. `developmentLinks.create` for the PR (line ~482): any error sets `linksFailed`.
  3. `codeService.reconcilePullRequest` (line ~500): tolerated for not-connected or removed integrations, or when `mergeEvidence` is set.
- `mergeEvidence` counts only when its `prUrl` matches `linkedPrUrl` (line ~442).
- CLI: `cli/src/run-finalize.ts` reads the PR with `readPullRequestMerge` (line ~1453) and sends `mergeEvidence` (line ~1494). `collectPrCommitFromGitHub` (line ~938) reads state, merge commit and files with `gh pr view`.
- The error text "The repository could not be found." is `projects/repository-not-found` in `apps/api/src/http/errors.ts:431`.

## Requirements

1. Reproduce it first with a test. Run, PR `https://github.com/876-workspace/876/pull/1107` merged, repository `876-workspace/876` not registered, `mergeEvidence` present. Find which of the three calls fails. Likely `developmentLinks.create`, which resolves the repository from the URL and is not tolerated, or `mergeEvidence` being dropped because `linkedPrUrl` is null when no link existed before. Confirm it in the test; don't guess.
2. Fix it so that with matching merge evidence and an unregistered repository:
   - the PR link is either stored without a repository or skipped with a note, and never sets `linksFailed`;
   - `prState` is `merged`, `mergeConfirmed` is true, and the Run completes and closes its Issues as it does for a registered repository;
   - the step reports a note such as `repository not registered; merge taken from GitHub evidence`.
3. Without merge evidence, behaviour does not change: an unregistered repository still fails the links step.
4. If the CLI does not send `mergeEvidence` in this case (for example `readPullRequestMerge` returns nothing for this URL), fix that in `cli/src/run-finalize.ts` too, with a test.
5. Tests: the server finalize test (`apps/api/src/modules/delivery/__tests__/delivery.run-finalize.test.ts`) covers both the evidence and no-evidence cases, and the CLI test covers sending the evidence.

## Scope

`apps/api/src/modules/delivery/delivery.run-finalize.ts` and its test; the development-links service only if the fix belongs there, with its test; `cli/src/run-finalize.ts` and `cli/src/run-finalize.test.ts`. No schema change or migration.

## Constraints

- Main tree of `/root/projects/876-projects` on branch `fix/run-finalize-unregistered-repository` (already checked out). Do not commit or push; the orchestrator does.
- Run checks through `eight76 heavy`, one at a time.
- Do not stop to ask for a continuation. If something is outside Scope, finish the rest and report it.

## Verification

- The finalize server test file and the CLI `run-finalize.test.ts`
- Typecheck of the API and the CLI packages (read `package.json` for the commands)

## Deliverables

The fix and a report at the path in the header: Summary, Cause, Fix, Changed files, Verification table.
