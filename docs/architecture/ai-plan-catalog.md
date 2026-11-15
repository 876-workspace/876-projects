# AI plan catalog and subscriptions

Provider plans are data with a lifecycle, not code. A new tier or a renamed plan is a row. Accounts carry subscriptions that record what is actually paid, with history. Everything is scoped to the tenant and lives in the delivery module (`apps/api/src/modules/delivery/delivery.plan-catalog-*.ts`, `delivery.subscriptions-*.ts`).

## Plans

An `AiPlan` is identified by `(providerKey, key)`. `providerKey` is the seller of access and matches `Account.providerKey`; `modelDeveloperKey` names the maker of the models when it differs (a DeepSeek model sold through OpenRouter is OpenRouter usage).

| Field                                                                  | Meaning                                                                                                                                                                                |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `kind`                                                                 | `consumer`, `coding`, `bundled`, `api`, `credits` or `organization`.                                                                                                                   |
| `status`                                                               | `draft` (not yet confirmed), `active`, `renamed` (superseded by another row) or `retired`.                                                                                             |
| `prices`                                                               | List prices: `amount` (decimal string), `currency`, `period` (`day`, `week`, `month`, `year`), `billing` (`monthly`, `annual`, `usage`), `basis` (`plan` or `seat`), optional `label`. |
| `buckets`                                                              | Quota buckets as data: `key`, `kind`, `unit`, `windowMinutes`, `scope`, `poolKey`, `notes`. Every name is an open string.                                                              |
| `trainsOnInputsByDefault`, `optOutAvailable`, `zeroRetentionAvailable` | Data treatment. `null` means unknown.                                                                                                                                                  |
| `supersedesPlanId`, `effectiveFrom`, `effectiveTo`                     | Lifecycle.                                                                                                                                                                             |
| `sourceUrl`, `checkedAt`                                               | Where the facts came from and when they were last checked.                                                                                                                             |
| `aliases`                                                              | Other names that still resolve to the plan.                                                                                                                                            |

Plan names, prices and bucket names are never in code. What an account reports about its own windows always beats what a plan lists.

### Writing plans

- `POST /v1/organizations/:organizationId/delivery/ai-plans` creates or updates one plan, matched on `(providerKey, key)`. When `key` is omitted it is derived from the name.
- `POST .../delivery/ai-plans/import` applies up to 200 plans in one transaction. Any failure rolls the whole batch back. It is idempotent: a plan that already matches is reported as `unchanged` and is not rewritten.
- Omitted fields are left alone; `null` clears a nullable field. Aliases are only added, never removed.
- Setting `status` to `retired` stamps `effectiveTo` when none is given.

Both endpoints use the same service credential as the accounts routes, so a hand-entered plan and an automated feed take the same path.

### Renames and new tiers

A rename is a new row that names its predecessor with `supersedesKey`. In one transaction the new row gets `supersedesPlanId`, the old row's name and aliases become aliases of the new row, and if the predecessor was `active` or `draft` and the successor is `active`, the old row becomes `renamed` with `effectiveTo` set to the new row's `effectiveFrom` (or now) when unset. The old row stays, so subscriptions bought on it keep their plan. A `draft` successor links to its predecessor (`supersedesPlanId`) and copies aliases, but does not mark the predecessor `renamed` until the successor becomes `active`.

A new tier is just another row; existing rows are not touched.

### Reading plans

- `GET .../delivery/ai-plans` filters by `providerKey`, `kind`, `status` and `name`. `name` matches a plan's name or any alias, ignoring case, so an old name finds the current plan.
- `GET .../delivery/ai-plans/:planId` returns one plan.

## Subscriptions

A subscription ties an account (`accountRef`) to the plan (`planId`, the `AiPlan.id`) it was bought on, with the price actually paid (`priceAmount`, `currency`, `period`), `startedAt`, `renewsAt`, `renew` and `cancelledAt`. Subscription records are separate from `Account.planId`, `Account.renewsAt`, and `Account.renew` (updating a subscription does not modify the `Account` row).

- `POST .../delivery/subscriptions` creates one (revision 1). Both `accountRef` and `planId` must exist (`404` otherwise).
- `PATCH .../delivery/subscriptions/:subscriptionId` changes any of `planId`, `priceAmount`, `currency`, `period`, `renewsAt`, `renew`, `cancelledAt` and `notes`. Trailing zeros on `priceAmount` are normalized, and a change that alters nothing writes nothing. Setting `cancelledAt` on an active subscription records a `cancelled` change; anything else records `updated`. A stale write returns 409 (`projects/subscription-conflict`); retry.
- `GET .../delivery/subscriptions` filters by `accountRef`, `planId` and `state` (`active` or `cancelled`). `GET .../delivery/subscriptions/:subscriptionId` includes the history.

Every change appends a row to `projects_subscription_history` holding the full subscription after that change. History rows cannot be updated (a database trigger refuses it) and are removed only with their subscription. Subscriptions are never deleted through the API; cancel instead.

## SDK

`client.delivery.aiPlans` (`upsert`, `import`, `list`, `retrieve`) and `client.delivery.subscriptions` (`create`, `list`, `retrieve`, `update`). Contracts are in `sdk/src/plan-catalog.ts`.
