# Add the customers provider contract and local implementation

## Objective

A `customers` provider key exists with a typed contract, capabilities and a built-in `local` implementation backed by two new Projects tables. `providers.customers` works in tests. The Customers module still reads through Billing until Phase 3.

Tracking: Issue PROJ-818; plan "Customer directory independent of Billing", Phase 2; branch `feat/customers-provider/phase-2` → pull request into `feat/customers-provider`.

## Read first

Decisions D01, D02, D04, D05. Provider registry Decisions D01, D02, D04 and its Phase 1 report (`plans/provider-registry/`). Code:

- `sdk/src/types/providers.ts` (`ProjectsProviders`), `sdk/src/types/provider-registry.ts` (from registry Phase 1), `sdk/src/providers.ts` (exports)
- `sdk/src/host-contracts/billing.ts` (pattern: zod schemas plus inferred types in a host contract)
- `apps/api/src/providers/built-in.ts` (registry Phase 1), `apps/api/src/providers/index.ts`, `apps/api/src/providers/capabilities.ts`
- `apps/api/src/providers/work/local.ts` and `local.repository.ts` (a local provider with its own repository), `apps/api/src/providers/local-result.ts`
- `apps/api/src/modules/customers/billing.ts:14-70` (current customer and contact field names)
- `apps/api/prisma/schema/customers.prisma:1-30` (`CustomerProjectLink`, its partial unique index style), `apps/api/src/platform/ids.ts` (`ENTITY_PREFIXES`, `generateId`), `apps/api/src/modules/tenants/index.ts` (`resolveTenant`)

## Requirements

### 1. Contract (`sdk/src/host-contracts/customers.ts`, new; export types from `@876/projects/providers`)

```ts
export const customerKindSchema = z.enum(['individual', 'business'])
export const customerStatusSchema = z.enum(['active', 'archived'])

export const customerContactSchema = z.object({
  object: z.literal('customer-contact'),
  id: z.string(),
  customerId: z.string(),
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  jobTitle: z.string().nullable(),
  isPrimary: z.boolean(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})

export const customerSchema = z.object({
  object: z.literal('customer'),
  id: z.string(),
  kind: customerKindSchema,
  name: z.string(),                       // display name, always set
  companyName: z.string().nullable(),
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  website: z.string().nullable(),
  defaultCurrency: z.string().length(3).nullable(),
  status: customerStatusSchema,
  primaryContact: customerContactSchema.nullable(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})

export const customerListParamsSchema = z.object({
  query: z.string().trim().max(160).optional(),
  status: z.enum(['active', 'archived', 'all']).default('active'),
  ids: z.array(z.string()).max(100).optional(),
  limit: z.number().int().min(1).max(100).default(50),
  startingAfter: z.string().optional(),
})

export const customerCreateInputSchema = z.object({
  kind: customerKindSchema,
  companyName: z.string().trim().min(1).max(200).nullish(),
  firstName: z.string().trim().max(100).nullish(),
  lastName: z.string().trim().max(100).nullish(),
  email: z.string().trim().email().max(320).nullish(),
  phone: z.string().trim().max(40).nullish(),
  website: z.string().trim().url().max(500).nullish(),
  defaultCurrency: z.string().regex(/^[A-Z]{3}$/).nullish(),
}).superRefine(/* business needs companyName; individual needs firstName or lastName */)
export const customerUpdateInputSchema = /* same fields, all optional, same refinement applied to the merged record by the provider */
export const customerContactInputSchema = z.object({
  firstName: z.string().trim().max(100).nullish(),
  lastName: z.string().trim().max(100).nullish(),
  email: z.string().trim().email().max(320).nullish(),
  phone: z.string().trim().max(40).nullish(),
  jobTitle: z.string().trim().max(120).nullish(),
  isPrimary: z.boolean().optional(),
}).refine((v) => v.firstName || v.lastName || v.email, 'A contact needs a name or an email.')
```

`name` rule: `business` → `companyName`; `individual` → `[firstName, lastName].filter(Boolean).join(' ')`.

