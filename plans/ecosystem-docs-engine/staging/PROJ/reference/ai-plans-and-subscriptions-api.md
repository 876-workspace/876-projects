---
title: Manage AI plans and subscriptions
summary: Upsert, batch-import, and query provider AI plans and maintain append-only Account Subscription history.
layer: reference
kind: endpoint
sources:
  - sdk/src/plan-catalog.ts
  - apps/api/src/modules/delivery/delivery.plan-catalog-controller.ts
  - apps/api/src/modules/delivery/delivery.plan-catalog-service.ts
  - apps/api/src/modules/delivery/delivery.subscriptions-service.ts
  - apps/api/src/modules/delivery/delivery.routes.ts
replaces:
  - /root/projects/876-projects/docs/architecture/ai-plan-catalog.md
  - /root/projects/876-projects/docs/projects/fleet/plans-and-subscriptions.md
---

# Manage AI plans and subscriptions

All AI plan catalog and subscription endpoints mount under `/v1/organizations/:organizationId/delivery`, require the `delivery` module, and authenticate with a platform service token (`projects.platform.manage`) in `x-876-service-token`.

## Upsert an AI plan

{% endpoint method="POST" path="/v1/organizations/:organizationId/delivery/ai-plans" auth="Service token with projects.platform.manage" dataScope="Target organization (requires delivery module)" %}
Creates or updates one `AiPlan` matched by `(providerKey, key)`. Omitted fields remain unchanged; `null` clears nullable fields; aliases are additive only.

{% attribute name="providerKey" type="string" required=true in="body" %}
Access seller key (1–100 characters), matching `Account.providerKey`.
{% /attribute %}

{% attribute name="key" type="string" required=false in="body" %}
Lowercase slug (`^[a-z0-9][a-z0-9._-]*$`, 1–120 characters). Derived from `name` when omitted.
{% /attribute %}

{% attribute name="name" type="string" required=true in="body" %}
Human-readable plan display name.
{% /attribute %}

{% attribute name="kind" type="enum" required=true in="body" %}
Plan commercial model.

  {% enum-value value="consumer" %}Individual consumer subscription tier.{% /enum-value %}
  {% enum-value value="coding" %}Dedicated coding plan.{% /enum-value %}
  {% enum-value value="bundled" %}Bundled suite tier.{% /enum-value %}
  {% enum-value value="api" %}Pay-as-you-go API billing.{% /enum-value %}
  {% enum-value value="credits" %}Prepaid credits tier.{% /enum-value %}
  {% enum-value value="organization" %}Team or enterprise organization plan.{% /enum-value %}
{% /attribute %}

{% attribute name="status" type="enum" required=false in="body" default="active" %}
Lifecycle state of the plan row.

  {% enum-value value="draft" %}Unconfirmed draft row.{% /enum-value %}
  {% enum-value value="active" default=true %}Active catalog plan.{% /enum-value %}
  {% enum-value value="renamed" %}Superseded by a newer row.{% /enum-value %}
  {% enum-value value="retired" %}Discontinued; stamps `effectiveTo` when unset.{% /enum-value %}
{% /attribute %}

{% attribute name="modelDeveloperKey" type="string" required=false nullable=true in="body" secondary=true %}
Model creator key when different from `providerKey`.
{% /attribute %}

{% attribute name="prices" type="PlanPrice[]" required=false in="body" secondary=true %}
Up to 30 list prices (`amount` decimal string matching `^\d{1,14}(\.\d{1,4})?$`, 3-letter uppercase ISO `currency`, `period`: `day|week|month|year`, `billing`: `monthly|annual|usage`, `basis`: `plan|seat`, optional `label`).
{% /attribute %}

{% attribute name="buckets" type="PlanBucket[]" required=false in="body" secondary=true %}
Up to 60 quota buckets with unique `key` per plan (open strings `key`, `kind`, `unit`, `scope`; optional `windowMinutes > 0`, `poolKey`, `notes`).
{% /attribute %}

{% attribute name="aliases" type="string[]" required=false in="body" secondary=true %}
Up to 30 additive alternative names resolving to this plan.
{% /attribute %}

{% attribute name="supersedesKey" type="string" required=false in="body" secondary=true %}
Predecessor plan key within the same `providerKey` for transactional renames.
{% /attribute %}

{% attribute name="trainsOnInputsByDefault" type="boolean" required=false nullable=true in="body" secondary=true %}
Whether the provider trains on inputs by default (`null` means unknown).
{% /attribute %}

