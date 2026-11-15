# Plan and subscription records entered by hand

Operators can create, update, rename, and retire provider plans (`AiPlan`) and record what each `Account` actually pays (`Subscription`) through the delivery REST endpoints or the `@876/projects` SDK. Every change is tenant-scoped and audited.

## Prerequisites and authentication

All plan catalog and subscription endpoints are mounted under `/v1/organizations/:organizationId/delivery` and require the `delivery` module plus a platform-scoped service token (`projects.platform.manage`) in `x-876-service-token`.

In TypeScript using `@876/projects`:

```ts
import {
  createProjectsClient,
  createProjectsServiceCredential,
} from '@876/projects'

const baseUrl = process.env.PROJECTS_BASE_URL!
const client = createProjectsClient({
  baseUrl,
  credential: createProjectsServiceCredential({
    baseUrl,
    secretKey: process.env.PROJECTS_SERVICE_SECRET_KEY!,
  }),
})
```

In `curl` examples below, `ORG_ID` is your organization ID and `PROJECTS_SERVICE_TOKEN` holds the platform service token.

## 1. Create or update a plan by hand (`AiPlan`)

Plans are uniquely keyed per organization by `(providerKey, key)`. When `key` is omitted, the API derives a lowercase slug from `name`. Passing an existing `(providerKey, key)` updates only the fields you include; omit a field to leave it unchanged, or pass `null` to clear a nullable field.

### REST example (`POST /v1/organizations/:organizationId/delivery/ai-plans`)

```bash
curl -sS -X POST \
  "$PROJECTS_BASE_URL/v1/organizations/$ORG_ID/delivery/ai-plans" \
  -H "Content-Type: application/json" \
  -H "x-876-service-token: $PROJECTS_SERVICE_TOKEN" \
  -d '{
    "providerKey": "anthropic",
    "key": "max",
    "name": "Max",
    "aliases": ["Claude Max", "Max 5x"],
    "kind": "consumer",
    "status": "active",
    "prices": [
      {
        "amount": "100",
        "currency": "USD",
        "period": "month",
        "billing": "monthly",
        "basis": "plan",
        "label": "5x usage"
      },
      {
        "amount": "200",
        "currency": "USD",
        "period": "month",
        "billing": "monthly",
        "basis": "plan",
        "label": "20x usage"
      }
    ],
    "buckets": [
      {
        "key": "seven_day_opus",
        "kind": "rolling",
        "unit": "percent",
        "windowMinutes": 10080,
        "scope": "model"
      }
    ],
    "trainsOnInputsByDefault": false,
    "optOutAvailable": null,
    "zeroRetentionAvailable": false,
    "sourceUrl": "https://example.test/pricing",
    "checkedAt": 1762640000
  }'
```

The response returns `{ "outcome": "created" | "updated" | "unchanged", "plan": { "id": "aiplan_...", ... } }`. Keep `plan.id` when linking subscriptions.

### SDK example (`client.delivery.aiPlans.upsert`)

```ts
const { data, error } = await client.delivery.aiPlans.upsert('org_123', {
  providerKey: 'openrouter',
  modelDeveloperKey: 'deepseek',
  key: 'deepseek-payg',
  name: 'DeepSeek via OpenRouter',
  kind: 'api',
  prices: [
    {
      amount: '0',
      currency: 'USD',
      period: 'month',
      billing: 'usage',
      basis: 'plan',
    },
  ],
  buckets: [],
  trainsOnInputsByDefault: false,
  zeroRetentionAvailable: true,
})
```

Validation constraints (`upsertAiPlanInputSchema`):

