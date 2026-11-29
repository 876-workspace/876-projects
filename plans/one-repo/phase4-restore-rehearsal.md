# PROJ-188 Phase 4 hostbox restore rehearsal

**Verdict: PASS (owner accepted 2026-11-29).** The owner accepted the db:preflight approved-exception output as the recorded warning in place of a Prisma warning, which `migrate deploy` does not emit. Earlier text: The sanitized candidate preserved the restored data, and a fresh database recorded the approved sanitized checksum. Prisma 7.9.1 emitted no modified-migration warning on either restore deploy. The read-only preflight reported the expected checksum exception. Plan step 2 requires the Prisma warning, so publication and cutover remain blocked.

## Inputs

- Candidate `feat/proj-188-one-open-source-repo` at `d03e499083cc09ce7963d0655f36ce9445bafd5d`, exported with `git archive HEAD`. Installed dependencies were reused with the same pnpm dependency-check override as Phase 2.
- The hostbox API unit's environment file identified both Projects database URLs as `projects_cloud`, using the default `public` schema. The newest backup was `/var/backups/postgres/2026-11-29/projects_cloud.dump`, timestamped 2026-11-29 12:00:01 UTC. Its local copy was 6,388,949 bytes and had SHA-256 `a8a195571f2e4c349cf471e33f4d8bdfcce686608eeb1218ce9a8870a069ddbe`.
- Prisma 7.9.1 and PostgreSQL 18.7 from `postgres@sha256:64c8b0d31e4ab6ea665e8426ea406a94bf52de3c05b3a4a8bf713704eefa9328`. The database container had a 1 GiB memory cap and published only `127.0.0.1:32777`.
- The deployed API artifact came from the hostbox unit's source snapshot `28e94131f3fec7dba3706ba1e784bb68c91ab027`. The hostbox and copied `apps/api/dist/server.js` both had SHA-256 `bb883acfd300c85bd3df3d859530bf0cb531b18a70c5b608ce503fe70bc4ec9e`.

## Migration checks

`ssh hostbox systemctl show` located the unit and its environment file. A read-only parser printed only the database names and schemas. `scp -p` copied the backup to `/root/scratch/proj188-restore/`. No commands wrote on hostbox.

```sh
eight76 heavy --class check -- docker run -d --name proj188-phase4-restore \
  --memory 1g --cpus 1 -p 127.0.0.1::5432 \
  -e POSTGRES_PASSWORD="$REHEARSAL_DB_PASSWORD" "$REHEARSAL_POSTGRES_IMAGE"
docker exec proj188-phase4-restore createdb -U postgres rehearsal
eight76 heavy --class migrate --lock proj188-phase4-restore -- \
  docker exec -i proj188-phase4-restore pg_restore --exit-on-error \
  --no-owner --no-privileges -U postgres -d rehearsal < projects_cloud.dump

# Both PROJECTS_DATABASE_URL and PROJECTS_DIRECT_DATABASE_URL targeted the same
# disposable loopback database. PROJECTS_SCHEMA_EXTENSIONS_DIR was unset.
eight76 heavy --class check -- pnpm --filter @876/projects-api exec prisma migrate status
eight76 heavy --class migrate --lock proj188-phase4-restore -- pnpm --filter @876/projects-api db:deploy
eight76 heavy --class check -- pnpm --filter @876/projects-api exec prisma migrate status
eight76 heavy --class migrate --lock proj188-phase4-restore -- pnpm --filter @876/projects-api db:deploy
```

| Check | Observed result |
| --- | --- |
| Restore | `pg_restore --exit-on-error` exited 0 with no restore errors. |
| Initial ledger | `psql` and `diff -u` found one row per migration across all 256 files, with matching names and SHA-256 values. All 256 were finished, none rolled back, each with one applied step. The seven hosted names and checksums matched Phase 2. |
| Status before and after deploy | Both exited 0 and reported that the database schema was up to date. |
| First deploy and repeat | Both exited 0 with `No pending migrations to apply.` Prisma printed an upgrade notice on the first deploy. It emitted no checksum warning. |
| Data and ledger before and after | `psql` and `diff -q` matched counts for all 287 public tables, all columns of the 256 ledger rows, and the ordered `id, manual_identity` projection of all 19 projects. All 19 identity values were SQL NULL. A separate query returned zero rows for the historical seed target. |
| Schema before and after | `pg_dump --schema-only --restrict-key=proj188phase2` and `cmp` matched byte for byte. Both dumps had SHA-256 `919b1ada737239e4e4915e3222c6378e8e008f6babf097a50e7a5166d3c74730`. |
| Phase 2 schema comparison | Phase 2 removed its dump files. `git diff --exit-code b6a1e52070f887ed8da06c321ea1cf533e370fd1 HEAD -- apps/api/prisma` confirmed the checked-in Prisma files matched that candidate. A fresh `db:deploy` into a second disposable database reproduced a schema dump byte-identical to both restore dumps, including with ownership and ACLs omitted. Phase 2 recorded a different raw digest, `2e25a79a639aafe014140f8cb37d5b644162839e9214cbf33512d69cd570b4bd`. Its original bytes were unavailable for a diff. |

