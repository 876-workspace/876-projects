# Fix database phase 1 and the worker daemon findings (resumed attempt)

Status: Work 1 reviewed and complete; Work 2 complete within my paths (typecheck result below).

## Work 1: audit-b Scope 2, Phase 1 findings

The first attempt's edits were reviewed against each finding and the code.

| Finding | Verdict | Fix | Test |
| --- | --- | --- | --- |
| Rule pointer: `.agents/rules/database-schema.md` still named `createPrefixedId` in `@876/core` | Confirmed (report claimed it was fixed) | Rule now names `uuidv7Hex` in `sdk/src/shared/core/lib/id/index.ts`, `generateId` and `createPrefixedId`; baseline and `db:migrate` wording updated | n/a (document) |
| Remaining non-time-ordered record IDs in my paths | Confirmed: `guidance.repository.ts`, `preferences.repository.ts`, `providers/{billing,identity,storage,work}` | Every record ID uses `createPrefixedId(prefix)` (prefix kept where there was one, new short prefix where the ID was a bare UUID; 32-hex shape). `local-service.ts` JWT `jti` stays random (a token, not a record) | `guidance.repository.ids.test.ts`, `preferences.repository.ids.test.ts`, `providers/provider-ids.test.ts` (scans providers for `randomUUID(`) |
| `apps/api/scripts` UUIDv4 (audit cited `seed-local-admin.ts`) | **Corrected in Second round (previously marked wrong):** the script is at `apps/api/src/scripts/seed-local-admin.ts` (wired by `apps/api/package.json:27`), where lines 31 and 41 still used `` `user_${randomUUID()}` `` and `` `mem_${randomUUID()}` ``. Fixed in Second round. | see Second round (S5) | `provider-ids.test.ts` |
| Guard bypass `ALLOW_MIGRATE_DEV=1` | Confirmed | `scripts/guard-migrate.mjs` always refuses; no Prisma spawn | `scripts/guard-migrate.test.mjs` (refuses, with and without override variables; never spawns) |
| Nullable tenant column passes | Confirmed | New rule `tenant-nullable` | `check-database-schema.test.mjs` |
| Reversed `@@unique([id, tenantId])` accepted | Confirmed (and a test asserted it) | `tenant-unique` requires tenant column first; test now asserts rejection | `check-database-schema.test.mjs` |
| Weak CHECK detection, later drops ignored | Confirmed | CHECK must limit the column to a value list (`IN`, `= ANY`, `OR` chain); later `DROP CONSTRAINT`, `DROP COLUMN`, `DROP TABLE` remove it | `check-database-schema.test.mjs` |
| Missing state column names | Confirmed | Added `type, scope, intent, observed, risk, category, confidence` | `check-database-schema.test.mjs` |
| Extension schemas skipped / baseline wiped | Confirmed | `--extensions-dir` / `PROJECTS_SCHEMA_EXTENSIONS_DIR`, `--require-extensions`; an update that read no extensions keeps their baseline entries; an empty schema directory is an error | `check-database-schema.test.mjs` |
| Baseline update safety | Confirmed | `--update-baseline` refuses new keys unless `--accept-new` | `check-database-schema.test.mjs` |
| CI and test wiring | Confirmed | Workflow runs `pnpm check:database` and `pnpm test:scripts`, with path triggers; `test:scripts` added to root `package.json` | n/a |

Newly detected existing violations added to `scripts/database-schema-baseline.json` (none are mine):
`tenant-nullable` AiModelAlias.tenantId, AiModelObservation.tenantId, GuidanceArtifact.organizationId;
`tenant-unique` ReleaseUnit, WorkflowState; 58 `state-check` entries for the extra state names and for CHECKs
that a later migration dropped (including `Issue.status`).

### Commands (Work 1)

| Command | Exit |
| --- | --- |
| `node --test scripts/check-database-schema.test.mjs scripts/guard-migrate.test.mjs` | 0 (21 pass) |
| `node scripts/check-database-schema.mjs` | 0 (704 known violations) |
| `vitest run` guidance, preferences ID tests and `providers/provider-ids.test.ts` (one at a time, `--maxWorkers=1`) | 0 each |

## Work 2: audit-a section 6 and Batch C (daemon)