{% attribute name="optOutAvailable" type="boolean" required=false nullable=true in="body" secondary=true %}
Whether training opt-out is available (`null` means unknown).
{% /attribute %}

{% attribute name="zeroRetentionAvailable" type="boolean" required=false nullable=true in="body" secondary=true %}
Whether zero data retention is available (`null` means unknown).
{% /attribute %}

{% returns status=200 type="AiPlanResult" %}
Returns `{ outcome: "created" | "updated" | "unchanged", plan }`.
{% /returns %}

{% code-tabs syncKey="codeLanguage" %}
{% code language="curl" title="Upsert AI plan" kind="request" panel="aside" %}
```bash
curl -X POST "https://api.876.example/v1/organizations/org_123/delivery/ai-plans" \
  -H "x-876-service-token: <YOUR_SERVICE_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"providerKey":"anthropic","key":"max","name":"Max","kind":"consumer","status":"active"}'
```
{% /code %}
{% code language="ts" title="Node SDK" kind="request" panel="aside" %}
```ts
const result = await client.delivery.aiPlans.upsert('org_123', {
  providerKey: 'anthropic',
  key: 'max',
  name: 'Max',
  kind: 'consumer',
  status: 'active',
})
```
{% /code %}
{% code language="json" title="200 Response" kind="response" panel="aside" %}
```json
{
  "data": {
    "outcome": "created",
    "plan": {
      "id": "aiplan_01example",
      "providerKey": "anthropic",
      "key": "max",
      "name": "Max",
      "kind": "consumer",
      "status": "active"
    }
  },
  "error": null
}
```
{% /code %}
{% /code-tabs %}
{% /endpoint %}

## Batch-import AI plans

{% endpoint method="POST" path="/v1/organizations/:organizationId/delivery/ai-plans/import" auth="Service token with projects.platform.manage" dataScope="Target organization (requires delivery module)" %}
Applies 1 to 200 plan upserts atomically in a single transaction; any failure rolls back the entire batch.

{% attribute name="plans" type="UpsertAiPlanInput[]" required=true in="body" %}
Array of 1 to 200 plan objects following the single-upsert schema.
{% /attribute %}

{% returns status=200 type="ImportAiPlansResult" %}
Returns per-plan outcomes (`created`, `updated`, or `unchanged`).
{% /returns %}
{% /endpoint %}

## List and retrieve AI plans

{% endpoint method="GET" path="/v1/organizations/:organizationId/delivery/ai-plans" auth="Service token with projects.platform.manage" dataScope="Target organization (requires delivery module)" %}
Lists plans filtered by provider, kind, status, or case-insensitive name/alias match. Retrieve one plan by ID at `GET /v1/organizations/:organizationId/delivery/ai-plans/:planId`.

{% attribute name="providerKey" type="string" required=false in="query" %}
Filter by seller provider key.
{% /attribute %}

{% attribute name="kind" type="string" required=false in="query" %}
Filter by plan kind (`consumer`, `coding`, `bundled`, `api`, `credits`, or `organization`).
{% /attribute %}

{% attribute name="status" type="string" required=false in="query" %}
Filter by lifecycle status (`draft`, `active`, `renamed`, or `retired`).
{% /attribute %}

{% attribute name="name" type="string" required=false in="query" %}
Case-insensitive match against plan `name` or any normalized alias.
{% /attribute %}

{% returns status=200 type="AiPlanList" %}
Returns matching `AiPlan` objects.
{% /returns %}
{% /endpoint %}

## Create a subscription

{% endpoint method="POST" path="/v1/organizations/:organizationId/delivery/subscriptions" auth="Service token with projects.platform.manage" dataScope="Target organization (requires delivery module)" %}
Links an existing Account (`accountRef`) to an existing catalog plan (`planId`) at revision `1` and writes the initial `created` snapshot to subscription history.

{% attribute name="accountRef" type="string" required=true in="body" %}
Existing organization Account reference. Immutable after creation.
{% /attribute %}

{% attribute name="planId" type="string" required=true in="body" %}
Existing `AiPlan.id` (`aiplan_...`). Protected by restricted foreign key.
{% /attribute %}

{% attribute name="priceAmount" type="string" required=true in="body" %}
Decimal string of the price actually paid. Trailing zeros are normalized.
{% /attribute %}

{% attribute name="currency" type="string" required=true in="body" %}
3-letter uppercase ISO currency code.
{% /attribute %}