The ledger and candidate both record `f5ef93374489d08c1960e52b2ebcf86ba5a2c6bf2912ef2daab2a5c893d2e531` for `20261013060000_project_identity`. The approval in `publication-inventory.md` names `2534dda3ffd905bdfa547feb098ee6fbca0c639d068c05ba75d0920d3557f8f5` as the sanitized checksum. A release candidate with those sanitized bytes is needed to verify Prisma's behavior against the restored ledger. A representative non-null identity is also needed to exercise preservation of that value.

## Application checks

`eight76 heavy --class check -- pnpm --filter @876/projects-api db:generate` generated the candidate client. The candidate ran via `pnpm --filter @876/projects-api exec tsx -C react-server -C projects-source src/server.ts`. The copied artifact ran via `node old/apps/api/dist/server.js`, reusing installed local runtime dependencies. Each API ran under `eight76 heavy --class check` in a systemd scope with `MemoryMax=1G`, loopback-only network policy, and a temporary Node preload that bound the listener to loopback. The candidate used port `45377` and the old artifact used `45378`.

The HTTP checks used local providers, a synthetic tenant, project and module grants, and locally issued service credentials. They ran after the before-and-after database comparison. A temporary Python HTTP client asserted response statuses and read-back values.

| Check | Observed result |
| --- | --- |
| Candidate startup | `GET /health` and `GET /ready` returned 200. The first launch attempts exposed a bind preload issue and missing local storage settings. Both were corrected in scratch. |
| Customers | `GET /x/customers/engagements` returned 200. `POST /x/customers/bootstrap` returned 200 and seeded the requirement work item type. A follow-up `psql` query confirmed one work item type for the fixture tenant. |
| Delivery Library | `POST /x/delivery-library/offerings` returned 201. Reading that offering returned 200 and the submitted name. |
| Time | `POST /time-entries` returned 201. Reading that entry returned 200 and the submitted note. |
| Finance | `PUT /projects/:projectId/billing` returned 200. Reading it returned 200 and the submitted billing method. |
| Scoped denial | `POST /service-tokens` issued an organization-bound service token. With that token, `POST /x/delivery-library/offerings` returned 403 and `projects/forbidden`. |
| Old API artifact | `/health` and `/ready` returned 200. Time and Finance reads returned 200 and recovered the candidate's note and billing method. Customers and Delivery Library returned 403 under the local credential, so their old-artifact schema compatibility remains unverified. The artifact also warned that Portal was disabled because no author user was configured. |

## Cleanup

`systemctl --user stop` stopped both API scopes. `docker rm -fv proj188-phase4-restore` removed the disposable database and its volume. The backup copy, extracted artifact, generated client, fixtures and comparison files were removed with the scratch directory. `docker ps`, `systemctl --user is-active`, `ss` and `test ! -e` confirmed the container, scopes, listeners and scratch directory were absent. No rehearsal process was killed for memory. The final fleet check reported existing host swap pressure.

## Re-rehearsal with sanitized seed

On 2026-11-29, `ssh hostbox systemctl show` and a read-only environment parser confirmed that both Projects URLs selected `projects_cloud`. The newest dump was the same 6,388,949-byte backup from 12:00:01 UTC, with SHA-256 `a8a195571f2e4c349cf471e33f4d8bdfcce686608eeb1218ce9a8870a069ddbe`. `scp -p` copied it to mode-0700 scratch on hz-main. All hostbox operations were read-only.

The candidate was a Git archive of `d03e499083cc09ce7963d0655f36ce9445bafd5d` with this Brief's migration and preflight files overlaid. The PostgreSQL 18.7 container used the pinned image above, a 1 GiB cap, one CPU and `127.0.0.1:32779`. The archive reused installed dependencies and Prisma 7.9.1. Both database URL variables selected the active disposable database and `PROJECTS_SCHEMA_EXTENSIONS_DIR` was unset. The restore and fresh database ran in the same container.