| Finding | Verdict | Fix | Test |
| --- | --- | --- | --- |
| Headroom missing from doctor and fleet output | Confirmed (`maxWorkers` had no caller in either) | Daemon `status` now returns `headroom` (workers running, limit, available MB); `eight76 daemon status` prints it; new `eight76 fleet status` prints it for this machine (`formatHeadroom` in `sdk/src/agent-daemon/format.ts`). `eight76 doctor` lives in `cli/src/cli.ts`, not mine: see next worker | `fleet-command.test.ts` (3), `format.test.ts`, `engine-admission.test.ts` (headroom) |
| Attached workers not counted toward the cap | Confirmed (`managed && running` only) | Cap counts every running worker: managed, or attached with a parent Execution or Brief (`isWorker`). A root session is not a worker and is not counted. Memory reserve still covers only just-started managed workers | `engine-admission.test.ts` (attached counts, root does not) |
| `--after` on an unknown Execution launched at once | Confirmed (`!dependency` meant terminal) | An Execution this daemon never saw holds the launch until the server reports it ended (`endedAt` or state `ended`); an unreadable one holds | `engine-admission.test.ts` (never saw, cannot read, ended starts) |
| systemd scope skipped when `PROJECTS_DAEMON_DIR` is set (custom home) | Confirmed | Gate removed; scope support is detected from the environment as for any daemon | `client.test.ts` |
| Unset variables: `UnsetEnvironment` names only, prefix variables (`CLAUDE_CODE_*`, `PROJECTS_WORKER_*`) survive in the service | Confirmed | systemd cannot unset by prefix, so the daemon entry calls new `dropSessionEnv(process.env)` on start; unit comment says so | `clean-env.test.ts` |
| `wait --any` with no children looped to the timeout | Confirmed | A parent with no live child (API or daemon) returns exit 2 at once | `commands.test.ts` |
| Stale comment: `watchServerCancel` said Issue close stops workers | Confirmed (code already follows PROJ-107) | Comment corrected | n/a |
| `delegations.ts:506` hardcoded English framing string (`TODO(guidance)`) | Not changed: belongs to the guidance seed (server and guidance sync), outside my paths | none | none |
| Live foxy-boxy checks (cap queues, daemon kill, worker kill) | Not run: the brief forbids touching the real daemon or systemd | none | none |

### Commands (Work 2), one file at a time, `--maxWorkers=1`, `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID`

| Command | Exit |
| --- | --- |
| `vitest run src/daemon/engine-admission.test.ts` (cli) | 0 (5 pass) |
| `vitest run src/daemon/fleet-command.test.ts` | 0 (10 pass) |
| `vitest run src/daemon/commands.test.ts` | 0 (15 pass) |
| `vitest run src/daemon/service.test.ts` | 0 (4 pass) |
| `vitest run src/daemon/engine.test.ts` | 0 (31 pass) |
| `vitest run src/daemon/queue-admission.test.ts` | 0 (6 pass) |
| `vitest run src/agent-daemon/{clean-env,client,format}.test.ts` (sdk, one each) | 0 (2, 8, 9 pass) |
| `NODE_OPTIONS=--max-old-space-size=3072 npx tsc --noEmit` (cli) | 0 |
| `prettier --check` on changed files | `engine.ts`, `commands.ts`, `commands.test.ts`, `protocol.ts` already failed at HEAD; I did not reformat them to avoid unrelated churn. Files I created or whose lines were clean pass |

## Not done / for the next worker

- Non-time-ordered IDs outside my paths: `delivery.historical-repository.ts`, `delivery.machine-service.ts`, `software.obligation-repository.ts` (`apps/api/src/modules/{delivery,software}`).
- PROJ-107 server side (`agent-session.repository.ts` auto-cancel on Issue close).
- `cli/src/daemon/local-tools-refresh*` is the other worker's.
- `eight76 doctor` headroom: add `status.headroom` (already returned by the daemon `status` call, formatted by `formatHeadroom`) to `commandDoctor` in `cli/src/cli.ts`.
- PROJ-107 server side and the `delegations.ts` English framing string (guidance seed).
- Live foxy-boxy verification by the orchestrator.

---

## Second round

Addresses every finding from `plans/software-understanding/reports/review-db1-report.md` (B1–B4, S1–S7, N1–N3) and corrects the first round's inaccurate claims.

### Corrections to earlier report claims

