# Projects tables follow the same database rules as Invoice and Console

Goal: The Projects database is safe, small and consistent
Issue: PROJ-139 (beside PROJ-132) · Linked plan: `plans/software-understanding/` · Earlier work: 876 monorepo #979, `plans/database-foundations` (read it with `git show ea19fa1c6:plans/database-foundations/plan.md`)

## 1. Summary

#979 gave Core, Console, Billing, Communications, CRM, Work, Time and Widgets one set of table rules. It left Projects out, except for its Core-call caching. This plan brings Projects to the same rules, removes tables nothing needs, and prepares the earlier records in Neon to come back. Query rewrites and API response shapes are out of scope.

**Order.** Phase 1 runs before the software-understanding schema phase, so every new table is born correct. Phases 3 to 6 run after it, so each table is swept once. Phase 2 is read-only and runs any time.

## 2. Evidence (hostbox `projects_cloud`, read only, 2026-11-24)

| Fact | Value |
|---|---|
| Tables; Prisma models in 876-projects | 274; 253 (the rest come from monorepo extension packages) |
| Tables with no rows, with 1 to 9, with 10 or more | 199, 20, 55. The database was rebuilt on 2026-11-21, so empty does not mean unused |
| Size | 13 MB tables, 13 MB indexes |
| Foreign keys; single-column; composite | 501; 450; 51 |
| Single-column foreign keys between two tenant tables | 237 |
| Foreign keys with no covering index | 206 (99 of them have a tenant-leading index on the same column, so a composite key covers them) |
| Cascade, set null, restrict or no action | 383, 76, 42 (the count of codes c, n, r) |
| Plain indexes that repeat the start of another index | 26 |
| Indexes containing a frequently written time column | 10 |
| State-like text columns with no CHECK that names them | 144 |
| Nullable `tenant_id` columns | 2 |
| Tables without `tenant_id` | 44, including `projects_project_members`, `projects_issue_labels` and `projects_execution_launch_provenance`; many are global catalogs or local providers |
| `timestamp` without a time zone; `double precision` | 5; 5 |
| JSON columns | 164 |
| Columns still in camelCase | 27 in 11 tables |
| Widest tables | executions 60, issues 44, runs 40 columns |
| ID generator | UUIDv4: `apps/api/src/platform/ids.ts:214`, `sdk/src/shared/core/lib/id/index.ts:55`, `sdk/src/richdoc/ids.ts:25` |
| Unguarded migration command | `apps/api/package.json:25` `db:migrate` is `prisma migrate dev` |
| The rule itself | `.agents/rules/database-schema.md` exists in the monorepo and is missing in 876-projects |

Not evidence: 631 of 890 indexes show no scans. The counters are three days old and PostgreSQL reads tiny tables without indexes, so no index is removed for that reason.

## 3. Decisions

| ID | Decision |
|---|---|
| D01 | The #979 rules apply to Projects; BigInt Unix seconds stay the time format |
| D02 | Existing IDs stay; only new IDs become UUIDv7 |
| D03 | A table is removed only when no code needs it, never because it is empty |
| D04 | Tenant-safe composite keys come before new indexes |
| D05 | The earlier Neon records return as a separate archive database first |
| D06 | Extension packages follow the same rules and keep their own migrations |

## 4. Phases

| Phase | Outcome | Needs | Worker |
|---|---|---|---|
| 1 | Rules, UUIDv7 IDs, a migration guard and a schema check | nothing | Sonnet high |
| 2 | Every table has a verdict: keep, merge, split or remove | nothing | Neon xhigh high, checked by the orchestrator |
| 3 | Cross-tenant links are impossible and every foreign key is indexed | 1 and the software-understanding schema phase | Sonnet high |
| 4 | Types, states and required columns are enforced | 3 | Sonnet high |
| 5 | Unneeded tables are gone and wide tables are split | 2, 4 | Sonnet high |
| 6 | Event tables have retention and the earlier records can be read | 5; archive part needs Neon open | Sonnet high |

## 5. Safety

- Generate SQL offline with `prisma migrate diff`; review; apply with `prisma migrate deploy`. Never `migrate dev`, `db push` or `reset`.
- Before each migration on hostbox: `pg_dump` of `projects_cloud`, row counts per touched table, then the same counts after.
- Every phase runs the migration on a throwaway local PostgreSQL restored from that dump first, and the existing database suites (`test:delivery-db`, `test:plans-db`, `test:docs-db`, `test:projects-db`, `test:issues-db`, `test:releases-db`) pass.
- A constraint is added as NOT VALID, the violations are listed and fixed, then it is validated.
- One deployment at the end of each merged phase group, not one per phase.

## 6. Done when

1. The schema check passes with no exceptions except those listed in it with a reason.
2. A test proves the database rejects a child row pointing at another tenant's parent, for every tenant-owned parent.
3. No foreign key lacks a covering index, except listed global catalogs.
4. Every removed table has a census row saying why, and the code that mentioned it is gone.
5. Row counts before and after match for every kept table.
