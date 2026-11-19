---
title: Execution rules evaluation and enforcement contract
summary: Fail-closed rule evaluation across delegation, machine preflight, and acceptance, including provider chains, data treatment, independent reviewers, and audit events.
layer: internals
kind: business-rule
sources:
  - sdk/src/execution-policy.ts
  - apps/api/src/modules/delivery/delivery.execution-policy.ts
  - apps/api/src/modules/delivery/delivery.execution-policy-service.ts
  - apps/api/src/modules/delivery/delivery.plan-data-treatment.ts
  - cli/src/daemon/preflight.ts
  - cli/src/daemon/eligibility.ts
replaces:
  - /root/projects/876-projects/docs/architecture/execution-rules.md
  - /root/projects/876-projects/docs/projects/fleet/execution-policy.md
---

# Execution rules evaluation and enforcement contract

All execution rule parsing, evaluation, and enforcement decisions belong exclusively to `apps/api/src/modules/delivery`; the MCP server, CLI daemon, and SDK only submit inputs and obey server verdicts.

## Rule

{% rule id="delivery-execution-rules-fail-closed" name="Strictest-match fail-closed execution policy" status="specified" %}
Every execution rule matching a Brief or changed-file set applies cumulatively with no relaxation; unknown providers, unknown data-treatment flags, unreadable stored rules, or unreachable eligibility checks always fail closed before launch or acceptance.
{% source path="apps/api/src/modules/delivery/delivery.execution-policy.ts" role="enforcer" /%}
{% source path="apps/api/src/modules/delivery/delivery.execution-policy-service.ts" role="enforcer" /%}
{% /rule %}

## When it applies