- **`seed-local-admin.ts` (previously dismissed as "Wrong at this tree"):** Confirmed present at `apps/api/src/scripts/seed-local-admin.ts:31,41` (wired by `apps/api/package.json:27`), still using `randomUUID()` for `user_` and `mem_`. Fixed below (S5).
- **Storage `file_` IDs and `resourceLinks`:** First round switched `storage-client.ts` to 32-hex `file_` without updating the 36-char regexes in `storage/local.ts` and `storage/s3.ts`, breaking all local disk and S3 uploads (`local.test.ts` 4/4 failed, `s3.test.ts` 6/11 failed — neither suite had been run). It also preserved `rl_` instead of `rlink_` (`resourceLinkSchema`). Fixed below (B1, S5).
- **Guidance/provider prefixes and ID tests:** First round wrote `ver_` instead of already-registered `verchk_` (`ids.ts:148`) for `Verification`, left new prefixes unregistered in `apps/api/src/platform/ids.ts`, collided `evt_` with Core's `event: 'evt'`, grepped instead of executing providers in `provider-ids.test.ts`, and swallowed Zod errors via `.catch(() => undefined)` in guidance/preferences ID tests (skipping `draft`/`release`/`promote`). Fixed below (S5, S6).
- **SQL `CHECK` detection and extension checks:** Regex-based CHECK parsing had both false passes (`OR col = '...'`, `NOT IN`, non-literal `= ANY(col)`, block comments) and false failures (unnamed constraint overwrite, ignored table/column/constraint renames, `DROP col` without `COLUMN`, `--`/`;` in strings, unquoted identifier case). Also empty `--extensions-dir` exited 0 and `check-database-schema.test.mjs` failed when `PROJECTS_SCHEMA_EXTENSIONS_REQUIRED=1` was set. Fixed below (S3, S6, N3).
- **Daemon admission, counting, scopes, `wait --any`, and env cleanup:** First round double-counted launched/attached workers on hook `watch.register` and let same-PID sub-session hooks flip root sessions into workers (B2); raced across `await` in `admitQueued()` (B3); held forever on terminal remote `processStatus`, unreadable API, or nonexistent `--after` IDs (B4); ran sequential uncached dependency HTTP calls holding `admitRunning` (S1); caused temp/test daemons to invoke host `systemd-run` while the new scope test passed without the fix on non-systemd hosts (S2); aborted `wait --any` on a single transient API or daemon error (S4); and stripped host `CLAUDE_CODE_*` deployment settings while omitting `PROJECTS_OFFLINE_EXECUTION_ID`, `CLAUDE_SESSION_ID`, and `CLAUDE_ENV_FILE`, with duplicated env cleanup across `main.ts` and `commands.ts` (S7, N1). Fixed below.

### Findings confirmed and fixed