{% attribute name="period" type="enum" required=true in="body" %}
Billing period (`day`, `week`, `month`, or `year`).
{% /attribute %}

{% attribute name="startedAt" type="integer" required=true in="body" %}
Unix timestamp (seconds) when the subscription began. Immutable after creation.
{% /attribute %}

{% attribute name="renewsAt" type="integer" required=false nullable=true in="body" %}
Unix timestamp (seconds) of the next renewal date.
{% /attribute %}

{% attribute name="renew" type="boolean" required=false default=true in="body" %}
Whether the subscription is set to auto-renew.
{% /attribute %}

{% attribute name="notes" type="string" required=false nullable=true in="body" %}
Optional operator notes.
{% /attribute %}

{% returns status=200 type="AccountSubscription" %}
Returns the created subscription at `revision: 1`.
{% /returns %}

{% code-tabs syncKey="codeLanguage" %}
{% code language="curl" title="Create subscription" kind="request" panel="aside" %}
```bash
curl -X POST "https://api.876.example/v1/organizations/org_123/delivery/subscriptions" \
  -H "x-876-service-token: <YOUR_SERVICE_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"accountRef":"acct_01example","planId":"aiplan_01example","priceAmount":"100","currency":"USD","period":"month","startedAt":1762000000}'
```
{% /code %}
{% code language="json" title="200 Response" kind="response" panel="aside" %}
```json
{
  "data": {
    "id": "asub_01example",
    "accountRef": "acct_01example",
    "planId": "aiplan_01example",
    "priceAmount": "100",
    "currency": "USD",
    "period": "month",
    "renew": true,
    "revision": 1
  },
  "error": null
}
```
{% /code %}
{% /code-tabs %}
{% /endpoint %}

## Update or cancel a subscription

{% endpoint method="PATCH" path="/v1/organizations/:organizationId/delivery/subscriptions/:subscriptionId" auth="Service token with projects.platform.manage" dataScope="Target organization (requires delivery module)" %}
Updates at least one mutable subscription field (`planId`, `priceAmount`, `currency`, `period`, `renewsAt`, `renew`, `cancelledAt`, `notes`) and appends an immutable `updated` or `cancelled` history row. No-op edits write nothing. Subscriptions cannot be deleted; list subscriptions at `GET .../delivery/subscriptions` (filtering by `accountRef`, `planId`, `state`: `active|cancelled`) and inspect history at `GET .../delivery/subscriptions/:subscriptionId`.

{% attribute name="cancelledAt" type="integer" required=false nullable=true in="body" %}
Unix timestamp marking cancellation (records `changeKind: "cancelled"` when set on an active subscription).
{% /attribute %}

{% returns status=200 type="AccountSubscription" %}
Returns the updated subscription with incremented `revision`.
{% /returns %}
{% /endpoint %}

## Errors

{% errors title="AI plans and subscriptions errors" searchable=true %}
{% error code="projects/ai-plan-not-found" status=404 retryable=false %}
Specified `planId` or `supersedesKey` does not exist in the organization.
{% /error %}
{% error code="projects/account-not-found" status=404 retryable=false %}
Specified `accountRef` does not exist in the organization.
{% /error %}
{% error code="projects/subscription-not-found" status=404 retryable=false %}
Specified `subscriptionId` does not exist in the organization.
{% /error %}
{% error code="projects/subscription-conflict" status=409 retryable=true %}
Concurrent modification changed the subscription revision before this write committed; re-fetch and retry.
{% /error %}
{% /errors %}

{% under-the-hood title="Under the hood" targetEntity="module:apps/api/delivery" %}
Zod schemas live in `sdk/src/plan-catalog.ts`; services and repositories live in `apps/api/src/modules/delivery/delivery.plan-catalog-*.ts` and `delivery.subscriptions-*.ts`. SDK methods expose `client.delivery.aiPlans` (`upsert`, `import`, `list`, `retrieve`) and `client.delivery.subscriptions` (`create`, `list`, `retrieve`, `update`).

{% source path="sdk/src/plan-catalog.ts" role="owner" /%}
{% source path="apps/api/src/modules/delivery/delivery.plan-catalog-controller.ts" role="owner" /%}
{% source path="apps/api/src/modules/delivery/delivery.plan-catalog-service.ts" role="owner" /%}
{% source path="apps/api/src/modules/delivery/delivery.subscriptions-service.ts" role="owner" /%}
{% source path="apps/api/src/modules/delivery/delivery.routes.ts" role="owner" /%}
{% /under-the-hood %}