In `sdk/src/types/providers.ts`:

```ts
export interface CustomersCapabilities { write: boolean; archive: boolean; contacts: boolean; search: boolean }
export type CustomersErrorCode =
  | 'customers/not-found' | 'customers/invalid' | 'customers/unsupported'
  | 'customers/unavailable' | 'customers/conflict'
export interface CustomersClientContext { organizationId: string; actorUserId?: string; accessToken?: string; requestId?: string }
export interface CustomersOperations {
  customers: {
    list(params: CustomerListParams): Promise<Result<{ data: Customer[]; hasMore: boolean }>>
    retrieve(customerId: string): Promise<Result<Customer>>
    create?(input: CustomerCreateInput, options?: { idempotencyKey?: string }): Promise<Result<Customer>>
    update?(customerId: string, input: CustomerUpdateInput): Promise<Result<Customer>>
    archive?(customerId: string): Promise<Result<Customer>>
    restore?(customerId: string): Promise<Result<Customer>>
  }
  contacts?: {
    list(customerId: string): Promise<Result<CustomerContact[]>>
    create(customerId: string, input: CustomerContactInput): Promise<Result<CustomerContact>>
    update(customerId: string, contactId: string, input: Partial<CustomerContactInput>): Promise<Result<CustomerContact>>
    remove(customerId: string, contactId: string): Promise<Result<{ id: string; deleted: true }>>
  }
}
export interface CustomersProvider {
  readonly capabilities: CustomersCapabilities
  createClient(context: CustomersClientContext): CustomersOperations
}
```

Rules every implementation follows (Phase 5 tests them): operations present exactly when the matching capability is true (`write` → create and update; `archive` → archive and restore; `contacts` → `contacts`); `search` true means `query` filters by name, company and email; operations never throw, they return `Result` errors with the codes above; `list` orders by `name` ascending then `id`; `startingAfter` is the last `id` of the previous page.

Add `customers: CustomersProvider` to `ProjectsProviders`.

### 2. Tables (`apps/api/prisma/schema/customers.prisma`) and migration

```prisma
model LocalCustomer {
  id              String  @id
  tenantId        String  @map("tenant_id")
  kind            String  // individual | business
  name            String
  companyName     String? @map("company_name")
  firstName       String? @map("first_name")
  lastName        String? @map("last_name")
  email           String?
  phone           String?
  website         String?
  defaultCurrency String? @map("default_currency")
  status          String  @default("active")
  idempotencyKey  String? @map("idempotency_key")
  createdBy       String? @map("created_by")
  createdAt       BigInt  @map("created_at")
  updatedAt       BigInt  @map("updated_at")
  tenant   Tenant                 @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  contacts LocalCustomerContact[]
  @@unique([tenantId, id])
  @@unique([tenantId, idempotencyKey], map: "projects_local_customers_idempotency_key")
  @@index([tenantId, status, name, id], map: "projects_local_customers_list_idx")
  @@map("projects_local_customers")
}

model LocalCustomerContact {
  id         String  @id
  tenantId   String  @map("tenant_id")
  customerId String  @map("customer_id")
  firstName  String? @map("first_name")
  lastName   String? @map("last_name")
  email      String?
  phone      String?
  jobTitle   String? @map("job_title")
  isPrimary  Boolean @default(false) @map("is_primary")
  createdAt  BigInt  @map("created_at")
  updatedAt  BigInt  @map("updated_at")
  customer LocalCustomer @relation(fields: [tenantId, customerId], references: [tenantId, id], onDelete: Cascade)
  @@index([tenantId, customerId], map: "projects_local_customer_contacts_customer_idx")
  @@map("projects_local_customer_contacts")
}
```

Add the back-relation on `Tenant`. Migration `apps/api/prisma/migrations/<UTC timestamp>_local_customers/migration.sql`, written by hand in the style of the latest migrations, plus in SQL: `CHECK (kind IN ('individual','business'))`, `CHECK (status IN ('active','archived'))`, and a partial unique index `projects_local_customer_contacts_one_primary` on `(tenant_id, customer_id) WHERE is_primary`. ID prefixes in `ENTITY_PREFIXES`: `localCustomer: 'cus_'`, `localCustomerContact: 'cct_'`. Run `pnpm check:database` if it runs without a database; report it if not.