| ID | Verdict | Fix | Test (fails without fix) |
| --- | --- | --- | --- |
| **B1** | Confirmed | Added shared `isStorageFileId()` in `apps/api/src/providers/storage/storage-client.ts` accepting both 32-hex UUIDv7 `file_<32hex>` and legacy hyphenated `file_<8-4-4-4-12>`, wired into `local.ts` (`storagePath`, `verifyLocalStorageUrl`) and `s3.ts` (`objectKey`). Audited all consumers across `apps`, `sdk`, `mcp`, `cli`, `src` (`files.ts`, `uploads.ts`, `resource-links.ts`, `document-templates/schema.ts`, `attachments.ts`, `payment-mode.schema.ts`, `local-access.routes.ts`). | `apps/api/src/providers/storage/local.test.ts` (5/5, including legacy hyphenated read/verify/delete), `apps/api/src/providers/storage/s3.test.ts` (12/12, including 32-hex + legacy hyphenated `objectKey`, read URL, and delete). |
| **B2** | Confirmed | Deduplicated `engine.register()` against existing live `exec:<id>` entries, matching `(pid, startTime)` managed entries, and same-`executionId` attached entries (recording `pidExecutionAliases` for `executionOf()`); protected explicitly registered root sessions (`scanOnlyEntries`, `differentExecution`, `differentNative`, `childOfKnown`) from being mutated into workers by same-PID in-process sub-agent hooks; deduplicated `runningWorkerCount()` by both `executionId` and `(pid, startTime)` for `admitQueued()` and `headroom()`; fixed `markSharedTree()` to ignore same-execution / same-PID entries. | `cli/src/daemon/engine-admission.test.ts`: managed worker + hook `watch.register` counts once and keeps `sharedTree: false`; attached tmux worker + child harness PID counts once; root session + same-PID sub-agent hooks stay uncounted (`workers: 0`) and never mutate `parentExecutionId`/`briefId`. |
| **B3** | Confirmed | Re-checked `this.stopped`, `isDraining`, `entry.phase === 'queued'`, dependencies, and fresh capacity after every `await` in `admitEntry()`; added synchronous `spawning` slot reservation across `spawn()`; re-checked `stopped`/`draining`/`phase`/`maxWorkers` inside `spawn()` before `spawnManaged()` and terminated the child immediately if cancelled/stopped mid-spawn. | `cli/src/daemon/engine-admission.test.ts`: cancel during dependency await does not resurrect worker; `stop()` during await does not spawn; attached worker registering during await prevents exceeding `maxWorkers`. |
| **B4** | Confirmed | Added `SessionLookupResult` (`found` / `not_found` / `unreadable`) and `sessionLookup()` in `cli/src/daemon/api.ts`; treated remote terminal `processStatus` (`lost`, `exited`, `cancelled`, `startup_failed`) as releasing `--after` even before `endedAt` is populated; failed launches immediately (`cause: 'dependency-failed'`, `runtimeStatus: 'startup_failed'`) on `not_found`; held with an explicit `cannot read from server: <reason>` message on `unreadable` and failed after `timing.dependencyUnreadableMs` (default 10 minutes). | `cli/src/daemon/api.test.ts` (`sessionLookup` found/not_found/unreadable); `cli/src/daemon/engine-admission.test.ts` (all 4 terminal `processStatus` values release launch; `not_found` fails immediately; `unreadable` holds with reason and fails after `dependencyUnreadableMs`). |
| **S1** | Confirmed | Replaced sequential per-entry dependency HTTP calls and global `admitRunning` blocking with: permanent `endedRemoteDeps` cache of terminal remote dependencies, shared in-flight `depInFlight` deduplication, concurrent `resolveRemoteDependencies()` prefetch in `admitQueued()`, and direct per-entry `admitEntry(entry)` in `launch()` so unrelated launches never wait behind other entries' slow `--after` HTTP lookups. | `cli/src/daemon/engine-admission.test.ts`: 4 queued workers on 2 deps perform 2 parallel lookups (not 8); terminal `dep1` is not re-queried on next tick; unrelated `launch()` starts immediately while `admitQueued()` awaits a hanging remote dependency. |
| **S2** | Confirmed | Added `isIsolatedDaemonEnv(env)` and injectable `detectScope` in `sdk/src/agent-daemon/client.ts`: keeps transient `systemd-run --scope` for custom-`HOME` profiles whose `PROJECTS_DAEMON_DIR` points to a real daemon directory (e.g. `/home/host/.876/daemon`), while keeping temp (`tmpdir()`/`TMPDIR`), test (`VITEST`/`NODE_ENV=test`), and `PROJECTS_DAEMON_SCOPE=off` daemons out of host systemd scopes. | `sdk/src/agent-daemon/client.test.ts`: deterministic tests using `detectScope` + `fakeSpawn` (fails without fix on every OS/host) covering custom-HOME non-temp `PROJECTS_DAEMON_DIR` (uses `systemd-run`), temp/test/`PROJECTS_DAEMON_SCOPE=off` isolation (direct spawn, never `systemd-run`), and `fails open` without invoking host `systemd-run`. |
| **S3** | Confirmed | Replaced regex CHECK scanning in `scripts/check-database-schema.mjs` with a zero-dependency PostgreSQL tokenizer (`tokenizeSql`) + DDL/statement parser (`analyzeMigrationChecks`) + sound propositional CHECK analyzer (`analyzeCheckExpression`): strips `--` and nested `/* ... */` comments, handles `'...'`/`E'...'`/`$tag$...$tag$` strings, folds unquoted identifiers to lowercase, allocates non-colliding unnamed constraint names, tracks `RENAME TO`, `RENAME [COLUMN]`, `RENAME CONSTRAINT`, `DROP [COLUMN]` (with optional `COLUMN`), `DROP CONSTRAINT`, and `DROP TABLE`, and proves value-list coverage across `AND`/`OR`/`IS NULL` while rejecting `NOT`, `NOT IN`, `CASE`, non-literal `ANY(col)`, and unguarded `OR` branches. | `scripts/check-database-schema.test.mjs` (20/20): tests for every false-pass and false-failure case listed in S3 plus real-migration baseline check. |
| **S4** | Confirmed | Updated `commandWait --any` in `cli/src/daemon/commands.ts` to exit early only when `parentSession !== null` confirmed zero live API children **and** the local daemon `children` RPC succeeded with zero live local children. | `cli/src/daemon/commands.test.ts`: transient initial API error enters poll loop and succeeds when remote child finishes; unreachable local daemon during restart does not abort early. |
| **S5** | Confirmed | Used `generateId('verification')` (`verchk_`) in `guidance.repository.ts:786`; switched `storage-client.ts` resource links from `rl_` to `rlink_` (`generateId('localResourceLink')`, matching `resourceLinkSchema`/`deletedResourceLinkSchema`); registered all new Projects/local-provider prefixes in `apps/api/src/platform/ids.ts` (`gdnc_`, `gdrv_`, `gdau_`, `gdex_`, `pref_`, `prefaud_`, `file_`, `upl_`, `ver_`, `rlink_`, `il_`, `ext_`, `cal_`, `wevt_`, `rem_`, `evp_`, `rrl_`, avoiding collision with Core `event: 'evt'`); used Core's `generateId` for `user`/`membership`/`session`/`invoice`; replaced `randomUUID()` in `apps/api/src/scripts/seed-local-admin.ts` with `createLocalAdminIds()` using Core UUIDv7 `user_`/`mem_`. | `apps/api/src/modules/guidance/guidance.repository.ids.test.ts` (asserts `verchk_`), `apps/api/src/providers/provider-ids.test.ts` (invokes every local provider + `createLocalAdminIds()`, validates `rlink_` via `resourceLinkSchema`), `apps/api/src/providers/storage/local.test.ts` (validates `resourceLinkSchema` & `deletedResourceLinkSchema`). |
| **S6** | Confirmed | Rewrote `provider-ids.test.ts` to invoke every local provider (`billingLocal`, `createLocalSession`, `completeOidcSignIn`, `storageLocal`, `storageS3`, `workLocal`, `createLocalAdminIds`) and verify UUIDv7 format, prefixes, and monotonicity (plus keeping the source scan covering `seed-local-admin.ts`); removed `.catch(() => undefined)` in `guidance.repository.ids.test.ts` and `preferences.repository.ids.test.ts` with schema-valid mocks and added coverage for `draft()`, `release()`, and `promote()`; added `env` parameter to `run()` in `check-database-schema.mjs` so tests isolate outer `PROJECTS_SCHEMA_EXTENSIONS_*` env vars; errored when `--extensions-dir` exists but contains zero Prisma models. | `provider-ids.test.ts` (5/5), `guidance.repository.ids.test.ts` (1/1), `preferences.repository.ids.test.ts` (1/1), `check-database-schema.test.mjs` run with `PROJECTS_SCHEMA_EXTENSIONS_REQUIRED=1` (20/20, including empty `--extensions-dir` test). |
| **S7** | Confirmed | Removed blanket `CLAUDE_CODE_` from `SESSION_ENV_PREFIXES` in `sdk/src/agent-daemon/clean-env.ts` (keeping `PROJECTS_WORKER_`), added explicit per-session names (`CLAUDE_SESSION_ID`, `CLAUDE_ENV_FILE`, `CLAUDE_CODE_SESSION_ID`, `CLAUDE_CODE_ENTRYPOINT`, `CLAUDE_CODE_SSE_PORT`, `CLAUDE_CODE_EXECPATH`, `CLAUDE_CODE_MODEL`, `CLAUDE_CODE_EFFORT`, `PROJECTS_OFFLINE_EXECUTION_ID`) to `SESSION_ENV_NAMES` so host deployment `CLAUDE_CODE_*` vars survive and systemd `UnsetEnvironment=` unsets the session names too; updated `cli/src/daemon/service.ts` comment. | `sdk/src/agent-daemon/clean-env.test.ts` (2/2), `cli/src/daemon/service.test.ts` (4/4). |
| **N1** | Confirmed | Removed duplicate `dropSessionEnv(process.env)` from `cli/src/daemon/main.ts` and replaced inline stripping in `cli/src/daemon/commands.ts` (`case 'run'`) with a single `dropSessionEnv(process.env)` call. | `cli/src/daemon/commands.test.ts` (`strips session env vars inside daemon run while preserving host CLAUDE_CODE_* settings`). |
| **N2** | Confirmed | Added `headroom` assertion to `daemon status --json` and added human-readable `daemon status` headroom output assertion (`workers 0 (no limit set), 8192 MB available`) in `cli/src/daemon/commands.test.ts`. | `cli/src/daemon/commands.test.ts` (18/18). |
| **N3** | Confirmed | Added documented exemption mechanism in `scripts/check-database-schema.mjs` (`// @schema-check-ignore <rule>: <reason>`, `OPEN_STRING_FIELDS` for `mimeType`/`contentType`/`mediaType`, and `NULLABLE_GLOBAL_TENANT_COLUMNS` verified against live migration CHECKs); updated `.agents/rules/database-schema.md` to name all 12 state-column suffixes and document exemptions; added `push` (`branches: [main]`) trigger, `scripts/compose-prisma-schema.mjs` path trigger, and non-empty `PROJECTS_MIGRATION_BASE` fallback in `.github/workflows/projects-migrations.yml`. | `scripts/check-database-schema.test.mjs` (`documented exemptions`), `node scripts/check-database-schema.mjs` (0 new, 0 stale, 700 known). |

