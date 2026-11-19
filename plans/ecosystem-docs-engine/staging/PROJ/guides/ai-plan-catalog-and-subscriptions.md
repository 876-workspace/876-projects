---
title: Manage AI plans and account subscriptions
summary: Create, batch-import, rename, retire, and query provider AI plans and record actual account subscriptions with immutable history.
layer: guides
kind: how-to
sources:
  - sdk/src/plan-catalog.ts
  - apps/api/src/modules/delivery/delivery.plan-catalog-service.ts
  - apps/api/src/modules/delivery/delivery.subscriptions-service.ts
replaces:
  - /root/projects/876-projects/docs/architecture/ai-plan-catalog.md
  - /root/projects/876-projects/docs/projects/fleet/plans-and-subscriptions.md
---

# Manage AI plans and account subscriptions

AI provider plans (`AiPlan`) are tenant-scoped data rather than hard-coded enums. Adding a tier, recording a price change, or tracking a renamed tier requires no code release. Account subscriptions (`Subscription`) separately record what an organization pays on each account, with an immutable history log.

## Before you begin

- Enable the **Delivery** module for your organization.
- Hold a platform-scoped service credential with `projects.platform.manage`.
- Remember that what an account live-reports about its quota windows always takes precedence over static plan bucket metadata.

## Steps

{% steps variant="numbered" %}
{% step title="Create or update a provider plan" scope="api" expanded=true %}
Upsert a plan matched by `(providerKey, key)`. When `key` is omitted, the API derives a lowercase slug from `name`. Omitted fields stay untouched, passing `null` clears a nullable field, and `aliases` are additive only. Use `modelDeveloperKey` when the model maker differs from the access seller (for example DeepSeek served through OpenRouter).

{% code-tabs syncKey="codeLanguage" %}
{% code language="bash" title="cURL" %}
```bash
curl -sS -X POST \
  "$PROJECTS_BASE_URL/v1/organizations/$ORG_ID/delivery/ai-plans" \
  -H "Content-Type: application/json" \
  -H "x-876-service-token: <PROJECTS_SERVICE_TOKEN>" \
  -d '{
    "providerKey": "anthropic",
    "key": "max",
    "name": "Max",
    "aliases": ["Claude Max", "Max 5x"],
    "kind": "consumer",
    "status": "active",
    "prices": [
      { "amount": "100", "currency": "USD", "period": "month", "billing": "monthly", "basis": "plan", "label": "5x usage" }
    ],
    "buckets": [
      { "key": "seven_day_opus", "kind": "rolling", "unit": "percent", "windowMinutes": 10080, "scope": "model" }
    ],
    "trainsOnInputsByDefault": false,
    "optOutAvailable": null,
    "zeroRetentionAvailable": false
  }'
```
{% /code %}
{% code language="ts" title="Node SDK" %}
```ts
const { data } = await client.delivery.aiPlans.upsert('org_123', {
  providerKey: 'openrouter',
  modelDeveloperKey: 'deepseek',
  key: 'deepseek-payg',
  name: 'DeepSeek via OpenRouter',
  kind: 'api',
  prices: [
    { amount: '0', currency: 'USD', period: 'month', billing: 'usage', basis: 'plan' },
  ],
  buckets: [],
  trainsOnInputsByDefault: false,
  zeroRetentionAvailable: true,
})
```
{% /code %}
{% /code-tabs %}
{% /step %}

{% step title="Batch-import up to 200 plans atomically" scope="api" expanded=false %}
Use the batch import endpoint to sync a full catalog snapshot of 1 to 200 plans in one database transaction. If any row fails validation or references an unknown predecessor key, the entire batch rolls back. Unchanged plans report `outcome: "unchanged"` without rewriting.

{% code language="ts" title="Batch import via SDK" %}
```ts
await client.delivery.aiPlans.import('org_123', {
  plans: [
    { providerKey: 'openai', key: 'plus', name: 'ChatGPT Plus', kind: 'consumer' },
    { providerKey: 'openai', key: 'pro', name: 'ChatGPT Pro', kind: 'consumer' },
  ],
})
```
{% /code %}
{% /step %}

