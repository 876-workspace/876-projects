# Database Schema Rules

**Read when:** adding or changing a Prisma model, column, index, constraint, relation,
ID generator, or migration in any 876 service.

**Skip when:** the change only reads data through existing repositories.

These rules hold for every Postgres provider we use (Neon and Supabase in development,
PlanetScale Postgres in production). Write portable Postgres 17/18 only. Decisions and
evidence: `plans/database-foundations/` (PROJ-276) in the 876 monorepo and
`plans/projects-database-foundations/` (PROJ-139) for Projects. `pnpm check:database`
enforces the schema rules below; the violations that existed before it are listed in
`scripts/database-schema-baseline.json` and only shrink: `--update-baseline` refuses to add an
entry unless `--accept-new` is also given, and a baseline entry is added only for a violation
that already existed.

## IDs

- An ID is `<prefix>_<32 lowercase hex>`, where the hex is a **UUIDv7** from the shared
  generator: `uuidv7Hex` in `sdk/src/shared/core/lib/id/index.ts` (import it as
  `@876/projects/shared/core/lib/id/index`), reached through `generateId` in
  `apps/api/src/platform/ids.ts` or `createPrefixedId(prefix)`.
  New code never uses UUIDv4, nanoid, cuid, `@default(cuid())`, `@default(uuid())` or
  autoincrement for record IDs.
- Prefixes are short and unique per entity, and registered in the service's prefix map.
- Store IDs as `String` (`text`) today. Do not add `@db.Uuid` to one table on its own:
  native `uuid` storage is a planned whole-ecosystem migration, which is lossless
  because the 32 hex characters are a UUID.
- Replay-safe deterministic IDs (`idFromSeed`) keep the same `<prefix>_<32 hex>` shape.
- An ID is never a secret. Tokens, share links and reset codes use separate random secrets.
- Human document numbers (invoice and quote numbers) are their own columns, never IDs.
- References to another service's records are opaque IDs with no foreign key across databases.

## Time

- A timestamp column that is not Unix seconds is `DateTime @db.Timestamptz(3)`. Plain
  `DateTime` is forbidden: Prisma maps it to `timestamp` without a time zone.
- A Unix-seconds column (the API contract in Projects, Core, Billing and Communications) is
  `BigInt`, never `Int`: `int4` seconds overflow on 2038-01-19. Projects keeps Unix
  seconds as `BigInt` for every timestamp (`createdAt BigInt @map("created_at")`); a new
  Projects column does not use `DateTime`.
- An integer column named `…At` is always Unix seconds (`BigInt`). Name other integers
  differently (`…Count`, `…Minutes`). Billing's timestamp helpers rely on this.
- Within a service, follow that service's established representation. Do not mix both in
  one model.

## Money and numbers

- Money is `BigInt` minor units plus a 3-letter currency code. Rates, percentages and
  quantities with fractions use `Decimal` with an explicit `@db.Decimal(p, s)`.
- Never use `Float` for money, tax, rates or anything summed. `Float` is acceptable only
  for measurements such as latitude and longitude.

## Strings, states and JSON

- Use `String` (`text`). `varchar(n)` is not faster; enforce lengths in Zod or with a
  `CHECK` constraint.
- A new state column — one named or suffixed with `kind`, `status`, `state`, `role`,
  `visibility`, `type`, `scope`, `intent`, `observed`, `risk`, `category`, or
  `confidence` — gets a value-list `CHECK (col IN (...))` in the migration SQL, plus a
  TypeScript union. Open media-type strings (`mimeType`, `contentType`, `mediaType`) are
  not state enums; any other genuine exemption (such as a hybrid global/tenant optional
  tenant column guarded by a migration `CHECK`) is declared inline above the Prisma
  model or field with `// @schema-check-ignore <rule>: <reason>` rather than added to
  the baseline. Billing may keep its existing Prisma enums. Do not introduce Postgres
  enums in other services.
- Store emails lowercased and make them unique on that normalized value.
- `Json` (`jsonb`) is for snapshots and provider payloads, not for fields you filter on.
  Keep large payloads such as email bodies and provider events out of tables that are
  read on hot paths. Files are never stored in Postgres; follow the Storage rules.
- Mark every column the lifecycle always fills as `NOT NULL`.

## Tenancy, relations and indexes

- Every tenant-owned table carries the tenant column (`tenant_id` or `organization_id`)
  as `NOT NULL`, and declares `@@unique([tenantId, id])` when children reference it.
- A child of a tenant-owned parent references it with a composite foreign key
  `(tenant_id, parent_id) → (tenant_id, id)`, so the database rejects cross-tenant links.
  This is also the shape PlanetScale's sharding needs.
- Every foreign key has an index whose leading columns are the foreign-key columns.
  Foreign keys to small global reference tables (countries, regions, currencies) are
  exempt.
- Tenant-scoped indexes lead with the tenant column.
- Do not index columns that change on most writes (`last_used_at`, counters,
  `updated_at`). Indexing them disables HOT updates.

## Write paths and growth

- No per-request bookkeeping writes. Last-used stamps and counters are throttled (at most
  once per minute per row) or aggregated.
- A service caches another service's identity, entitlement and access answers with a
  bounded TTL. A repeated request must not wake another service's database to re-check
  access that has not changed.
- An append-only table (outbox, event, attempt, idempotency key, audit) has a
  `created_at` index, and its model comment states its retention.

## Correctness under concurrency and across services

- Counters, sequences and balances change in one atomic statement (`{ increment: 1 }`,
  `UPDATE ... RETURNING`) or under `SELECT ... FOR UPDATE`. Never read, modify in
  application code, then write. Billing's document numbers are the reference.
- ID order is not event order. UUIDv7 comes from each server's clock, and clocks drift.
  Order business events by a per-tenant sequence or a timestamp the database sets, never
  by ID.
- A change another service must learn about goes into the owning service's outbox in the
  same transaction as the business write. Consumers are idempotent on the event ID. Never
  write the database and then call another service hoping both succeed.
- Every table is either a system of record or derived data (a cache, a projection or a
  provider mirror). A derived table's model comment names its source, and it must be
  rebuildable from that source.
- With read replicas (PlanetScale), a read that must see a write the user just made goes
  to the primary. Replicas serve only reads that tolerate lag, such as reports and lists.

## Migrations

- Development and production share the same databases until launch. Never run
  `prisma migrate dev`, `prisma db push` or `prisma migrate reset` against them. Generate
  SQL offline with `prisma migrate diff`, review it, and apply it with
  `pnpm db:deploy` (`prisma migrate deploy`). In Projects, `pnpm db:migrate` refuses to
  run, with no override, and prints these two steps.
- Applications connect through the pooled URL; migrations use the direct URL.
- Use only extensions available on PlanetScale Postgres. Do not use `pg_uuidv7`.
- Query tuning is a separate, later phase. Schema changes must not change API or SDK
  response shapes.