### Baseline explanation (S3 & N3 on real migrations)

Running the new SQL tokenizer/parser on all real migrations under `apps/api/prisma/migrations/` changed `scripts/database-schema-baseline.json` from **704** to **700** entries (**0 added, 4 removed**):
- **Removed (4 stale entries, all N3 documented non-violations):**
  1. `tenant-nullable:AiModelAlias.tenantId` — intentionally nullable for global/harness rows, verified against live migration `CHECK` in `20261011100000_ai_runtime_catalogue_integrity`.
  2. `tenant-nullable:AiModelObservation.tenantId` — intentionally nullable for global catalog observations, verified against live migration `CHECK` in `20261011100000_ai_runtime_catalogue_integrity`.
  3. `tenant-nullable:GuidanceArtifact.organizationId` — intentionally nullable for platform/system guidance, verified against live migration `CHECK` in `20261108090000_guidance_tenant_scopes`.
  4. `state-check:AgentTranscript.mimeType` — open IANA media-type string (`OPEN_STRING_FIELDS`), not a finite state enum.
- **No `state-check` entries added or falsely dropped:** Bogus regex artifacts (`projects_software_statements.NOT`, `projects_docs_revisions.NOT`, `projects_plan_supersessions.successor_id`) are no longer emitted by `checkedColumns()`. In `20261023090000_teams_foundation`, `granted_role` still passes via its dedicated `CHECK (granted_role IN ('owner', 'member'))` rather than the separate `source_type <> 'org_group' OR granted_role = 'member'` guard. Renamed tables (`projects_briefs`, `projects_decisions`, etc.) retain all live CHECKs across `RENAME TO`/`RENAME COLUMN`, and pre-existing baselined renamed tables (`projects_runs`, `projects_executions`, `projects_goals`, `projects_verifications`) genuinely lack status CHECKs in migrations.

