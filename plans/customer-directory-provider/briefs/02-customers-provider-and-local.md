# Add the customers provider contract and local implementation

Issue: PROJ-818 · Plan: Customer directory independent of Billing, Phase 2 · Worker: Codex Sol medium

## Objective

Add a `customers` provider (contract, capabilities, local implementation with its own tables) and register it. Stop when the provider works through `providers.customers` with tests; the Customers module still uses Billing until Phase 3.

## Read first

Decisions D01, D02, D04. Patterns: `apps/api/src/providers/billing/local.ts` (local provider shape, `localFailure`), `apps/api/src/providers/time/` (a provider with its own tables), `sdk/src/types/providers.ts` (contracts), `apps/api/src/configuration/providers.ts` and `apps/api/src/providers/index.ts` (registry), `apps/api/src/providers/hosted-package.ts` (hosted capability list), `apps/api/src/providers/provider-ids.test.ts`.

## Contract (`sdk/src/types/providers.ts`)

```ts
export type CustomersCapabilities = { write: boolean; contacts: boolean; archive: boolean; search: boolean }
export interface CustomersProvider {
  readonly capabilities: CustomersCapabilities
  createClient(context: { organizationId: string; accessToken?: string; requestId?: string }): CustomersOperations
}
export interface CustomersOperations {
  customers: {
    list(params: CustomerListParams): Promise<Result<CustomerList>>   // { query?, status?, limit, startingAfter?, ids? }
    retrieve(customerId: string): Promise<Result<Customer>>
    create?(input: CustomerCreateInput, options?: { idempotencyKey?: string }): Promise<Result<Customer>>
    update?(customerId: string, input: CustomerUpdateInput): Promise<Result<Customer>>
    archive?(customerId: string): Promise<Result<Customer>>
  }
  contacts?: {
    list(customerId: string): Promise<Result<CustomerContact[]>>
    retrieve(customerId: string, contactId: string): Promise<Result<CustomerContact>>
    create(customerId: string, input: CustomerContactInput): Promise<Result<CustomerContact>>
    update(customerId: string, contactId: string, input: Partial<CustomerContactInput>): Promise<Result<CustomerContact>>
    remove(customerId: string, contactId: string): Promise<Result<{ deleted: true }>>
  }
}
```

`Customer` fields: `id`, `kind` (`individual` | `business`), `name`, `companyName`, `firstName`, `lastName`, `email`, `phone`, `website`, `defaultCurrency`, `status` (`active` | `archived`), `primaryContact`, `createdAt`, `updatedAt`. Copy field names from the current `CustomersBillingCustomer` (`apps/api/src/modules/customers/billing.ts:27`) where they overlap, so Phase 3's swap is mechanical. Define zod schemas beside the types.

## Local implementation

- Prisma `apps/api/prisma/schema/customers.prisma`: `LocalCustomer` (`projects_local_customers`: id, tenant_id, kind, name, company_name, first_name, last_name, email, phone, website, default_currency, status, created_at, updated_at; index `(tenant_id, status, name)`) and `LocalCustomerContact` (`projects_local_customer_contacts`, FK to customer with tenant, `is_primary` with a partial unique index like `CustomerProjectLink`). BigInt epoch seconds, `cus_`/`cct_` IDs via the existing ID helper.
- Migration `apps/api/prisma/migrations/<timestamp>_local_customers/`.
- `apps/api/src/providers/customers/local.ts` + repository; all queries tenant-scoped; list ordered by name with cursor pagination; `ids` filter for batch lookups.

## Registration (D04)

`customers` in `ProviderKey`, `selectors` (`CUSTOMERS_PROVIDER`), `locals()`, the `providers` facade, `ProviderMap`, hosted capability list, `.env.example` files, and `provider-ids.test.ts`.

## Tests

`apps/api/src/providers/customers/__tests__/local.test.ts` (DB test gated like other `PROJECTS_*_DB_TESTS`): create, list with search and pagination, archive, contacts with one primary, tenant isolation. Configuration tests for the new selector. Run only these.
