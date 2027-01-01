# Launches without a limit on workers

Issue: PROJ-1544. Report: `reports/01-launches-without-a-limit-on-workers.md`. Follow D01.

## Objective

876 never refuses a launch because of the number of workers an orchestrator has.

## Scope

- `sdk/src/delegation-policy.ts`, `sdk/src/preferences/catalog.ts`
- `apps/api/src/modules/delivery`, `apps/api/src/http/errors.ts`
- The readers of ended sessions named below

## Current code

- `sdk/src/preferences/catalog.ts:531` defines `delegation.maxConcurrentWorkers`: at least 1, at most 20, default 20, enforced.
- `sdk/src/delegation-policy.ts:85-133` turns it into `maxConcurrentWorkers` of `DelegationRules`.
- `delivery.managed-delegation-service.ts:755-768` refuses with `projects/delegation-limit-reached`. The same error comes at line 1089 from `OpenChildLimitReachedError`, which `delivery.repository.ts:5605-5615` throws inside the transaction.
- `openSlotWhere` and `countOpenChildren` (`delivery.repository.ts:6074-6095`) count by `TERMINAL_EXECUTION_STATUS_LIST` (`delivery.lifecycle.ts:120`). That list holds `canceled`. `agent-session.repository.ts:730` and `:744` store `cancelled`. Some readers add `'cancelled'` by hand, others forget it.

## Target design

1. The preference key, the field of `DelegationRules`, both checks, `maxOpenChildren`, `OpenChildLimitReachedError`, `openSlotWhere`, `countOpenChildren` and the error `projects/delegation-limit-reached` are gone, with their tests and every mention in tool help and guidance text in this repository.
2. A stored preference with the removed key does no harm: settings pages, `delegationRulesFromPreferences` and the resolver skip a key they do not know. Prove it with one test. If the resolver throws today, repair that.
3. `TERMINAL_EXECUTION_STATUS_LIST` holds both spellings, and `isTerminalExecutionStatus` uses the list alone. Remove each `, 'cancelled'` that was added by hand: `agent-session.repository.ts:273` and `:317`, `agent-session.takeover.ts:97`, `agent-session.tree-repository.ts:677`, `delivery.status-cascade.ts:595`. Also give the private set in `delivery.plan-import.ts:56` the shared list if the meaning is the same; its own list is shorter, so check what an import does with a killed or interrupted session first.
4. In `live-record.repository.ts:131` and `live-record.mapper.ts:85` a canceled session must stay `finished` and not become `failed`. Check the order of the conditions after step 3.
5. Unchanged: the limit on depth (`delegation.maxDepth`), the rules for models and Brief sizes, and everything in `cli/src/daemon` that holds a launch for memory or for the slots of a machine. `cli/src/daemon/index.ts:189` is such a slot rule of a machine, not this limit.

## Steps

1. Search the whole repository for the key, the field and the error, also in `src`, `mcp`, `cli`, tests and seeds.
2. Do step 3 of the target design as its own commit, before the removal.
3. Remove the limit.

## Tests to write

| Case | Expected |
| --- | --- |
| Launcher with 25 open workers launches another, against the database | Created |
| A stored value 2 for the removed key | Ignored; the launch is created |
| Session stored as `cancelled`, read by the live view | `finished` |
| Depth over `delegation.maxDepth` | Refused as before |

## Constraints

No higher number, no switch and no warning in place of the limit.

## Acceptance criteria

- [ ] `git grep -i "maxConcurrentWorkers\|delegation-limit-reached\|workers at once"` finds only the slot rule of a machine.
- [ ] No reader adds `'cancelled'` by hand.
- [ ] The four cases pass.

## Verification

The changed tests of `apps/api` and `sdk`, `pnpm test:api:delivery-db`, and the typechecks of `sdk`, `apps/api`, `mcp`, `cli` and the web app.