### Commands and exit codes (Second round)

All test runs used one file at a time, `--maxWorkers=1`, and `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID` (no real daemon, no real systemd scope, no database, no `.env`).

| Command | Exit | Observed Result |
| --- | ---: | --- |
| `node scripts/check-database-schema.mjs` | 0 | ok (700 known violations in the baseline) |
| `PROJECTS_SCHEMA_EXTENSIONS_REQUIRED=1 node --test scripts/check-database-schema.test.mjs` | 0 | 20 passed, 0 failed |
| `node --test scripts/guard-migrate.test.mjs` | 0 | 3 passed, 0 failed |
| `node --test scripts/compose-prisma-schema.test.mjs` | 0 | 13 passed, 0 failed |
| `node --test scripts/eslint-delivery-outcome.test.mjs` | 0 | 1 passed, 0 failed |
| `node --test scripts/check-instructions.test.mjs` | 1 | 10 passed, 1 pre-existing feature-branch failure (`plans/` contains unmerged plan folders: `goal-deletion`, `harness-model-discovery`, `projects-database-foundations`, `software-understanding`) |
| `node scripts/check-instructions.mjs` | 0 | 57 rule files, 7 indexes, 0 local instruction files |
| `sdk/src/agent-daemon/*.test.ts` (all 6 files, one at a time) | 0 each | `account-ref` 8, `clean-env` 2, `client` 9, `format` 9, `http-api` 4, `protocol` 3 — all passed |
| `apps/api/src/platform/**/*.test.ts` (all 5 files, one at a time) | 0 each | `core-groups` 3, `ids` 3, `ssrf-hardening` 43, `webhook-transport` 14, `workspace-membership` 4 — all passed |
| `apps/api/src/modules/guidance/*.test.ts` (all 8 non-DB files, one at a time) | 0 each | `deliver` 7, `instruction-archive` 11, `model-guidance` 19, `permissions` 11, `repository.ids` 1, `repository` 5, `service` 28, `sync` 5 — all passed (`guidance.integration.test.ts` not run: DB-gated) |
| `apps/api/src/modules/preferences/preferences.repository.ids.test.ts` | 0 | 1 passed |
| `apps/api/src/modules/preferences/preferences.service.test.ts` | 1 | 22 passed, 2 pre-existing unrelated failures (`preferenceDefinitions` length expected 28, received 44 — `sdk/src` catalog outside allowed paths) |
| `apps/api/src/providers/**/*.test.ts` (all 16 non-MinIO files, one at a time) | 0 each | `billing/local` 4, `entitlements/local` 3, `entitlements/selection` 2, `flags/local` 2, `identity/local-service` 3, `identity/local` 8, `identity/oidc` 13, `preference-policy/local` 1, `provider-ids` 5, `runtime-features/local` 1, `storage/local` 5, `storage/s3` 12, `__tests__/github-issues` 27, `__tests__/registry` 6, `time/local` 6, `work/local` 3 — all passed (`s3.minio.test.ts` not run: requires live MinIO) |
| `cli/src/daemon/**/*.test.ts` excluding `local-tools-refresh*` (all 75 files, one at a time) | 0 each | **75/75 test files passed** (including `api` 14, `classify` 23, `commands` 18, `engine-admission` 13, `engine` 31, `fleet-command` 10, `service` 4, `daemon.integration` 12, and all 5 `__tests__/*.integration.test.ts`) |
| `cd sdk && NODE_OPTIONS=--max-old-space-size=3072 npx tsc --noEmit` | 0 | Clean |
| `cd cli && NODE_OPTIONS=--max-old-space-size=3072 npx tsc --noEmit` | 0 | Clean |
| `cd apps/api && NODE_OPTIONS=--max-old-space-size=3072 npx tsc --noEmit` | 134 | OOM at 3 GB heap (and pre-existing PROJ-162 API type errors exist outside scope); all edited `apps/api` files verified via Vitest execution |
| `npx prettier --write` on rewritten/created files | 0 | Formatted cleanly; pre-existing unformatted files (`engine.ts`, `commands.ts`, `commands.test.ts`, `guidance.repository.ts`, `work/local.ts`, `classify.ts`) left without unrelated formatting churn |

