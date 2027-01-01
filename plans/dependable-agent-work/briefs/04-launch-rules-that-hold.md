# Launch rules that hold

Issues: PROJ-1554, PROJ-1555. Report: `reports/04-launch-rules-that-hold.md`. Follow D02.

## Objective

A launch runs with the rules of its organization or does not run.

## Scope

- `apps/api/src/modules/preferences/preferences.service.ts`
- `apps/api/src/modules/delivery/delivery.managed-delegation-service.ts`, the read of the rules
- `cli/src/daemon/delegations.ts`, `fetchDelegationPreferences` and its callers, and the recipe path in `cli/src/daemon/launch-recipe.ts` or `recipe-launch.ts`
- `sdk/src/delegation-policy.ts`

## Faults to repair

| Issue | Fault | Where | What is wrong | Wanted |
| --- | --- | --- | --- | --- |
| PROJ-1554 | Launches without model rules when settings cannot be read | `preferences.service.ts:329` `resolveForProject`; `delivery.managed-delegation-service.ts`, its caller; `cli/src/daemon/delegations.ts:280` `fetchDelegationPreferences` | Each error becomes an empty list, without a log line, and the launch runs with no rules. | Decision D02. |
| PROJ-1555 | Locked settings dropped when the policy provider fails | `preferences.service.ts:72` `loadLocks` | Each error of the provider becomes an empty list of locks. | Decision D02. |

Confirm each one in the code first. Where an entry is not true any more, write that in the report and change nothing for it.

## Current code

- `resolveForProject` has one `try` around everything and answers `[]` on any error. `delegationRulesFromPreferences([])` then gives `EMPTY_DELEGATION_RULES`: nothing denied, nothing limited to a list, no Brief size limits.
- `loadLocks` answers `[]` when the provider throws, so a locked value falls back to the stored one.
- `list` refuses the whole read for one unknown key. An older daemon asks for a key that a newer API has dropped, gets nothing, and starts workers without rules. The release of `dependable-agent-tools` had to hold all launches for this reason.
- The comment in `delegations.ts` calls this "fail open". No Decision confirms it.

## Target design

1. `resolveForProject` returns a result with an error, like the other services. Each caller decides. Find all callers: those that only show a value may keep a default, those that enforce a rule may not.
2. `launchDelegation` refuses with a temporary error, code `projects/launch-rules-unavailable`, when the rules or the locks cannot be read. Nothing is created. The message says to try again and that no rule was changed.
3. The daemon and the command line retry the read three times within ten seconds, then end the launch with the same reason, visible on the session. A worker that already runs is not touched.
4. `loadLocks` passes on the error. A write of a setting is refused while the locks are unknown.
5. `list` answers the known keys and names the unknown ones in a field of their own, in place of refusing all. A write of an unknown key is still refused.
6. Each failure is logged with the organization, the key and the error name, and without values.

## Tests to write

| Case | Expected |
| --- | --- |
| The settings read fails during a launch with a denied model | Refused as temporary, no execution created |
| It fails twice and then works | The launch runs, with its rules |
| The provider of the locks fails on a read for enforcement | Temporary error |
| A read names one unknown key | The known values, and the name of the unknown one |
| A page that only shows settings while the provider fails | The page says that the value could not be read |

## Acceptance criteria

- [ ] `git grep` finds no place that turns a failed read into empty rules. The report lists each caller and its choice.
- [ ] The comment "fail open" is gone.
- [ ] Each fault of the table is repaired, or the report says why not.

## Verification

The tests of `preferences`, `delivery.managed-delegation` and `cli/src/daemon/delegations.test.ts`, and the typecheck of `apps/api`, `sdk`, `cli` and `mcp`.
