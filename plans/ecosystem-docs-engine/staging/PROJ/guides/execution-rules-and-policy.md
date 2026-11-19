---
title: Configure project execution rules and data-treatment policy
summary: Restrict which AI providers, account data-treatment commitments, harness families, and independent reviewers may work on sensitive paths or Briefs.
layer: guides
kind: how-to
sources:
  - sdk/src/execution-policy.ts
  - apps/api/src/modules/delivery/delivery.execution-policy-service.ts
  - apps/api/src/modules/delivery/delivery.plan-data-treatment.ts
  - cli/src/daemon/preflight.ts
replaces:
  - /root/projects/876-projects/docs/architecture/execution-rules.md
  - /root/projects/876-projects/docs/projects/fleet/execution-policy.md
---

# Configure project execution rules and data-treatment policy

Execution rules let each project declare which AI providers, account data-treatment flags, harness families, and independent reviewers may work on matching repository paths, Brief sensitivity levels, Issue labels, or work-item types. Rules are enforced automatically before delegation, before a machine spawns a worker, and before completed work can be accepted.

## Before you begin

- Enable the **Delivery** module for your workspace.
- Hold a platform service credential (for API/SDK updates) or operator access for `eight76 policy set`.
- Identify which AI accounts handle sensitive or regulated work so each account owner can explicitly set data-treatment flags.

## Steps

{% steps variant="numbered" %}
{% step title="Set execution rules on the project's development policy" scope="api" expanded=true %}
Configure up to `100` ordered rules on the project's development policy (passing `[]` clears all rules). Every matching rule applies simultaneously so the strictest combined requirement wins — a later rule can never relax an earlier one. Each rule requires a non-empty `reason` (`1`–`500` characters) shown in refusals and audit events.

{% code-tabs syncKey="codeLanguage" %}
{% code language="json" title="Development policy body" %}
```json
{
  "executionRules": [
    {
      "match": {
        "paths": ["apps/api/src/billing/**"],
        "dataLevels": ["confidential", "restricted"]
      },
      "require": {
        "providers": {
          "allow": ["anthropic", "openai"],
          "deny": ["deepseek"]
        },
        "dataTreatment": {
          "noTrainingOnInputs": true,
          "zeroRetention": true
        },
        "harnessFamilies": ["claude", "codex"],
        "reviewer": {
          "modelFamilies": ["claude-opus*"],
          "independent": true
        }
      },
      "reason": "Billing and confidential work require approved zero-retention providers and independent Opus review."
    }
  ]
}
```
{% /code %}
{% code language="ts" title="Node SDK" %}
```ts
await client.delivery.policy.update('org_123', 'proj_123', {
  executionRules: [
    {
      match: { labels: ['security'], issueTypes: ['bug'] },
      require: {
        dataTreatment: { noTrainingOnInputs: true },
        reviewer: { modelFamilies: ['gpt-5*'], independent: true },
      },
      reason: 'Security bug fixes require no-training accounts and independent review.',
    },
  ],
})
```
{% /code %}
{% /code-tabs %}

From the CLI, run `eight76 policy set <project> --yes --execution-rules '<JSON array>'`, passing only the array that sits under `executionRules` above.

Matching rules combine `match` conditions with `AND` (omitted fields match everything): `paths` (up to 100 globs), `dataLevels` (`public`, `internal`, `confidential`, `restricted`), `labels` (up to 50, case-insensitive), and `issueTypes` (up to 50, case-insensitive).
{% /step %}

{% step title="Mark Brief sensitivity with dataLevel before starting work" scope="api" expanded=true %}
Pass `dataLevel` (`public`, `internal`, `confidential`, or `restricted`) when creating or updating a Brief or starting a delegation. A Brief without a `dataLevel` never matches a `dataLevels` rule. Once an Execution starts on the Brief, `dataLevel` locks alongside scope paths and body text — trying to change it returns `projects/brief-immutable`.
{% /step %}

{% step title="Set Account trainsOnInputs and zeroRetention flags as owner" scope="api" expanded=true %}
Daemon account syncing never writes data-treatment flags. Only the Account's owner (or an operator when the Account has no owner) sets `trainsOnInputs` and `zeroRetention` explicitly via the Account update endpoint:

{% code-tabs syncKey="codeLanguage" %}
{% code language="bash" title="cURL" %}
```bash
curl -sS -X PATCH \
  "$PROJECTS_BASE_URL/v1/organizations/$ORG_ID/delivery/accounts/$ACCOUNT_REF" \
  -H "Content-Type: application/json" \
  -H "x-876-service-token: <PROJECTS_SERVICE_TOKEN>" \
  -d '{
    "actorUserId": "user_owner_1",
    "trainsOnInputs": false,
    "zeroRetention": true
  }'
```
{% /code %}
{% code language="ts" title="Node SDK" %}
```ts
await client.delivery.accounts.update('org_123', accountRef, {
  actorUserId: 'user_owner_1',
  trainsOnInputs: false,
  zeroRetention: true,
})
```
{% /code %}
{% /code-tabs %}

{% callout type="caution" title="Unknown flags fail closed" %}
Leaving `trainsOnInputs` or `zeroRetention` unset (`null`) counts as unknown and fails any rule requiring `noTrainingOnInputs: true` or `zeroRetention: true`. Set both flags explicitly on every Account authorized for confidential or restricted work.
{% /callout %}
{% /step %}
{% /steps %}

## What happens next

1. **Before Brief creation (`delegate.start`):** When a target model is named, providers and harness families are checked immediately; violations return `projects/execution-policy-refused` without creating a Brief or Execution.
2. **Before worker launch (machine preflight):** Disallowed launch profiles are eliminated before quota checks run, so policy denials always report the rule and reason instead of a quota message.
3. **At acceptance:** Concrete changed files are re-evaluated against the worker's actual model providers, harness, and bound account, plus any required independent reviewer sign-off.

## When something goes wrong

| Problem | Cause | Fix |
| --- | --- | --- |
| `403 projects/execution-policy-refused` on delegation or startup | Route violates a matching rule's provider allow/deny list, harness family, or data-treatment requirement | Pick an allowed profile/account or verify the Account's `trainsOnInputs` and `zeroRetention` flags |
| `403 projects/execution-policy-acceptance-blocked` on accept | Worker changed restricted paths on an ineligible route, or a matching rule requires an independent reviewer from an allowed model family | Have an independent reviewer Execution from a matching model family accept the work, or re-run the Brief on an eligible route |
| `403 projects/forbidden` updating Account flags | `actorUserId` does not match the Account's `ownerUserId` | Run the update as the Account owner |
| Unmanaged session fails data-treatment acceptance | Sessions started outside the daemon have no bound `accountRef`, so data treatment evaluates as unknown | Run sensitive work through managed delegation on a configured Account |

## See also

- Execution rules evaluation engine (exact three-gate enforcement contract, violation codes, and audit events).

{% under-the-hood title="Under the hood" targetEntity="module:apps/api/delivery" %}
Rule schemas live in `sdk/src/execution-policy.ts`; evaluation and service wiring live in `apps/api/src/modules/delivery/delivery.execution-policy.ts`, `delivery.execution-policy-service.ts`, and `delivery.plan-data-treatment.ts`; daemon preflight integration runs in `cli/src/daemon/preflight.ts` and `cli/src/daemon/eligibility.ts`.

{% source path="sdk/src/execution-policy.ts" role="owner" /%}
{% source path="apps/api/src/modules/delivery/delivery.execution-policy-service.ts" role="enforcer" /%}
{% source path="cli/src/daemon/preflight.ts" role="caller" /%}
{% /under-the-hood %}