### Not done / for the next worker (Second round)

- Pre-existing unrelated test failures outside allowed paths: `apps/api/src/modules/preferences/preferences.service.test.ts` (expects 28 preference definitions vs 44 in `sdk/src`) and `scripts/check-instructions.test.mjs` (`plans/` folders expected to be removed before merge).
- DB-gated `apps/api/src/modules/guidance/guidance.integration.test.ts`, live MinIO `apps/api/src/providers/storage/s3.minio.test.ts`, full `apps/api` `tsc --noEmit` (OOM at 3 GB / PROJ-162), and live `foxy-boxy` daemon/systemd checks remain for the orchestrator.
- Previously listed out-of-scope items remain unchanged (`eight76 doctor` headroom in `cli/src/cli.ts`, non-time-ordered IDs in `apps/api/src/modules/{delivery,software}`, PROJ-107 server side, `delegations.ts:506` guidance seed string, `cli/src/daemon/local-tools-refresh*`).


---

## Third round

Fixes the second-round regression where `sdk/src/agent-daemon/clean-env.ts` stopped stripping `CLAUDE_CODE_*` by prefix and kept `CLAUDE_CODE_OAUTH_TOKEN`.

### Finding and fix

| Finding | Verdict | Fix | Test (failed without fix) |
| --- | --- | --- | --- |
| Second round stopped stripping `CLAUDE_CODE_*` by prefix and kept `CLAUDE_CODE_OAUTH_TOKEN` | Confirmed (`SESSION_ENV_PREFIXES` only had `PROJECTS_WORKER_`, `CLAUDE_CODE_OAUTH_TOKEN` was absent from `SESSION_ENV_NAMES` and kept by `clean-env.test.ts`) | Restored `CLAUDE_CODE_` alongside `PROJECTS_WORKER_` in `SESSION_ENV_PREFIXES`, added `CLAUDE_CODE_OAUTH_TOKEN` to `SESSION_ENV_NAMES` (so systemd `UnsetEnvironment=` drops it at unit start too), added explicit `KEPT_CLAUDE_CODE_ENV_NAMES` allowlist (`CLAUDE_CODE_USE_VERTEX`, `CLAUDE_CODE_USE_BEDROCK`, `CLAUDE_CODE_USE_FOUNDRY`, `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC`, `CLAUDE_CODE_GIT_BASH_PATH` — never a token), and updated the `UnsetEnvironment=` comment in `cli/src/daemon/service.ts` to document prefix stripping for `CLAUDE_CODE_*` (except host deployment settings) and `PROJECTS_WORKER_*`. | `sdk/src/agent-daemon/clean-env.test.ts` (failed 2/2 before fix: `CLAUDE_CODE_OAUTH_TOKEN` and `CLAUDE_CODE_X` leaked in both `cleanDaemonEnv` and `dropSessionEnv`; passes 2/2 after fix), `cli/src/daemon/service.test.ts` (failed 1/4 before fix: `UnsetEnvironment=` lacked `CLAUDE_CODE_OAUTH_TOKEN` and comment omitted `CLAUDE_CODE_*`; passes 4/4 after fix, asserting all 5 kept deployment settings remain absent from `UnsetEnvironment=`). |
| Check whether `ANTHROPIC_API_KEY` and `ANTHROPIC_AUTH_TOKEN` were stripped before this branch | Not stripped before this branch (not added) | Verified against merge-base `38668ae4605d3ff77a7d0745a5ef9a2bdb6a144f` (`main`) and git history: `sdk/src/agent-daemon/clean-env.ts` did not exist before this branch, `ANTHROPIC_AUTH_TOKEN` never appears in the repository, and `ANTHROPIC_API_KEY` appears only in test fixtures (`accounts.test.ts`, `observer.test.ts`, `profiles.test.ts`, `delivery.machine.test.ts`) — neither was stripped in `child-env.ts`, `client.ts`, `service.ts`, `offline-launch.ts`, or `run-command.ts`. Left unstripped per brief and reported here. | n/a |

