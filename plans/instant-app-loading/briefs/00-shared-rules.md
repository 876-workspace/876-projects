# Shared rules for every phase

Read this file and your Brief before starting. Do all of the work yourself in your own session. Never start, delegate to or hand off to another agent.

## Repositories and branches

| Repository | Phases | Integration branch |
| --- | --- | --- |
| `876-workspace/876-projects` | 1 to 7, 16, 18 | `feature/instant-app-loading` |
| `876-workspace/876` | 19, 20, 8 to 15, 17, 18, and the provider part of 3 | `feature/instant-app-loading` |

The plan lives only in `876-projects`, in `plans/instant-app-loading/`. Reports for phases in `876` are also written there.

- Each phase has its own branch: `feature/instant-app-loading-NN-<slug>`, where `<slug>` is the Brief's file name without its number.
- Order: 1, 19, 20, 3, then 2, 4 to 7, then 8 to 18 (D14). Phase numbers are names, not the order.
- The first phase in a repository starts from the integration branch. Each later one starts from the phase before it, so work does not wait for a merge.
- Each phase opens one pull request to the integration branch, or to the previous phase's branch while that is unmerged. Never open one to `main`.
- Never push to `main`, force-push a shared branch, deploy, run a migration against a live database, or change Cloudflare settings.

## `main` keeps moving

About 450 commits a week land in `876-projects` and 1,100 in `876`. File lines in the Briefs were read on 2026-12-23. Before each phase:

1. Fetch. Merge `origin/main` into the integration branch, resolve conflicts, and push it with a merge commit.
2. Merge the integration branch into your phase branch.
3. Run your Brief's "Check first" steps. Find code by the function names given, not by line.
4. If a check no longer holds, read what replaced it. Keep the Brief's requirements and Decisions, change the steps to fit, and record the difference under Deviations in your report. If the requirement is already met on `main`, prove it with a test and move on.
5. If a Decision itself no longer makes sense, stop that part, say so in a progress report, and continue with the rest.

Merge the integration branch once more before you open the pull request.

## Code

- Read the repository's `AGENTS.md`, then only the rules its table routes you to.
- Use pnpm. Add no dependency unless your Brief names it.
- Reuse existing skeletons, tokens and components. Do not change the look of any screen.
- No compatibility layers: replace old code and delete it.
- No `version` or `schemaVersion` fields.
- Never remove or weaken an access check, and never keep a pending promise in module scope: on Workers it can hang other requests.
- Projects also runs on Node with local identity and no Cloudflare. Every change must work there.
- Text on screen is plain and short, in sentence case.

## Tests

- Write the tests your Brief names. Run those, the tests beside the files you changed, and the typecheck of the package.
- Run whole suites only when a Brief says so.
- If a test you did not touch fails, check it on the integration branch. Report it by name; do not skip or edit it to pass.
- You may have no browser. Then write the browser tests, mark them "not run", and say why. Never claim a check you did not run.

## Commits and pull requests

- `type(scope): summary`, imperative, 50 to 72 characters, one logical change per commit. Plan and report files go in their own commit.
- No AI attribution, session links or co-author lines in commits or pull requests.
- The pull request body has Summary, Verification (a table) and Notes, and names the Issue.

## Report

Write `reports/<brief file name>` with Summary, Changes, Changed files, Verification (a table of commands and results), Deviations, Known limitations and Follow-up actions. Give measured figures with how they were measured. List anything that needs its own Issue; you cannot create one.

If you were given a progress key, report start, progress, blocked and finished for each Brief as its instructions say.
