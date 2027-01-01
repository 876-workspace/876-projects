# Launch rules that hold

Phase 4, D02. Issues: PROJ-1554, PROJ-1555.

## Summary

A launch runs with the rules of its organization, or it does not run. A failed read of the settings or of their locks is now an answer of its own. The API refuses such a launch before it writes anything, and the daemon and the command line end it after three tries. One unknown key no longer hides the other settings of a read.

## Cause

Both faults are as the Brief says. `resolveForProject` and `loadLocks` answered an empty list on any error, and an empty list means "no rule". Three more things were found on the way and belong to the same fault:

- The recipe path (`launch-recipe.ts`), which `eight76 delegate` and starts on another machine use, read no rules at all. A launch without a named model chose its route there unchecked.
- A launch that names an Issue opened a Run before the rules were read.
- Failed reads also switched off other checks that settings enforce: the deploy freeze, the checks that block a release, the approval and the check of release notes, and the completeness check of plans.

## Changes

- `preferences.service.ts`: one function reads rows and locks for `list`, `retrieve`, `agentPreferences` and `resolveForProject`. A failure answers `projects/preferences-unavailable` (503) and logs the organization, the keys and the name of the error, without values. `set` and `clear` refuse while the locks are unknown.
- `GET /preferences` answers `{ preferences, unknownKeys }` in place of a bare list. The SDK, CLI, MCP and web app read the new form. Writing an unknown key is still refused.
- `delivery.launch-settings.ts`, new: rules and agent types of a launch in one read. `createDelegation` answers `projects/launch-rules-unavailable` (503) before it opens a Run.
- `delegation-policy.ts`: `EMPTY_DELEGATION_RULES` is gone. A rule whose value has an unknown form gives no rules at all, so the launch is refused. Before, it was skipped.
- `fetchDelegationPreferences`: three tries, each with at most 3 seconds, half a second apart. Then the launch ends as `startup_failed` with the reason on the session. The comment "fail open" is gone.
- The recipe path checks a route that it chooses against the rules and the Brief size.

## Callers of the settings read

| Caller | On a failed read |
| --- | --- |
| `delivery.launch-settings.ts` for `createDelegation` | Refuses the launch |
| `delivery.notice-service.ts`, notice about a denied model | No notice. The worker runs already, and the failure is logged |
| `plans.service.ts`, completeness of plans and Briefs | Refuses the write |
| `release-freeze.ts`, deploy freeze | Refuses a production deployment. The line in the context says that it could not be read |
| `release-readiness.ts` and the standards check in `releases.service.ts` | Refuses, also the page of the release |
| `release-notes.service.ts`, `change-entries.service.ts` | Refuses |
| `issues.repository.ts`, automatic assignee | Assigns nobody. Before, a failure counted as "on" |
| `release-adoption.ts`, both | Opens and moves nothing, as before |
| `delivery.usage-budget.ts` | No warning until the next upload. Budgets never refuse |
| `delivery.brief-snapshot.ts` | No snapshot, as its own comment wants. Before, an empty one |
| `release-notices.ts`, `docs.units.ts`, `guidance.service.ts` (size of rules), `gantt.service.ts` (holidays) | Keeps the default. They show or hint, and enforce nothing |
| `agentPreferences` in the guidance and in the context of a Brief | Says that the settings could not be read |
| `calendar.controller.ts`, time zone | UTC, as before |
| `delegations.ts`, `launch-recipe.ts` | Ends the launch |
| `launch/exit.ts`, automatic fallback | No second launch, with a log line |

The settings pages already showed the error of a read. They never got one while the locks failed, and now they do.

## Own decisions

- The refusal uses the reject reason `unauthorized`, like an access policy that cannot be read. A reason of its own needs a Decision (D17, D18 of the earlier plan).
- The recipe path does not check a named model a second time. The API did, with its catalog entry, and a check by raw name could refuse what the API allowed.
- A key that the API does not know sets no rule. An older or newer API therefore stops no launch.

## Open for the orchestrator

- **Release order.** A daemon or CLI from before this change cannot read the new answer of `GET /preferences` and starts workers without rules. Hold launches from the deploy of the API until both machines are rebuilt and their daemons restarted. The new tools with the old API end each launch, so rebuild them after the API.
- **Offline launches.** `eight76 run` still starts a worker without rules while Projects cannot be reached. That is against D02. The Brief does not name it, and a refusal removes a feature, so it is left and written in the findings. The new refusal never takes that way, because it has a code of its own.

## Acceptance criteria

| Criterion | State |
| --- | --- |
| No place turns a failed read into empty rules; each caller is listed | Met for reads of the settings. The offline launch reads none, see above |
| The comment "fail open" is gone | Met |
| Each fault of the table is repaired | Met |

## Checks

| Check | Result |
| --- | --- |
| Typecheck of `apps/api`, `sdk`, `cli`, `mcp` and the web app | Pass |
| New cases on the old code | 8 of 8 fail |
| `apps/api`, whole suite | 7,202 pass, 1 timed out under load (`loader-and-indexer`) and passes alone. 887 skipped, mostly database tests |
| Database suites on PostgreSQL | Plans 23, docs 43 and releases 24 pass. Delivery 513 pass and 3 fail, and the same 3 fail without this change |
| `cli`, whole suite | 2,963 pass, 3 fail, and the same 3 fail without this change |
| `mcp`, whole suite | 1,212 pass, 3 expected failures |
| `sdk`, the files on settings and rules | 30 pass |
| Web app: settings pages, usage, guidance | 213 pass |
| ESLint on the changed files | 1 error in a line of `t3.test.ts` that this phase did not change |

## Not run

- GitHub's own checks: GitHub did not start the jobs because of a billing problem of the account.
- A real launch on a machine, a browser, a production build, the other database suites and the whole SDK and web suites.

## Known limitations

- A launch whose reads hang takes up to 10 seconds to end.
- A new organization whose locks cannot be read at its creation keeps no profile. See the findings.
