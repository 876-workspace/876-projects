# Add the hosted 876 customers provider

## Objective

Hosted Projects reads and writes customers in Billing through the `876` customers provider in `@876/projects-provider-876`, using Billing integration routes with the service credential. Billing gains integration routes for customer contacts, and hosted roles get the `customers.*` permissions.

Tracking: Issue PROJ-820; plan "Customer directory independent of Billing", Phase 4; work in the 876 repository on branch `feat/projects-customers-provider` → pull request into `main` there. Needs Phase 2 merged and provider registry Phase 2 merged. Ships with the Phase 3 release.

## Read first

Decisions D04, D05, D07, D09. Phase 2 report (the contract). In the 876 repository:

- `apps/billing-api/src/modules/integrations/` (customers integration routes: list, create, retrieve, patch, delete under `/integrations/organizations/:organizationId/customers`, scopes `billing.customers.read` and `billing.customers.write`)
- `apps/billing-api/src/modules/customers/` (tenant contact routes and service; reuse the service)
- `packages/projects-provider-876/src/` (registry descriptors from registry Phase 2, `configuration.ts`, the billing876 client)
- `packages/projects-hosted/src/` (role grants, module bundling)
- the Core access seed referenced in memory "deploys do not seed app access"

## Requirements

### 1. Billing contact integration routes

Under the existing integration router, same auth and scope checks:

| Method | Path | Scope |
| --- | --- | --- |
| GET | `/integrations/organizations/:organizationId/customers/:customerId/contacts` | `billing.customers.read` |
| POST | same | `billing.customers.write` |
| PATCH | `.../contacts/:contactId` | `billing.customers.write` |
| DELETE | `.../contacts/:contactId` | `billing.customers.write` |

The customer must belong to the organization (404 otherwise). Call the existing contact service; no duplicated logic. Tests next to the existing integration route tests.

### 2. Provider descriptor

`{ key: 'customers', id: '876', create }` in the private package. Capabilities: `write`, `contacts`, `search` true; `archive` true only if the PATCH route accepts `status: 'ARCHIVED'` (check; if not, false and report it).

Field mapping:

| Contract | Billing |
| --- | --- |
| `kind` business / individual | company name present / absent |
| `name` | display name |
| `status` active / archived | ACTIVE / ARCHIVED |
| timestamps | Billing ISO dates → unix seconds |

Tenant scope (D05): list only `customerType: EXTERNAL`; create EXTERNAL only. Retrieval of a non-EXTERNAL id returns `customers/not-found`. Map Billing 404 → not-found, 400/422 → invalid, 409 → conflict, 5xx and network → unavailable. Pass `idempotencyKey` as the `Idempotency-Key` header.

### 3. Permissions

Hosted role grants: `customers.view|create|edit|archive` as in Brief 03. Add them to the Core access seed so existing organisations get them on deploy; note the seed step in the report.

### 4. Bundling

The `customers` module key is declared in `packages/projects-hosted/src/modules.ts` (it fails closed on undeclared keys).

## Constraints

- No Billing database access from the provider; integration routes only.
- Do not deploy. Do not change Projects repository code.

## Verification

| File | Cases |
| --- | --- |
| billing-api integration route tests | four contact routes; wrong organization 404; missing scope 403 |
| provider tests (Billing client mocked) | mapping both ways; EXTERNAL-only list; error mapping; idempotency header |
| Phase 5 suite | run `customersProviderContract` from `@876/projects/testing` against the provider with a mocked Billing if Phase 5 has merged; otherwise say so |

Run only these test files, then the typecheck of `packages/projects-provider-876` and `apps/billing-api`.

## Deliverables

- Pull request in the 876 repository titled `feat(projects): Add the hosted customers provider`.
- Report at `plans/customer-directory-provider/reports/04-hosted-876-customers-adapter.md` on the Projects plan branch.