```sh
eight76 heavy --class check -- docker run -d --name proj188-phase4-sanitized \
  --memory 1g --cpus 1 -p 127.0.0.1::5432 -e POSTGRES_PASSWORD "$REHEARSAL_POSTGRES_IMAGE"
eight76 heavy --class migrate --lock proj188-phase4-sanitized -- \
  docker exec -i proj188-phase4-sanitized pg_restore --exit-on-error \
  --no-owner --no-privileges -U postgres -d rehearsal < projects_cloud.dump
eight76 heavy --class check -- pnpm --filter @876/projects-api db:preflight
eight76 heavy --class check -- pnpm --filter @876/projects-api exec prisma migrate status
eight76 heavy --class migrate --lock proj188-phase4-sanitized -- \
  pnpm --filter @876/projects-api db:deploy
```

| Check | Observed result |
| --- | --- |
| Migration file | `sha256sum` returned `2534dda3ffd905bdfa547feb098ee6fbca0c639d068c05ba75d0920d3557f8f5`. `git show HEAD:<migration path> \| head -n 5 \| cmp - <migration path>` confirmed the first five lines, including the blank line, were byte-identical. |
| Restore and ledger | `pg_restore --exit-on-error` exited 0. `psql` found 256 finished, non-rolled-back ledger rows with one applied step apiece. The seven hosted migrations matched the Phase 2 checksums. `db:preflight` passed before and after the deploys, reporting only the approved original checksum for `20261013060000_project_identity`. |
| Identity and data preservation | `psql` set a synthetic non-null `manual_identity` on exactly one restored project before the first deploy. `cmp` matched all 19 ordered project IDs and identity values, every column of the 256 ledger rows, and counts for all 287 public tables before and after the two deploys. |
| Restore status and deploy | Both `migrate status` calls exited 0 and reported the schema up to date. Both `db:deploy` calls exited 0 with `No pending migrations to apply.` Neither deploy emitted the expected modified-migration warning. |
| Fresh database | `psql` found zero public tables before deploy. `db:deploy` exited 0 and applied 256 migrations. `migrate status` reported up to date. `db:preflight` passed with zero exceptions. A ledger query confirmed the exact sanitized checksum above. |
| Restore and fresh schema | `pg_dump --schema-only --restrict-key=proj188phase2 --no-owner --no-privileges` and `cmp` matched the restore before and after deploy and the fresh database. All three normalized dumps had SHA-256 `7fc965183140e4e5e08cacb1bd4ab5ae44d8f0056d59a281745c99cab0e9d74d`. |
| Phase 2 schema | A fresh `db:deploy` from the pinned Phase 2 archive `b6a1e52070f887ed8da06c321ea1cf533e370fd1` applied 256 migrations. `pg_dump --schema-only --restrict-key=proj188phase2` reproduced Phase 2's original SHA-256 `2e25a79a639aafe014140f8cb37d5b644162839e9214cbf33512d69cd570b4bd`. With ownership and privileges omitted, the reproduced dump matched the restore and sanitized fresh dump by SHA-256. |
| Preflight unit tests | `pnpm exec node --test apps/api/src/scripts/__tests__/migration-preflight.test.mjs` passed all four tests. They cover the approved checksum pair, fresh checksums, wrong names and hashes, and incomplete or inconsistent ledgers. |
| Script lint and syntax | `pnpm --filter @876/projects-api exec eslint --config eslint.config.mjs src/scripts/migration-preflight.mjs src/scripts/__tests__/migration-preflight.test.mjs` and `node --check` on both scripts exited 0. ESLint printed its Pages directory configuration notice. |
| Migration diagnostics | `node apps/api/src/scripts/check-migrations.mjs` passed. `git diff --check` flagged only the required final blank line in the sanitized migration. `git -c core.whitespace=-blank-at-eof diff --check` passed. |
| API checks | Skipped as directed. The previous rehearsal's API results are recorded above. |

The expected warning is described in [Prisma's deployment documentation](https://www.prisma.io/docs/orm/v7/prisma-migrate/workflows/development-and-production#production-and-testing-environments). The observed Prisma 7.9.1 output differed. The preflight independently detected the approved exception, and the ledger retained the original checksum. The warning discrepancy requires a reviewed decision before publication or cutover.

Changed files

- `apps/api/prisma/migrations/20261013060000_project_identity/migration.sql`
- `apps/api/package.json`
- `apps/api/src/scripts/migration-preflight.mjs`
- `apps/api/src/scripts/__tests__/migration-preflight.test.mjs`
- `plans/one-repo/phase4-restore-rehearsal.md`

The initial restore succeeded, but the archive pipeline stopped because `eight76 heavy` wrote its admission message to stdout. The run removed its container, volume and scratch directory. The retry ran the pipeline and snapshot redirections inside the admitted shell. The retry and the Phase 2 reproduction removed their containers and volumes with `docker rm --force --volumes` and deleted their scratch directories, including the copied dump, archives and comparison files. Container and volume inspection and `test ! -e` confirmed cleanup.
