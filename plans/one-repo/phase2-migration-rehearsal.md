# PROJ-188 Phase 2 migration rehearsal

On 2026-11-29, both starting states reached the same PostgreSQL schema. The candidate applied all 256 migrations on an empty database and exactly the seven hosted migrations on a standalone database with 249 migrations already applied. Prisma reported both databases up to date, and repeat deploys applied zero migrations.

## Inputs

- Candidate `feat/proj-188-one-open-source-repo` at `b6a1e52070f887ed8da06c321ea1cf533e370fd1`.
- Standalone baseline `main` at `64932f2c17dbf647e4dc2f6eec8396b9d6cbf781`. The Prisma schema, migrations, configuration and composition script matched the local `origin/main` ref.
- Prisma `7.9.1` and Docker PostgreSQL `18.7` from `postgres@sha256:64c8b0d31e4ab6ea665e8426ea406a94bf52de3c05b3a4a8bf713704eefa9328`. The container published port `32775` on `127.0.0.1` for the migration proof.
- Git archives supplied the pinned migration inputs and kept the shared checkout on the feature branch. Both database URL variables explicitly targeted the disposable databases. The temporary snapshots reused installed dependencies from the identical lockfile with `pnpm_config_verify_deps_before_run=false`.

## Migration checks

Every status and deploy was admitted by `eight76 heavy`. The commands below omit only the unique queue key for each check.

```sh
eight76 heavy --class check -- env -u PROJECTS_SCHEMA_EXTENSIONS_DIR \
  pnpm --filter @876/projects-api exec prisma migrate status
eight76 heavy --class migrate --lock proj188-phase2-Z3v0n7bh-proof -- \
  env -u PROJECTS_SCHEMA_EXTENSIONS_DIR pnpm --filter @876/projects-api db:deploy
```

| Database | Input and command | Observed result |
| --- | --- | --- |
| Empty | Candidate `migrate status` before deploy | Exit 1, 256 pending. PostgreSQL reported zero public tables before Prisma ran. |
| Empty | Candidate `db:deploy` | Exit 0, 256 applied, including all seven hosted migrations. |
| Empty | Candidate `migrate status` after deploy | Exit 0, database schema up to date. |
| Standalone | `main` `db:deploy` | Exit 0, 249 applied. |
| Standalone | `main` `migrate status` | Exit 0, database schema up to date. |
| Standalone | Candidate `migrate status` before deploy | Exit 1, exactly the seven migrations below pending. |
| Standalone | Candidate `db:deploy` | Exit 0, exactly those seven applied. |
| Standalone | Candidate `migrate status` after deploy | Exit 0, database schema up to date. |
| Both | Candidate `db:deploy` again | Exit 0, `No pending migrations to apply.` Both ledgers matched their respective pre-repeat projections. |

`psql` queried migration names, SHA-256 values, completion and rollback flags, and applied step counts from `_prisma_migrations`. `diff -u` matched the standalone baseline against the 249-file inventory and both final ledgers against the 256-file candidate inventory. Both final ledgers had one finished row per file, no rolled-back entries and one applied step per row. `comm -13` found exactly the seven expected additions to the standalone ledger. The projected final ledgers matched across databases. Separately generated IDs and timestamps were omitted from the comparison.

`pg_dump -U postgres --schema-only --restrict-key=proj188phase2` produced byte-identical dumps, confirmed by `diff -u`. A fixed `psql` restriction key made the dump headers deterministic. Both dumps had SHA-256 `2e25a79a639aafe014140f8cb37d5b644162839e9214cbf33512d69cd570b4bd`. The comparison covered column types, defaults, nullability, indexes, constraints and foreign keys.

`psql` counted rows in all 287 public tables. `diff -u` matched every table count across databases, including migration-seeded rows and one synthetic tenant/project fixture per database. The standalone fixture was inserted before the candidate deploy. Its full project row, including `manual_identity`, matched its pre-upgrade value and the fixture inserted after the empty replay.

The initial setup needed a required `eight76 heavy` migration lock and a pnpm dependency-check override for the Git archives.

## Application checks

A second disposable replay on loopback port `32776` reproduced the migration counts, final ledgers, schema digest and no-op results. The suite exercised Projects HTTP reads and created and removed fixtures through the app's Prisma client. Both revisions ran from Git archives with their own generated clients and pinned SDK source. A temporary Vitest configuration allowed only the two disposable databases on the published loopback port.

```sh
eight76 heavy --class check -- env -u PROJECTS_SCHEMA_EXTENSIONS_DIR \
  pnpm --filter @876/projects-api db:generate
eight76 heavy --class test -- env -u PROJECTS_SCHEMA_EXTENSIONS_DIR \
  pnpm --filter @876/projects-api exec vitest run \
  --config rehearsal.vitest.config.ts src/modules/projects/__tests__/project-reads.integration.test.ts
```

| Source revision | Migrated database | Observed result |
| --- | --- | --- |
| Candidate | Empty replay | Prisma client generated. Six tests passed. |
| Candidate | Standalone upgrade | Prisma client generated. Six tests passed. |
| `main` | Standalone upgrade after candidate deploy | Prisma client generated. Six tests passed. |

The hostbox backup restore, the historical seed-checksum exception and the previously deployed application artifact remain for a separate rehearsal.

## Hosted migration SHA-256 values

`sha256sum` matched all seven prefixes from `plan.md`. Both final Prisma ledgers recorded the full hashes below.

| Migration | Plan prefix | Observed SHA-256 |
| --- | --- | --- |
| `20261112000000_customers_init` | `633bc88f5ce2` | `633bc88f5ce2ca088dbe595a8587f2009ff58bf97da5b979a7e98f7526115950` |
| `20261112010000_requests_change_control` | `636595e91f73` | `636595e91f73f7eed208977ab9a9915741cdc6ddb0e676deb9a3459677bc32c1` |
| `20261112020000_agreements_deliverables_documents` | `282a3fbb9029` | `282a3fbb9029a46d8d5820e574b1ee25881bcb6ba6fa77d18a730adfc0ab60c7` |
| `20261112030000_delivery_catalog` | `5d50b529f50a` | `5d50b529f50a9b46fbdaca4eaa36453c1ad922d865a94321b4bef1c855625cc0` |
| `20261113000000_contact_access` | `fdd9ddc23430` | `fdd9ddc23430850fde02c27a6fb0f50f17237f7d32b4ede4b29e3175bde7c2bd` |
| `20261113010000_handover_checklist` | `3c404974d96c` | `3c404974d96ccbe8dd6a58590a09dacb80a43a2b5cd2baf7fcd73a1b2fe01b8c` |
| `20261113020000_handover_item_revision` | `8567f93add8b` | `8567f93add8bd0153b3a87cf7455329340f0a1c5cd16059cc3a6b57382080144` |

## Cleanup

`docker rm -fv` and `docker volume rm` removed the disposable containers and storage. `docker container inspect` and `docker volume inspect` confirmed both were absent for every launch. The temporary Git archives, generated clients, Vitest configuration and comparison files were removed after recording the results.