- `providerKey`: `1`–`100` chars, matches `Account.providerKey`; use `modelDeveloperKey` when the model maker differs from the seller.
- `key`: lowercase slug matching `^[a-z0-9][a-z0-9._-]*$` (`1`–`120` chars).
- `kind`: one of `consumer`, `coding`, `bundled`, `api`, `credits`, `organization`.
- `status`: `draft`, `active` (default on create), `renamed`, or `retired`.
- `prices` (up to `30`): `amount` is a non-negative decimal string (`^\d{1,14}(\.\d{1,4})?$`), `currency` is a 3-letter uppercase ISO code (`^[A-Z]{3}$`), `period` is `day | week | month | year`, `billing` is `monthly | annual | usage`, `basis` is `plan | seat` (defaults to `plan`).
- `buckets` (up to `60`, unique `key` per plan): open strings for `key`, `kind`, `unit`, `scope`, optional `windowMinutes` (`int > 0`), `poolKey`, `notes`.
- `aliases` (up to `30`): additive only (existing aliases are never removed by upsert).

## 2. Batch import up to 200 plans atomically

Use `/ai-plans/import` when entering or syncing a catalog snapshot. All rows (`1`–`200`) run in a single transaction—if any entry fails validation or names a missing `supersedesKey`, the entire import rolls back. Matching rows report `outcome: "unchanged"` without rewriting.

```bash
curl -sS -X POST \
  "$PROJECTS_BASE_URL/v1/organizations/$ORG_ID/delivery/ai-plans/import" \
  -H "Content-Type: application/json" \
  -H "x-876-service-token: $PROJECTS_SERVICE_TOKEN" \
  -d '{
    "plans": [
      {
        "providerKey": "openai",
        "key": "plus",
        "name": "ChatGPT Plus",
        "kind": "consumer"
      },
      {
        "providerKey": "openai",
        "key": "pro",
        "name": "ChatGPT Pro",
        "kind": "consumer"
      }
    ]
  }'
```

SDK equivalent: `await client.delivery.aiPlans.import('org_123', { plans: [...] })`.

## 3. Record a plan rename or retirement

Never overwrite an old plan's `key` when a provider renames a tier—subscriptions already bought against it stay linked to the historical row. Instead, create the new row naming the old `key` in `supersedesKey`:

```ts
await client.delivery.aiPlans.upsert('org_123', {
  providerKey: 'anthropic',
  key: 'max-plan-v2',
  name: 'Claude Max',
  kind: 'consumer',
  status: 'active',
  supersedesKey: 'max',
  effectiveFrom: 1763000000,
})
```

In one transaction, the API:

1. Sets `supersedesPlanId` on the new row to the predecessor's `id`.
2. Copies the predecessor's `name` and `aliases` onto the new row as `aliases`.
3. When the new row is `active` and the predecessor was `active` or `draft`, marks the predecessor `status: "renamed"` and sets its `effectiveTo` (if unset) to the successor's `effectiveFrom` or the current timestamp. (A `draft` successor links `supersedesPlanId` and copies aliases without marking the predecessor `renamed` yet.)

To retire an obsolete plan without a successor, upsert it with `status: "retired"` (which stamps `effectiveTo` to the current time if none is supplied and none was set).

## 4. Query plans by filter or historical alias

```bash
curl -sS -G \
  "$PROJECTS_BASE_URL/v1/organizations/$ORG_ID/delivery/ai-plans" \
  -H "x-876-service-token: $PROJECTS_SERVICE_TOKEN" \
  --data-urlencode "providerKey=anthropic" \
  --data-urlencode "name=Max 5x"
```

```ts
const list = await client.delivery.aiPlans.list('org_123', {
  providerKey: 'anthropic',
  kind: 'consumer',
  status: 'active',
  name: 'Max 5x',
})

const one = await client.delivery.aiPlans.retrieve('org_123', 'aiplan_123')
```

`name` matches case-insensitively against both `name` and normalized `aliases` (trimmed with collapsed whitespace), so searching by a predecessor's old name finds the active successor. Missing plans return `projects/ai-plan-not-found` (`404`).

## 5. Record and update Account subscriptions