{% step title="Record a plan rename or retirement" scope="api" expanded=true %}
Never overwrite an existing plan's `key` when a provider renames a tier — historical subscriptions stay attached to the predecessor row. Instead, upsert a new row referencing the predecessor's key in `supersedesKey`.

In one transaction, the API links `supersedesPlanId` and copies the predecessor's name and aliases onto the successor row. When the successor is `active` and the predecessor was `active` or `draft`, the API also marks the predecessor `renamed` and stamps `effectiveTo`. A `draft` successor links and copies aliases without marking the predecessor `renamed`. To retire a plan without a successor, upsert with `status: "retired"` (which stamps `effectiveTo` if unset).
{% /step %}

{% step title="Create, update, or cancel an Account subscription" scope="api" expanded=true %}
Look up the target `accountRef` and `planId`, then create the subscription (starting at revision `1`). Subscriptions cannot be deleted via the API — cancel by setting `cancelledAt` (and `renew: false`). Every mutating change appends an immutable snapshot row to subscription history; no-op updates (including trailing zero differences such as `"100.0000"` vs `"100"`) write nothing.

{% code language="ts" title="Create and cancel a subscription" %}
```ts
const created = await client.delivery.subscriptions.create('org_123', {
  accountRef: 'acct_01example',
  planId: 'aiplan_123',
  priceAmount: '100',
  currency: 'USD',
  period: 'month',
  startedAt: 1762000000,
  renewsAt: 1764592000,
  renew: true,
  notes: 'Engineering seat',
})

await client.delivery.subscriptions.update('org_123', created.data.id, {
  cancelledAt: 1764500000,
  renew: false,
  notes: 'Moved to API billing',
})
```
{% /code %}

{% callout type="note" title="Subscription updates do not overwrite Account fields" %}
Creating or updating a `Subscription` does not alter `Account` display fields or data-treatment flags (`trainsOnInputs`, `zeroRetention`). If you need execution-policy data-treatment checks updated immediately, update the `Account` record directly as well.
{% /callout %}
{% /step %}
{% /steps %}

## What happens next

Querying plans with the `name` filter searches both current names and normalized aliases case-insensitively, so historical tier names resolve directly to the active successor. Retrieving a subscription returns its full append-only revision history ordered ascending by revision.

## When something goes wrong

| Problem | Cause | Fix |
| --- | --- | --- |
| `404 projects/ai-plan-not-found` | Referenced `planId` or `supersedesKey` does not exist in the organization | List or upsert the plan first and pass its `aiplan_...` ID |
| `404 projects/account-not-found` | Referenced `accountRef` does not exist in the organization | List existing accounts and verify `accountRef` |
| `409 projects/subscription-conflict` | Another write incremented the subscription's `revision` concurrently | Re-read the subscription and retry the update |
| Batch import rolls back completely | One or more plans in the 1–200 batch failed schema validation or named a missing `supersedesKey` | Fix the failing item(s) and re-submit the batch |

## See also

- AI plans and subscriptions API reference (endpoint contracts, field limits, and error codes).

{% under-the-hood title="Under the hood" targetEntity="module:apps/api/delivery" %}
Schemas live in `sdk/src/plan-catalog.ts`; API implementation lives in `apps/api/src/modules/delivery/delivery.plan-catalog-*.ts` and `delivery.subscriptions-*.ts`. Subscription history rows sit in `projects_subscription_history` protected by a PostgreSQL trigger blocking updates, and `Subscription.planId` enforces `onDelete: Restrict` against `AiPlan.id`.

{% source path="sdk/src/plan-catalog.ts" symbol="aiPlanSchema" role="owner" /%}
{% source path="apps/api/src/modules/delivery/delivery.plan-catalog-service.ts" role="owner" /%}
{% source path="apps/api/src/modules/delivery/delivery.subscriptions-service.ts" role="owner" /%}
{% /under-the-hood %}
