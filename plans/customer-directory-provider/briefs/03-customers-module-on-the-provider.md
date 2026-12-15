# Move the Customers module onto the customers provider

## Objective

Every Customers read and write in the API goes through `providers.customers` instead of Billing helpers. Stored references are renamed from `billing_customer_id` to `customer_id`, customer routes check `customers.*` permissions, and the Billing-not-configured path is deleted. With `CUSTOMERS_PROVIDER=local` the module works with no Billing at all, which also fixes PROJ-867.

Tracking: Issues PROJ-819 and PROJ-867; plan "Customer directory independent of Billing", Phase 3; branch `feat/customers-provider/phase-3` → pull request into `feat/customers-provider`. Needs Phase 2 merged and product modules Phase 2 merged.

## Read first

Decisions D01, D03, D05, D06, D07. Phase 2 report. Code:

- `apps/api/src/modules/customers/billing.ts` (every helper; this file is deleted)
- `grep -rln "billingCustomerId\|billing_customer_id" apps/api/src apps/api/prisma sdk/src src` (35 API files, 28 web and SDK files)
- `apps/api/src/modules/customers/customers.service.ts`, `requests/`, `contact-access/`, `contact-session/`, `renewals/`, `agreements/`, `triage/`
- `apps/api/prisma/schema/customers.prisma` (seven tables with `billing_customer_id`), `apps/api/prisma/schema/finance.prisma:7`
- `apps/api/src/modules/customers/kernel/errors.ts`, `apps/api/src/modules/permissions/` (permission catalog), `sdk/src/settings-catalog.ts` (module catalog from the modules plan)

## Requirements

### 1. Directory (`apps/api/src/modules/customers/directory.ts`, new)

Thin wrappers over `providers.customers.createClient(context)` that map `Result` errors to module errors:

| Provider code | Module error | HTTP |
| --- | --- | --- |
| `customers/not-found` | `customerNotFound` | 404 |
| `customers/invalid` | `validation` (keep `param`) | 400 |
| `customers/unsupported` | `customerOperationUnsupported` | 409 |
| `customers/conflict` | `customerConflict` | 409 |
| `customers/unavailable` | `customersUnavailable` | 503 |

Functions: `listCustomers`, `getCustomer`, `getCustomers(ids)` (batches of 100, returns a `Map`), `createCustomer`, `updateCustomer`, `archiveCustomer`, `restoreCustomer`, `listContacts`, `createContact`, `updateContact`, `removeContact`, `directoryCapabilities()`. Callers replace every `billing.ts` import; delete `billing.ts` and its tests, and the `customers-billing-not-configured` error with every branch that returns it.

Missing operations (capability false) return `customerOperationUnsupported`. The API exposes capabilities at `GET /v1/customers/capabilities` so the web hides create, edit, archive and contact actions instead of failing.

### 2. Reference rename (one migration)

Migration `<UTC timestamp>_customer_id_references`: `ALTER TABLE ... RENAME COLUMN billing_customer_id TO customer_id` on all seven customers tables and the finance table, and rename their indexes to match. Prisma fields become `customerId`. Rename in SDK types, API responses and the web (`billingCustomerId` → `customerId`). No alias fields (pre-launch rule). Values stay as they are: hosted ids remain Billing ids, read by the hosted provider.

### 3. Finance sections

Anything that needs Billing money data (invoice totals, balances on the customer page) moves behind the existing Billing provider and the `invoicing` capability. With no Billing those sections are hidden, not errors.

### 4. Permissions and module

- Permission module `customers` with actions `view`, `create`, `edit`, `archive` (D07). Directory routes check them at the route; contact routes use `edit`.
- Existing roles: Owner and Admin get all four; Member gets `view`, `create`, `edit`. Seed through the existing permission seed path; report the file.
- Module catalog: `customers` gets `requiresCapabilities: ['customers']`.

### 5. Tenant scope

Directory calls pass the tenant's organization id only (D05). Customer links and request tables keep `tenant_id` on every query.

## Constraints

- No Billing import left in `apps/api/src/modules/customers/` except finance sections through the Billing provider.
- No compatibility re-exports or old field names.
- Do not touch the 876 repo (Phase 4).

## Verification

| Area | Cases |
| --- | --- |
| `directory.test.ts` (new) | each error code maps as in the table; `getCustomers` batches 250 ids into three calls |
| customers service and routes tests (update) | list, create, edit, archive, contacts through a fake provider; capability false gives 409 and the capabilities route reports it |
| permission tests | Member without `archive` gets 403; Owner passes |
| requests, renewals, agreements tests (update) | use `customerId` |
| migration | `pnpm check:database` if it runs without a database |
| PROJ-867 | with `CUSTOMERS_PROVIDER=local` and no Billing env, customer list, create and detail return 200 (route test) |

Run only the changed test files with `pnpm --filter @876/projects-api exec vitest run <files>`, the web tests you changed, then `pnpm --filter @876/projects-api exec tsc --noEmit -p tsconfig.json 2>&1 | grep -E "modules/customers|providers/customers"` (expected empty; the package has unrelated errors, PROJ-866). `grep -rn "billingCustomerId\|billing_customer_id" apps sdk src` returns only migrations.

## Deliverables

- Pull request titled `feat(customers): Read customers through the customers provider`.
- Report at `plans/customer-directory-provider/reports/03-customers-module-on-the-provider.md`.
