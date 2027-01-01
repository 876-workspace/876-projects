# Rules of a launch without an answer

Issues: PROJ-1624, PROJ-1625. Report: `reports/15-rules-of-a-launch-without-an-answer.md`. Follow D02.

## Objective

A rule about models also holds when the catalog or Projects does not answer.

Phase 4 must be in your branch.

## Scope

- `sdk/src/delegation-policy.ts`
- `cli/src/model-catalog.ts`, `cli/src/daemon/launch-target.ts`, `cli/src/daemon/delegations.ts`, `cli/src/daemon/launch-recipe.ts`
- `cli/src/daemon/run-command.ts` (`offline`) and `cli/src/daemon/offline-launch.ts`
- `apps/api/src/modules/delivery/delivery.managed-delegation-service.ts` and `delivery.notice-service.ts`, only the call of the check

## Faults to repair

| Issue | Fault | Where | What is wrong | Wanted |
| --- | --- | --- | --- | --- |
| PROJ-1624 | Denied model family allowed when the catalog cannot name the family | `sdk/src/delegation-policy.ts:36`, `selectorMatches` | An unknown family matches no rule, so a denied family passes. | Unknown is an answer of its own, and the launch is refused as temporary. |
| PROJ-1625 | Launch without any model rules while Projects cannot be reached | `run-command.ts`, `offline()`; `offline-launch.ts` | The launch gets no rules, and nothing says so. | The last rules this machine has read, else a refusal. |

Confirm each one in the code first.

## Target design

1. `checkModelPolicy` gets a third answer, `family-unknown`. It is given when a rule names a family, the rest of that rule fits the model, and the family is not known. A rule that names the model itself decides first. A list of allowed models that names the exact model is a yes. Without a rule about families nothing changes.
2. Tell "the catalog has no family for this model" from "the lookup failed". A model that the catalog knows without a family gets a refusal that says so and names the rule. A failed lookup is tried again like the settings in Phase 4, then refused as temporary.
3. A name with an effort suffix is looked up by the name without it, in one place, for the daemon and the recipe path.
4. Each successful read of the rules is kept on the machine, for each organization and Project, with its time, in a file that only its owner may read. An offline launch uses it when it is at most 7 days old, checks the model and the size of the Brief by it, and says in the warning how old the rules are. Without a usable file it is refused, and the message says why. A broken file counts as none.
5. The kept families of models serve an offline launch in the same way.

## Tests to write

| Case | Expected |
| --- | --- |
| Denied family, lookup fails | Refused as temporary |
| Denied family, the catalog knows the model without a family | Refused, the rule is named |
| The exact model is allowed, its family unknown | Starts |
| No rule about a family, lookup fails | Starts |
| A name with an effort suffix of a denied family | Refused |
| Offline, rules of yesterday deny the model | Refused |
| Offline, rules of yesterday allow it | Starts, the warning names the age |
| Offline, no file, a broken file, a file of 8 days, a file of another organization | Refused |

## Acceptance criteria

- [ ] No caller of `checkModelPolicy` treats an unknown family as a yes. The report lists each caller.
- [ ] An offline launch that was possible with known rules is still possible.

## Verification

The tests of the changed files in `sdk`, `cli` and `apps/api`, and the typecheck of `sdk`, `cli`, `mcp` and `apps/api`.