Three ordered checkpoints enforce `executionRules` (stored on the project's development policy via `PATCH /v1/organizations/:organizationId/delivery/projects/:projectId/development-policy`, max 100 rules):

1. **Pre-Brief delegation (`checkDelegation` in `delegate.start`):** Runs whenever the request names `target.model`. Checks `providers` and `harnessFamilies` against glob overlap with `Brief.scopePaths`, `dataLevel`, Issue `labels`, and Issue `type`. Account is unknown here, so `dataTreatment` defers to step 2. Refusal returns `403 projects/execution-policy-refused` with zero records created.
2. **Machine preflight (`runEligibilityStep` → `POST .../delivery/executions/:executionId/policy-eligibility`):** Runs inside `cli/src/daemon/preflight.ts` after workspace checks and **strictly before** `runUsageStep` (quota). Evaluates every candidate launch profile plus its resolved `accountRef`. Disallowed candidates are dropped before quota checks; if zero candidates survive or the API check cannot be answered, the launch aborts with `startup_failed` (`policy-refused` / `projects/execution-policy-refused`).
3. **Acceptance (`checkAcceptance` in `POST .../delivery/executions/:executionId/accept`):** Re-evaluates concrete `changedPaths` against the worker's actual `modelDeveloperOrgKey`, `modelProviderKey`, `gatewayProviderKey`, `harnessKey`, and bound `ExecutionRuntimeBinding.accountRef`.

## Worked example

Suppose Rule #1 matches `paths: ["apps/api/src/billing/**"]` and `dataLevels: ["restricted"]`, requiring `providers.allow: ["anthropic"]`, `dataTreatment: { noTrainingOnInputs: true, zeroRetention: true }`, and `reviewer: { modelFamilies: ["claude-opus*"], independent: true }`.

| Checkpoint | Candidate / actor | Result | Reason / code |
| --- | --- | --- | --- |
| Delegation | `target.model = "deepseek-r1"` on `apps/api/src/billing/ledger.ts` | Refused (`403`) | `provider-not-allowed` (`projects/execution-policy-refused`); no Brief/Execution created |
| Preflight | Claude profile on Account with `trainsOnInputs: false`, `zeroRetention: null` | Dropped | `zero-retention-unknown` (dropped before quota check) |
| Preflight | Claude profile on Account with `trainsOnInputs: false`, `zeroRetention: true` | Allowed | Proceeds to usage preflight and launches |
| Acceptance | Worker self-accepts, or child spawned by worker accepts | Blocked (`403`) | Reviewer not independent (`projects/execution-policy-acceptance-blocked`) |
| Acceptance | Distinct `claude-opus-4-6` Execution (`parentExecutionId !== worker.id`) accepts | Allowed | Emits `execution-policy.allowed` on phase `acceptance` |

## Cases and outcomes

| Requirement / Condition | Exact check | Violation code (`EXECUTION_POLICY_REQUIREMENTS`) |
| --- | --- | --- |
| `providers.deny` | Any of `modelDeveloperOrgKey`, `modelProviderKey`, `gatewayProviderKey`, `Account.providerKey` is denied | `provider-denied` |
| `providers.allow` | Any provider in chain is unlisted or unknown | `provider-not-allowed` |
| `harnessFamilies` | Worker harness not in allowed list (case-insensitive) | `harness-family` |
| `dataTreatment.noTrainingOnInputs` | `Account.trainsOnInputs === true` → fails; `null` → fails unknown | `training-on-inputs` / `training-unknown` |
| `dataTreatment.zeroRetention` | `Account.zeroRetention === false` → fails; `null` → fails unknown | `zero-retention` / `zero-retention-unknown` |
| `reviewer` (acceptance) | `acceptedByExecutionId` must be a different Execution not spawned by the worker (`reviewer.parentExecutionId !== worker.id`) matching every rule's `modelFamilies` prefix | `projects/execution-policy-acceptance-blocked` |
| Corrupt stored rules | Stored `executionRules` fails schema validation | Refuses all delegation, eligibility, and acceptance checks until rewritten |

## What can go wrong

| Edge case | Behavior |
| --- | --- |
| `AiPlan` has `trainsOnInputsByDefault` set, `Account.trainsOnInputs` is `null` | `delivery.execution-policy-service.ts` wires `defaultDeps = { plans: noPlanDataTreatment }` (`delivery.plan-data-treatment.ts`), so plan defaults evaluate as unknown unless an explicit `PlanDataTreatmentSource` is injected; `zeroRetention` is always read strictly from `Account`. |
| Execution started outside daemon (no `accountRef`) | Both data-treatment flags evaluate as `null` (`training-unknown` / `zero-retention-unknown`), blocking acceptance under data-treatment rules. |
| Worker violated a rule that has no `reviewer` requirement | Acceptance is blocked outright; no reviewer override exists — work must be re-run on an eligible route or rules updated. |

## How it's built

- **Audit events:** Matching checks in `policy-eligibility` and `accept` emit `execution-policy.allowed` or `execution-policy.refused` on the Run/Execution (pre-Brief `delegate.start` emits `execution-policy.refused` on refusal; zero-match checks emit nothing). Event `metadata` stores `phase`, `candidate`, `matchedRules` (0-based rule indices), `violations`, `requiredReviewers`, `providers`, `harness`, and `treatment`.
- **Limits:** `executionRules` max `100`, `paths` max `100`, `labels` max `50`, `issueTypes` max `50`, `providers.allow`/`deny` max `100` each, `harnessFamilies` max `50`, `reason` `1`–`500` characters. Rules never inspect file contents — only `scopePaths` and recorded `changedPaths`.

{% used-by targets=["how-to:PROJ/execution-rules-and-policy", "feature:PROJ/agent-routing-and-route-health"] %}
- Delegation admission (`apps/api/src/modules/delivery/delivery.execution-policy-service.ts`).
- Daemon machine preflight (`cli/src/daemon/preflight.ts`, `cli/src/daemon/eligibility.ts`).
{% /used-by %}

{% source path="sdk/src/execution-policy.ts" role="owner" /%}
{% source path="apps/api/src/modules/delivery/delivery.execution-policy.ts" role="enforcer" /%}
{% source path="apps/api/src/modules/delivery/delivery.execution-policy-service.ts" symbol="defaultDeps" role="enforcer" /%}
{% source path="apps/api/src/modules/delivery/delivery.plan-data-treatment.ts" symbol="noPlanDataTreatment" role="owner" /%}
{% source path="cli/src/daemon/eligibility.ts" role="caller" /%}
