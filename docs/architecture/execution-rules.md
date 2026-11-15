# Execution rules

A project can say which providers, data treatments and harness families may work on which paths or data levels, and which reviewer must check the result. The rules are checked before a worker gets a Brief and again when its work is accepted.

Rules live on the project's development policy (`executionRules`, set with `development_policy_update`). The rules, their evaluation and every decision belong to `apps/api/src/modules/delivery`; the MCP server, the CLI daemon and the SDK only ask.

## Rule shape

```json
{
  "match": {
    "paths": ["apps/api/src/billing/**"],
    "dataLevels": ["restricted"],
    "labels": ["security"],
    "issueTypes": ["bug"]
  },
  "require": {
    "providers": { "allow": ["anthropic", "openai"], "deny": ["deepseek"] },
    "dataTreatment": { "noTrainingOnInputs": true, "zeroRetention": true },
    "harnessFamilies": ["claude", "codex"],
    "reviewer": { "modelFamilies": ["claude-opus*"], "independent": true }
  },
  "reason": "Billing code stays with providers that do not train on inputs."
}
```

- `match` fields combine with AND; an omitted field matches everything. `paths` are globs (`*`, `**`, `?`); a plain path covers everything beneath it. Before a delegation the Brief's scope globs are compared with the rule's globs and a possible overlap matches. At acceptance the paths the worker changed are matched exactly.
- `dataLevels` are `public`, `internal`, `confidential` and `restricted`. A Brief carries an optional `dataLevel` (`briefs_create`, `briefs_update`, `delegate`); it cannot change once an Execution has started on the Brief. A Brief without a level never matches a `dataLevels` rule.
- `reason` is required. It is shown with the refusal and recorded with the decision.
- Rules are evaluated in order and every matching rule applies, so the strictest requirement wins. A rule cannot relax another.

## What a requirement checks

- **Providers.** Every provider the inputs pass through must be allowed: the model's developer, its serving provider, any gateway and the Account's provider. A provider on `deny`, or outside `allow`, refuses the route. A route whose provider is not known is refused when `allow` is set.
- **Data treatment.** `noTrainingOnInputs` needs the Account to be known not to train on its inputs; `zeroRetention` needs it to be known to keep no copy. Unknown counts as not satisfied.
- **Harness families.** The worker's harness (`claude`, `codex`, `opencode`, ...) must be listed.
- **Reviewer.** Acceptance needs an independent reviewer (below).

### Account data treatment

An Account has `trainsOnInputs` and `zeroRetention`, each `true`, `false` or unset. Only the Account's owner sets them (`PATCH /delivery/accounts/:accountRef` with `actorUserId`); a daemon's account upsert never changes them. When `trainsOnInputs` is unset the plan's default applies if a plan source states one (`PlanDataTreatmentSource` in `delivery.plan-data-treatment.ts`); until plan records exist every default is unknown. A flag set on the Account always wins over the plan.

## When rules are checked

1. **`delegate`, before the Brief is released.** When the request names a model, its providers are checked against every rule the Brief's scope and data level match. A refusal returns `projects/execution-policy-refused` naming the rule number and reason, and nothing is created: no Brief is issued, no Execution or runtime binding is written, and no worker starts. The Account is not chosen yet, so data treatment waits for the next step.
2. **The machine, before launch.** The daemon asks `POST /delivery/executions/:executionId/policy-eligibility` about every candidate profile and the Account it would use. Candidates a rule refuses never reach the usage step, so a refusal names the rule and never a quota. When no candidate is allowed the launch fails with `policy-refused` and the Execution records `startup_failed`. If the check cannot be answered, nothing launches.
3. **Acceptance.** `POST /delivery/executions/:executionId/accept` re-evaluates the paths the worker changed against the worker that produced them (its model providers, harness and the Account it ran on). A violation blocks acceptance, and so does a matching rule that lists a reviewer, unless the acceptance comes from an Execution (`acceptedByExecutionId`) that is independent and whose model family is listed by every matching reviewer requirement. Independent means a different Execution than the worker and not one the worker started. A violation with no listed reviewer blocks acceptance outright: run the work again on an eligible worker, or change the rules.

Rules that cannot be read (the stored value fails validation) refuse everything until they are rewritten.

## Records

Each decision is a delivery event on the Run or Execution: `execution-policy.allowed` or `execution-policy.refused`, with the phase (`delegation` or `acceptance`), the matching rule positions, each violation (rule, requirement, reason), the required reviewers, the providers and harness checked, and the treatment used. A check that matches no rule records nothing.

## Limits

- A route with no named model is checked on the machine, not at `delegate`.
- Rules do not read an Execution's file contents; paths come from the Brief scope and the recorded change.
- Executions not started through the daemon have no recorded Account, so a data-treatment rule treats their treatment as unknown.