### 3. Local implementation (`apps/api/src/providers/customers/local.ts`, `local.repository.ts`)

- `customersLocal: CustomersProvider` with all four capabilities `true`.
- `createClient({ organizationId, actorUserId })` resolves the tenant once per call (`resolveTenant`); a missing tenant returns `customers/not-found` from every operation.
- Every query includes `tenantId`.
- `list`: `status` filter (`all` skips it); `query` → case-insensitive `contains` on `name`, `companyName`, `email`; `ids` → `id in`; keyset pagination on `(name, id)` after the `startingAfter` row; fetch `limit + 1` to set `hasMore`; include the primary contact.
- `create`: validate with the schema (`customers/invalid` with the first zod issue's path as `param`); with an `idempotencyKey`, return the existing customer for the same tenant and key instead of creating a second.
- `update`: merge, re-run the kind rule on the merged record, recompute `name`.
- `archive` and `restore`: set `status`; archiving an archived customer returns it unchanged.
- Contacts: `create` with `isPrimary: true`, or the first contact for a customer, clears the previous primary in the same transaction; `remove` of the primary leaves no primary; contacts of another tenant or customer return `customers/not-found`.
- Timestamps: `nowUnixSeconds()` from `apps/api/src/platform/timestamps.ts`.

### 4. Registration

- Built-in package: `{ key: 'customers', id: 'local', create: () => customersLocal }`.
- `PROVIDER_KEYS` and the selector map gain `customers` → `CUSTOMERS_PROVIDER`.
- `providers.customers` getter in `apps/api/src/providers/index.ts`.
- `providerCapabilityKeys()` handles `customers` through the generic rule (registry D04); add a test.
- `apps/api/.env.example`: `CUSTOMERS_PROVIDER=local` with a one-line comment.

## Constraints

- No change to the Customers module, its routes or the web (Phase 3).
- No Billing call in the local provider.
- Keep the local provider minimal: no addresses, tax numbers or custom fields (platform D10).

## Out of scope

- The conformance suite (Phase 5) and the hosted adapter (Phase 4).

## Verification

| File | Cases |
| --- | --- |
| `sdk/src/host-contracts/customers.test.ts` (new) | business without `companyName` rejected; individual with only `lastName` accepted; contact with only `email` accepted; bad currency rejected |
| `apps/api/src/providers/customers/__tests__/local.test.ts` (new, gated by `PROJECTS_CUSTOMERS_DB_TESTS=1` like the other DB tests) | create and retrieve; list search, status filter, `ids`, pagination over 3 pages with `limit: 2`; idempotent create; archive and restore; contacts with a single primary; tenant isolation |
| `apps/api/src/providers/customers/__tests__/local.unit.test.ts` (new, repository mocked) | `name` rule; validation errors carry `param`; missing tenant returns `customers/not-found` |
| registry and selection tests | `CUSTOMERS_PROVIDER` parsed; unknown id lists `local` |
| `apps/api/src/providers/capabilities.test.ts` | local gives `customers`, `customers.write`, `customers.archive`, `customers.contacts`, `customers.search` |

Run only these with `pnpm --filter @876/projects-api exec vitest run <files>` and `pnpm --filter @876/projects exec vitest run src/host-contracts/customers.test.ts`. Run the DB test against a disposable local database if you have one; otherwise report it as not run. Then `pnpm --filter @876/projects typecheck` and `pnpm --filter @876/projects-api exec tsc --noEmit -p tsconfig.json 2>&1 | grep -E "src/providers/"` (expected empty).

## Deliverables

- Pull request into `feat/customers-provider` titled `feat(customers): Add the customers provider and local implementation`.
- Report at `plans/customer-directory-provider/reports/02-customers-provider-and-local.md`.