### Commands and exit codes (Third round)

All test runs used one file at a time, `--maxWorkers=1`, and `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID`.

| Command | Exit | Observed Result |
| --- | ---: | --- |
| Pre-fix failure check: `(cd sdk && env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID npx vitest run src/agent-daemon/clean-env.test.ts --maxWorkers=1)` | 1 | 2 failed (`CLAUDE_CODE_OAUTH_TOKEN` and `CLAUDE_CODE_X` leaked in `cleanDaemonEnv` and `dropSessionEnv`) |
| Pre-fix failure check: `(cd cli && env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID npx vitest run src/daemon/service.test.ts --maxWorkers=1)` | 1 | 1 failed, 3 passed (`UnsetEnvironment=` lacked `CLAUDE_CODE_OAUTH_TOKEN`) |
| `(cd sdk && env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID npx vitest run src/agent-daemon/account-ref.test.ts --maxWorkers=1)` | 0 | 2 passed |
| `(cd sdk && env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID npx vitest run src/agent-daemon/clean-env.test.ts --maxWorkers=1)` | 0 | 2 passed |
| `(cd sdk && env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID npx vitest run src/agent-daemon/client.test.ts --maxWorkers=1)` | 0 | 9 passed |
| `(cd sdk && env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID npx vitest run src/agent-daemon/format.test.ts --maxWorkers=1)` | 0 | 9 passed |
| `(cd sdk && env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID npx vitest run src/agent-daemon/http-api.test.ts --maxWorkers=1)` | 0 | 4 passed |
| `(cd sdk && env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID npx vitest run src/agent-daemon/protocol.test.ts --maxWorkers=1)` | 0 | 3 passed |
| `(cd cli && env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID npx vitest run src/daemon/service.test.ts --maxWorkers=1)` | 0 | 4 passed |
| `npx prettier --check sdk/src/agent-daemon/clean-env.ts sdk/src/agent-daemon/clean-env.test.ts cli/src/daemon/service.ts cli/src/daemon/service.test.ts` | 0 | All matched files use Prettier code style |
| `(cd sdk && NODE_OPTIONS=--max-old-space-size=3072 npx tsc --noEmit)` | 0 | Clean |
| `(cd cli && NODE_OPTIONS=--max-old-space-size=3072 npx tsc --noEmit)` | 0 | Clean |

### Not done / notes (Third round)

- `ANTHROPIC_API_KEY` and `ANTHROPIC_AUTH_TOKEN` were not stripped before this branch and therefore remain unstripped. If multi-account hosts ever set `ANTHROPIC_API_KEY` or `ANTHROPIC_AUTH_TOKEN` in a caller session environment, stripping them would require a separate explicit decision (making sure hosts relying on a shared systemd-level API key are not broken).
- Live systemd/daemon verification on host remains for the orchestrator (brief forbids touching the real daemon or systemd).
