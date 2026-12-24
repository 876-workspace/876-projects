# Database connections in 876 services

Issue: CORE-193 · Report: `plans/instant-app-loading/reports/19-database-connections-in-876-services.md`

## Objective

No 876 service opens a new connection to Supabase for each query. Cloudflare Hyperdrive keeps the connections, and each service reaches it over a short local one. Read `research/03-access-checks-and-database-connections.md` first.

## Scope

Repository `876-workspace/876`.

- `packages/core/src/workers/` (new shared helper beside `prisma-batching.ts`)
- `worker.ts` and `wrangler.jsonc` of `apps/api`, `billing-api`, `crm-api`, `work-api`, `time-api`, `personalization-api`, `communications-api`
- `apps/billing-api/src/db/client.ts`, `application.ts`, `hyperdrive-request-database.ts` and its test
- `apps/console/src/lib/db/index.ts`
- `scripts/workers/deploy.mjs` (a check only)

## Check first

- `git grep -n "maxUses: 1"` lists eight clients: seven services and Console.
- Billing's pilot builds one Prisma client per request when `BILLING_HYPERDRIVE` is bound. It never has been.
- The Projects API already works this way in production: `routeThroughHyperdrive` in `apps/api/src/worker.ts` of `876-projects` replaces the database address before the app loads, and the client keeps `maxUses: 1`.

## Requirements

### 1. One helper

```ts
/**
 * Returns the Hyperdrive address for a service, keeping the `schema`
 * parameter of the configured one. Returns null when nothing is bound.
 */
export function hyperdriveDatabaseUrl(
  binding: { connectionString?: unknown } | undefined,
  configuredUrl: string | undefined
): string | null
```

- Each service's `worker.ts` calls it once, before importing the app, and sets its own database variable. The binding is named `DATABASE` in every service.
- Without a binding, nothing changes: local development and Node keep working.
- A binding that is not a PostgreSQL address stops the start with a clear error. Never log the address.
- Keep `maxUses: 1`. Workers still cannot share a connection between requests; what changes is that opening one is local and cheap.

### 2. Billing

Delete the per-request client (`hyperdrive-request-database.ts`) and use the shared helper. One client per Worker instance uses much less memory than one per request. `runSharedTransaction` and every transaction test stay as they are.

### 3. Console

Console reads its own database from the web Worker. Take the binding from `getCloudflareContext().env` where the client is created, inside the existing request-scoped resolver. Outside Workers, use the configured address.

### 4. Requests that stay open

Find why Core requests last 10 s after answering. The likely cause is `idleTimeoutMillis`, which is 10,000 by default in `pg-pool`. Reproduce it in `wrangler dev` with one query, name the timer or socket that holds the request, and fix that. Do not only lower the limit without showing the cause.

### 5. Transactions and locks

Hyperdrive returns a connection after each transaction. List every use of session state: `SET` without `LOCAL`, session advisory locks, `LISTEN`, temporary tables. Change each to its transaction form. Migrations keep the direct address.

### 6. Deploy check

`scripts/workers/deploy.mjs` refuses to deploy a service that has a database variable and no `DATABASE` binding, naming the service.

## Constraints

- Hyperdrive's own query cache stays off: answers about access and money must be current.
- No change to a query, transaction boundary, isolation level or idempotency key.
- You cannot create Hyperdrive configurations. Put `<id>` placeholders in `wrangler.jsonc`; the orchestrator fills them in.

## Orchestrator

- Create one configuration per service role, with the direct Supabase session address and caching off.
- Keep each limit well below that role's pool size. On 2026-12-19 a pool of 30 was used up while Hyperdrive rebuilt its connections; it is 40 now, with Projects at 20 on its own server.
- Release Core first, watch it for an hour for `58000` and `EMAXCONNSESSION` errors, then the others.
- To go back, remove the binding and deploy again.

## Tests

- Helper: keeps the schema; returns null with no binding; refuses a wrong address; no address in the error.
- Each `worker.ts`: sets the address before the app is imported.
- Billing's transaction and idempotency tests pass unchanged.
- The deploy check fails for a missing binding and names the service.

## Verification

- Tests and typecheck of `@876/core`, the seven services and Console
- In `wrangler dev` with a local Hyperdrive address: how long one Core request stays open, before and after

## Acceptance criteria

- [ ] All eight clients use the binding when it exists.
- [ ] A Core request ends within 500 ms of its answer.
- [ ] Transactions behave as before, proved by the existing tests.
- [ ] A service cannot be deployed without its binding.