A `Subscription` records what an organization actually pays on a specific `Account` (`accountRef`) for a catalog plan (`planId`, the `AiPlan.id`). First look up `accountRef` (`client.delivery.accounts.list(orgId)` or `GET .../delivery/accounts`) and `planId` (`aiPlans.list` or `aiPlans.upsert`).

### Create a subscription (`POST .../delivery/subscriptions`)

```bash
curl -sS -X POST \
  "$PROJECTS_BASE_URL/v1/organizations/$ORG_ID/delivery/subscriptions" \
  -H "Content-Type: application/json" \
  -H "x-876-service-token: $PROJECTS_SERVICE_TOKEN" \
  -d '{
    "accountRef": "'"$ACCOUNT_REF"'",
    "planId": "aiplan_123",
    "priceAmount": "100",
    "currency": "USD",
    "period": "month",
    "startedAt": 1762000000,
    "renewsAt": 1764592000,
    "renew": true,
    "notes": "Engineering seat"
  }'
```

```ts
const created = await client.delivery.subscriptions.create('org_123', {
  accountRef,
  planId: 'aiplan_123',
  priceAmount: '100',
  currency: 'USD',
  period: 'month',
  startedAt: 1762000000,
  renewsAt: 1764592000,
  renew: true,
  notes: 'Engineering seat',
})
```

This creates the subscription at `revision: 1` and inserts revision `1` (`changeKind: "created"`) into `projects_subscription_history`. Unknown `accountRef` returns `projects/account-not-found` (`404`); unknown `planId` returns `projects/ai-plan-not-found` (`404`).

### Update or cancel a subscription (`PATCH .../delivery/subscriptions/:subscriptionId`)

You can update `planId`, `priceAmount`, `currency`, `period`, `renewsAt`, `renew`, `cancelledAt`, and `notes` (`startedAt` and `accountRef` stay fixed; subscriptions cannot be deleted through the API).

```bash
curl -sS -X PATCH \
  "$PROJECTS_BASE_URL/v1/organizations/$ORG_ID/delivery/subscriptions/$SUB_ID" \
  -H "Content-Type: application/json" \
  -H "x-876-service-token: $PROJECTS_SERVICE_TOKEN" \
  -d '{
    "cancelledAt": 1764500000,
    "renew": false,
    "notes": "Downgraded to API billing"
  }'
```

```ts
await client.delivery.subscriptions.update('org_123', subId, {
  cancelledAt: 1764500000,
  renew: false,
  notes: 'Downgraded to API billing',
})
```

Update rules:

- **Idempotent no-op detection**: trailing decimal zeros in `priceAmount` are normalized (`"100.0000"` matches `"100"`), and an update that changes no stored fields writes nothing and adds no history entry.
- **Immutable history**: setting `cancelledAt` on an active subscription appends `changeKind: "cancelled"`; any other field change appends `changeKind: "updated"`. A database trigger prevents modifying history rows after insert.
- **Optimistic concurrency**: if the subscription's `revision` changes while an edit is in flight, the API returns `409` (`projects/subscription-conflict`); fetch and retry.

### List and read history

```ts
const activeSubs = await client.delivery.subscriptions.list('org_123', {
  accountRef,
  planId: 'aiplan_123',
  state: 'active', // 'active' | 'cancelled'
})

const withHistory = await client.delivery.subscriptions.retrieve(
  'org_123',
  subId
)
// withHistory.data?.history is ordered ascending by revision
```

## Notes on Account fields

- `Subscription` rows do **not** overwrite `Account.planId`, `Account.renewsAt`, `Account.renew`, or `Account.trainsOnInputs` / `Account.zeroRetention`. If you need execution-policy `dataTreatment` enforcement or `Account` display fields updated immediately, update the `Account` explicitly via `PATCH .../delivery/accounts/:accountRef` as well.
- `Account.planId` is an unconstrained string, while `Subscription.planId` is a strict foreign key to `AiPlan.id` (`onDelete: Restrict`, so a plan referenced by a subscription cannot be deleted out from under it; retire or supersede it instead).
