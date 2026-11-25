# Second Review: Database Phase 1 and Daemon Fixes

**Scope:** Every changed and new file in `git diff HEAD` (plus untracked new files) under `scripts`, `.agents/rules`, `.github`, `package.json`, `apps/api/src/modules/{guidance,preferences}`, `apps/api/src/providers`, `cli/src/daemon` (excluding `local-tools-refresh*`), and `sdk/src/agent-daemon`.

**Judged against:**
- `plans/projects-database-foundations/briefs/01-rules-ids-and-guard.md`
- `plans/software-understanding/briefs/01-workers-survive.md`
- `plans/software-understanding/reports/fix-db1-workers-report.md` (treated as claims, verified against code and tests)

**Verdict:** Changes requested (4 Blockers, 7 Should fix, 3 Nits).

---

## Blocker

### B1. Storage `file_` UUIDv7 change breaks 100% of local disk and S3 file uploads
- **Where:** `apps/api/src/providers/storage/storage-client.ts:135`, `apps/api/src/providers/storage/local.ts:16,47`, `apps/api/src/providers/storage/s3.ts:67`
- **Issue:** `storage-client.ts:135` switched file IDs from `` `file_${randomUUID()}` `` (36 hyphenated UUID characters after `file_`) to `createPrefixedId('file')` (32 lowercase hex characters after `file_`, no hyphens). Both byte stores still require exactly 36 characters via `/^file_[a-f0-9-]{36}$/` in `local.ts:16` (`storagePath`), `local.ts:47` (`verifyLocalStorageUrl`), and `s3.ts:67` (`objectKey`).
- **Failure scenario:** Any `uploads.create()` call on `storageLocal` or `storageS3` calls `store.assertReady(id)` / `store.uploadUrl(id, ...)` with a 37-char `file_<32hex>` ID and throws `Error: Invalid local file identifier.` (`local.ts:17`) or `Error: Invalid file identifier.` (`s3.ts:68`). `verifyLocalStorageUrl` also rejects every signed URL minted for a new file. Observed directly: `apps/api/src/providers/storage/local.test.ts` fails 4/4 and `apps/api/src/providers/storage/s3.test.ts` fails 6/11. When updating those regexes, keep accepting existing stored 36-char hyphenated `file_<uuid>` IDs alongside the new 32-hex shape so existing files remain readable and deletable.

### B2. Launched workers are counted twice against `maxWorkers`, and same-PID sub-session hooks can permanently misclassify a root session as a worker
- **Where:** `cli/src/daemon/engine.ts:276-277, 595-660, 755, 885-887, 980-982` (interacting with `cli/src/integration/hook-run.ts:927-941, 1107-1118`, `cli/src/daemon/delegations.ts:794,797`, and `cli/src/daemon/run-command.ts:836-844`)
- **Issue:**
  1. `engine.launch()` stores managed workers under key `exec:<executionId>` (`engine.ts:755`, `managed: true`), whereas `engine.register()` stores watched processes under `pid:<pid>:<startTime>` (`engine.ts:596`, `managed: false`) without checking whether an `exec:<executionId>` or matching `(pid, startTime)` entry already exists.
  2. `admitQueued()` (`engine.ts:885-887`) and `headroom()` (`engine.ts:980-982`) count `this.entries().filter((other) => isWorker(other) && other.phase === 'running').length` without deduplicating by `executionId` or `(pid, startTime)`.
  3. In `engine.register()` (`engine.ts:607-618`), if an entry already exists for `pid:<pid>:<startTime>` with `parentExecutionId: null` (a root session), any subsequent `watch.register` for the same PID carrying `parentExecutionId` patches `known.parentExecutionId`, flipping `isWorker(root)` to `true`.
- **Failure scenario (double count):** On a machine with `maxWorkers = 2`, the daemon launches one worker (`exec:agex_1`, `managed: true`, `PROJECTS_EXECUTION_ID=agex_1`, `PROJECTS_BRIEF_ID=impbrf_1`). When that worker's `SessionStart` hook (`hook-run.ts:927-941`, for any harness without a pre-existing `tapped` marker such as Gemini, Cursor, or before `TapRunner` writes `tapped`) or `projects_session` hook (`hook-run.ts:1107-1118`) calls `watch.register`, `engine.register()` inserts a second running entry `pid:<pid>:<startTime>` with `briefId: 'impbrf_1'`. Both entries satisfy `isWorker && running`, so `workersRunning.length` becomes `2` and blocks the second worker with `"2 workers running, this machine allows 2"` (and `headroom()` reports `2 of 1` when `maxWorkers = 1`). `markSharedTree()` (`engine.ts:721-736`) also sees both entries in the same repo and falsely marks the solo worker as `sharedTree: true`. The same double count occurs for `eight76 run --attach` (`run-command.ts:836`) whenever the tmux pane shell PID differs from the child harness PID registered by `SessionStart`.
- **Failure scenario (root session / in-process sub-session pollution):** A root orchestrator session is registered at `pid:<p>:<t>` (`parentExecutionId: null`, not counted). If a child/in-process session sharing that harness PID fires `SessionStart` with `parent_session_id` or `PROJECTS_PARENT_SESSION` set, `watchWithDaemon` sends `parentExecutionId` for the same `(pid, startTime)`. `engine.register()` patches `known.parentExecutionId`, permanently turning the root session into a counted worker (consuming a `maxWorkers` slot for its entire lifetime and making it owe a recovery report on exit).

### B3. Races across the new `await` in `admitQueued()` can spawn cancelled workers, spawn after `stop()`, and exceed `maxWorkers`
- **Where:** `cli/src/daemon/engine.ts:877-953, 988-1020`
- **Issue:** `admitQueued()` checks `entry.phase === 'queued'` (`line 879`) and snapshots `now`, `running`, and `workersRunning` (`lines 880-887`) **before** awaiting `this.endedDependencies(entry.launch.after)` (`line 888`), `availableMemoryMb()` (`line 893`), and `this.options.api()?.session(entry.executionId)` (`line 925`). After those awaits resolve, it never re-checks `entry.phase === 'queued'`, `this.stopped`, `isDraining`, or current `workersRunning`; and `spawn()` (`line 988`) does not check `this.stopped` or `entry.phase`.
- **Failure scenario 1 (cancelled worker resurrected):** While `admitQueued()` is awaiting `endedDependencies()` over the network (up to 3s per dependency), `engine.cancel(entry.executionId)` runs (`line 1188`), sets `entry.phase = 'exited'`, and kicks off finalization. When `endedDependencies()` finishes, `admitQueued()` still calls `await this.spawn(entry)` (`line 944`), spawning the cancelled process and overwriting `entry.phase` back to `'running'` (`line 1011`).
- **Failure scenario 2 (`maxWorkers` exceeded):** While `endedDependencies()` is awaiting the server, an attached worker registers via `engine.register()`. `decideAdmission()` evaluates the stale pre-await `workersRunning.length` and spawns an extra worker above `maxWorkers`.
- **Failure scenario 3 (orphan spawned after shutdown):** If `engine.stop()` is called while `endedDependencies()` or `api().session()` is in flight, `admitQueued()` still reaches `spawn(entry)` and starts a new OS process after the daemon has stopped.

### B4. `--after` holds launches forever when the server is unreachable, the dependency ID is unreadable/deleted, or the dependency ended with `processStatus` (`lost`/`exited`/`cancelled`/`startup_failed`) before `endedAt` is populated
- **Where:** `cli/src/daemon/engine.ts:888-922, 963-975`
- **Issue:** `endedDependencies()` (`lines 963-975`) only treats a remote Execution as terminal when `session && (session.endedAt != null || session.state === 'ended')`. Unlike `commands.ts:331-343` (`terminalLine`), it ignores terminal `session.processStatus` values (`'lost'`, `'exited'`, `'startup_failed'`, `'cancelled'`). Furthermore, `api() === null`, network errors, 404/deleted/nonexistent IDs, and auth errors all collapse to `null` and keep the launch queued indefinitely with the misleading reason `"waiting for <id>"`.
- **Failure scenario 1 (lost worker on another machine):** A dependency worker on machine B dies and its runtime binding is updated to `processStatus: 'lost'` (or `'exited'` / `'startup_failed'`), while `end-session` failed or is delayed so `endedAt` remains `null` and `state` remains `'active'`. Machine A's `endedDependencies()` never considers it ended and holds the dependent worker forever.
- **Failure scenario 2 (outage or nonexistent Execution):** If the daemon runs without credentials (`api() === null`), the API goes down, or the caller passed a deleted/wrong-org/mistyped `--after` Execution ID, the queued launch holds forever with no timeout, no distinction between unreachable API vs live dependency, and no failure signal until a daemon restart finally marks it `lost` (`engine.ts:389-393`).

---

## Should fix

### S1. Sequential per-dependency API calls inside `admitQueued()` stall admission and can time out unrelated `launch` RPCs
- **Where:** `cli/src/daemon/engine.ts:814, 869-890, 963-975`, `cli/src/daemon/api.ts:51`, `sdk/src/agent-daemon/client.ts:44`
- **Issue:** Every `admitQueued()` pass (every 15s via `admissionMs`, every 10s via `scanMs`, every `launch()`, every `finalizeEntry()`) runs `await this.endedDependencies(entry.launch.after)` sequentially for every queued entry, with one `await api()?.session(id)` per dependency (`READ_TIMEOUT_MS = 3000ms`), no deduplication across queued entries within a tick, and no caching of dependency IDs already observed as ended. Because `launch()` awaits `admitQueued()` (`line 814`), and `admitQueued()` serializes behind `this.admitRunning` (`lines 869-873`), all incoming `launch` RPCs wait behind those HTTP calls.
- **Failure scenario:** Four queued workers depend on `--after dep1 --after dep2`. When the API is slow or unreachable (3s timeout per call), a single tick executes 8 sequential requests (~24s) while holding `admitRunning`. Any unrelated `launch` RPC (with no `--after`) blocks behind `admitRunning` and exceeds `createDaemonClient`'s default 2000ms timeout (`client.ts:44`), failing the caller even though the launch was already journaled.

### S2. Removing the `PROJECTS_DAEMON_DIR` scope gate causes tests and isolated/nested daemons to invoke real host `systemd-run`, and the new test passes without the fix on non-systemd/non-root hosts
- **Where:** `sdk/src/agent-daemon/client.ts:139-142, 163-182`, `sdk/src/agent-daemon/client.test.ts:77-87, 120-143`
- **Issue:** Removing `env.PROJECTS_DAEMON_DIR ? null :` makes `ensureDaemon()` wrap any custom-directory daemon in `systemd-run --scope` whenever `detectScopeSupport(env)` succeeds (on Linux as root whenever `/run/systemd/system` exists, regardless of `env`).
- **Failure scenario 1 (unit test invokes real systemd):** `sdk/src/agent-daemon/client.test.ts:77-87` (`fails open when the daemon cannot be started`) calls real `ensureDaemon` with `env: { PROJECTS_DAEMON_DIR: dir }` and no `spawn` or `scopeSupport` override. On a Linux systemd host as root, running that unit test allocates a real transient systemd scope (`eight76-daemon-<hex>.scope`) for `/usr/bin/node .../missing.js`, which exits 1 (`ENOENT`), triggering `fallbackDirect()` (`client.ts:176-178`) and spawning `node missing.js` a second time.
- **Failure scenario 2 (escaped test / nested daemon):** Any integration test or worker starting a temporary nested daemon via `PROJECTS_DAEMON_DIR` moves the nested daemon into a peer host systemd scope outside the test/worker cgroup; if the test or parent worker crashes or is reaped, the temporary daemon survives on the host.
- **Failure scenario 3 (test passes without the fix):** `client.test.ts:120-143` sets `env = { PROJECTS_DAEMON_DIR: dir, XDG_RUNTIME_DIR: '/run/user/0' }` and asserts `expect(files[0]).toBe(detectScopeSupport(env) ? 'systemd-run' : process.execPath)`. On GitHub Actions (`ubuntu-latest`, non-root `uid=1001` where `/run/user/1001/systemd` is absent), containers without systemd, or macOS, `detectScopeSupport(env)` returns `null`, so the test asserts `process.execPath` and **passes even with the old `PROJECTS_DAEMON_DIR ? null` gate intact**.

### S3. `check-database-schema.mjs` `CHECK` parser has both false passes and false failures on real migration SQL
- **Where:** `scripts/check-database-schema.mjs:225-233, 242-325`
- **Issue (false passes):**
  - `valueListColumns()` (`lines 225-233`) treats **any** `col = '...'` match as a value-list constraint. On real migration `20261023090000_teams_foundation`, `CHECK (source_type <> 'org_group' OR granted_role = 'member')` extracts `granted_role` even though `granted_role` is unconstrained whenever `source_type <> 'org_group'`. Any new migration with `CHECK (status = 'done' OR completed_at IS NULL)`, `CHECK (NOT (status = 'bad'))`, or `CHECK (CASE WHEN status = 'x' THEN ... END)` falsely passes `state-check`.
  - `=\s*ANY\b` matches negated and non-literal `ANY` checks: on real migration `20261013143000_plan_supersession`, `NOT ("successor_id" = ANY("predecessor_ids"))` extracts `successor_id`.
  - `NOT IN (` matches `NOT` as a column identifier: on real migrations `20261022120000_docs_publication_truth` and `20261124120000_knowledge_data_model`, `"intent" NOT IN ('agreed', 'rejected') OR ...` adds `NOT` to `checked` (`projects_software_statements.NOT`, `projects_docs_revisions.NOT`).
  - Block comments (`/* ... */`) are not stripped (`line 245`), so a commented-out `/* CHECK ("status" IN ('a')) */` falsely passes.
- **Issue (false failures):**
  - **Unnamed constraint overwrite (`lines 293-301, 315-316`):** Every unnamed `CHECK` with `columns.size !== 1` uses the same key `${table}\0${table}_check`. If a `CREATE TABLE` defines an unnamed multi-column enum check (`CHECK ("from_status" IN ('a','b') AND "to_status" IN ('a','b'))`) followed by any unnamed non-enum check (`CHECK ("count" >= 0)`), `live.set` overwrites the first entry with an empty `columns` set, falsely failing `state-check` for both columns.
  - **Table/column renames ignored:** This repository has 24 `ALTER TABLE ... RENAME TO ...` and 25+ `RENAME COLUMN` statements across its migrations. Renaming a table or state column with a live `CHECK` leaves the `CHECK` registered under the old table/column name and falsely fails `state-check`.
  - **Other SQL syntax gaps:** `ALTER TABLE t DROP "status"` (valid Postgres without the optional `COLUMN` keyword) is missed by `\bDROP\s+COLUMN\b` (`line 272`); `sql.replace(/--[^\n]*/g, '')` truncates string literals containing `--`; `.split(';')` (`line 250`) splits inside string literals containing `;`; unquoted identifiers are matched case-sensitively instead of folded to lowercase as in Postgres.
- **Failure scenario:** A new migration adds `CHECK (status = 'completed' OR completed_at IS NULL)` and passes `pnpm check:database` despite allowing arbitrary invalid `status` strings whenever `completed_at` is null; or a `CREATE TABLE` combines an unnamed multi-column `CHECK` with an unnamed `CHECK (count >= 0)` and fails `pnpm check:database` despite having a valid `CHECK`.

### S4. `commandWait --any` aborts immediately on a single transient API error when waiting on remote children or while the daemon is down
- **Where:** `cli/src/daemon/commands.ts:437-462`
- **Issue:** Removing `initialChildren.length > 0 &&` at `line 446` makes `!hasLiveApiChild` true even when `parentSession` is `null` because `api?.session(parentId)` failed or timed out (`line 437`) or `api` is null.
- **Failure scenario:** An orchestrator runs `eight76 wait --any --timeout 1800000` for a worker running on another machine (or while the local daemon is restarting). A single 3s network blip causes `api.session(parentId)` to return `null` -> `initialChildren` is `[]` -> `hasLiveApiChild` is `false` -> `daemonLive` is `false` (no local child or daemon unreachable) -> `commandWait` immediately exits `2` (`timeout after 0s; children still running: 0`) instead of entering the wait/poll loop. Only exit early when `parentSession !== null` confirmed zero live API children (and the daemon call succeeded with zero live local children).

### S5. Prefix collisions/divergence and missed UUIDv4 in `apps/api/src/scripts/seed-local-admin.ts`
- **Where:** `apps/api/src/modules/guidance/guidance.repository.ts:786`, `apps/api/src/providers/storage/storage-client.ts:157, 234`, `apps/api/src/platform/ids.ts:148`, `sdk/src/shared/storage/types/resource-links.ts:7,42`, `apps/api/src/scripts/seed-local-admin.ts:31,41`, `plans/software-understanding/reports/fix-db1-workers-report.md:13`
- **Issue:**
  1. `guidance.repository.ts:786` writes `Verification` rows with `createPrefixedId('ver')` instead of `generateId('verification')` (`verchk_` in `apps/api/src/platform/ids.ts:148`), colliding with `ver_` used for Storage `file.version_id` in `storage-client.ts:157`.
  2. None of the new prefixes (`gdau`, `gdex`, `rrl`, `cal`, `evt`, `rem`, `evp`, `ext`, `il`, `rl`, `pref`, `prefaud`, `gdnc`, `gdrv`) are registered in `apps/api/src/platform/ids.ts`, contrary to `.agents/rules/database-schema.md:25`. `evt_` is already `event: 'evt'` in `sdk/src/shared/core/lib/id/index.ts:18` (while Projects' `ids.ts:65,67` uses `prjev_` and `prjrem_`).
  3. `storage-client.ts:234` emits `rl_` while `sdk/src/shared/storage/types/resource-links.ts:7,42` (`resourceLinkSchema`, `deletedResourceLinkSchema`) requires `startsWith('rlink_')` (pre-existing mismatch preserved across the UUIDv7 change).
  4. `fix-db1-workers-report.md:13` dismissed the `seed-local-admin.ts` UUIDv4 audit finding as `"Wrong at this tree"` by inspecting `apps/api/scripts/` instead of `apps/api/src/scripts/seed-local-admin.ts` (wired by `apps/api/package.json:27`), where lines 31 and 41 still generate `` `user_${randomUUID()}` `` and `` `mem_${randomUUID()}` ``.
- **Failure scenario:** `Verification` records carry two different prefixes (`ver_` vs `verchk_`), `ver_` cannot unambiguously identify entity type between `Verification` and Storage `version_id`, validating local storage links against `resourceLinkSchema` fails on `rl_`, and `pnpm local:seed-admin` continues inserting UUIDv4 hyphenated user/membership IDs alongside UUIDv7 `oidc.ts` IDs.

### S6. Test gaps and tests that pass without the fix or fail when extension env vars are set
- **Where:** `apps/api/src/providers/provider-ids.test.ts:21-28`, `apps/api/src/modules/guidance/guidance.repository.ids.test.ts:39-50`, `apps/api/src/modules/preferences/preferences.repository.ids.test.ts:37-49`, `scripts/check-database-schema.test.mjs:377-492`, `scripts/check-database-schema.mjs:572-579`
- **Issue:**
  1. `provider-ids.test.ts` only greps provider source files for `\brandomUUID\s*\(` — it never invokes any provider, never verifies UUIDv7 format/prefix/monotonicity, would pass if `randomUUID()` were replaced by `Math.random()`, and missed the complete breakage of `storage/local.ts` and `storage/s3.ts`.
  2. `guidance.repository.ids.test.ts:39-50` and `preferences.repository.ids.test.ts:37-49` swallow exceptions with `.catch(() => undefined)` (because mock rows fail Zod parsing), which would mask schema validation errors on the generated IDs; `guidance.repository.ids.test.ts` also never tests `draft()`, `release()`, or `promote()` (leaving `gdrv_` untested).
  3. `scripts/check-database-schema.test.mjs:377-492` calls `run(args, quiet)` without clearing `process.env.PROJECTS_SCHEMA_EXTENSIONS_DIR` or `PROJECTS_SCHEMA_EXTENSIONS_REQUIRED`. On any environment with either variable set (e.g., Cloud CI), `pnpm test:scripts` fails on lines 399, 434, 480, and 491.
  4. `scripts/check-database-schema.mjs:572-579` checks `models.length === 0` before loading `extensionsDir`, so `--extensions-dir <empty-dir> --require-extensions` exits 0 despite reading zero extension models (contradicting the comment at line 35).
- **Failure scenario:** Cloud CI sets `PROJECTS_SCHEMA_EXTENSIONS_REQUIRED=1` and breaks `pnpm test:scripts`; or an empty/misconfigured extension directory silently passes `--require-extensions`; or regressions in provider ID generation pass `provider-ids.test.ts` while breaking runtime providers.

### S7. `dropSessionEnv` / `cleanDaemonEnv` strips all `CLAUDE_CODE_*` host config variables while omitting `PROJECTS_OFFLINE_EXECUTION_ID` and `CLAUDE_SESSION_ID`
- **Where:** `sdk/src/agent-daemon/clean-env.ts:6-28, 48-51`, `cli/src/daemon/main.ts:12`, `cli/src/daemon/child-env.ts:7,13`
- **Issue:** `SESSION_ENV_PREFIXES` (`clean-env.ts:28`) strips every `CLAUDE_CODE_*` variable on daemon startup (`main.ts:12`), which removes host/deployment Claude Code configuration variables (`CLAUDE_CODE_USE_BEDROCK`, `CLAUDE_CODE_USE_VERTEX`, `CLAUDE_CODE_USE_FOUNDRY`, `CLAUDE_CODE_OAUTH_TOKEN`, `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC`, `CLAUDE_CODE_GIT_BASH_PATH`) if configured in the systemd user environment instead of per-profile `accounts.json`. Conversely, `SESSION_ENV_NAMES` (`clean-env.ts:6-26`) omits `PROJECTS_OFFLINE_EXECUTION_ID` (which is in `CHILD_SCOPED_VARS` at `child-env.ts:13` and read by `commands.ts:318` and `hook-run.ts:1360`), `CLAUDE_SESSION_ID`, and `CLAUDE_ENV_FILE`.
- **Failure scenario:** A machine that runs Claude Code via Vertex/Bedrock via systemd environment (`CLAUDE_CODE_USE_VERTEX=1`) has that setting wiped when the daemon starts (`main.ts:12`), causing workers without explicit profile env overrides to fail auth against the default Anthropic API; conversely, starting the daemon from an offline worker leaks `PROJECTS_OFFLINE_EXECUTION_ID` into future workers.

---

## Nit

### N1. Duplicated session-env stripping between `main.ts` and `commands.ts`
- **Where:** `cli/src/daemon/main.ts:12`, `cli/src/daemon/commands.ts:106-108`
- **Issue:** `main.ts:12` calls `dropSessionEnv(process.env)` and then immediately calls `commandDaemon(..., ['run'])`, which repeats the exact same loop inline with `cleanDaemonEnv(process.env)`.
- **Failure scenario:** Future updates to `dropSessionEnv` diverge between `dist/daemon.js` and `eight76 daemon run` via `cli.ts`.

### N2. `commands.test.ts` does not cover `daemon status` headroom output
- **Where:** `cli/src/daemon/commands.ts:263-264`, `cli/src/daemon/commands.test.ts:71-78`
- **Issue:** `commands.test.ts:71-78` only runs `daemon status --json` and asserts `{ running: true, version: 'test', outboxDepth: 0 }` without checking `headroom` or the non-JSON `formatHeadroom` output line.
- **Failure scenario:** Deleting `commands.ts:263-264` or `index.ts:632` would still pass `commands.test.ts`.

### N3. Baseline permanence, rule-doc wording drift, and CI workflow trigger gaps
- **Where:** `scripts/database-schema-baseline.json:14-18, 555`, `.agents/rules/database-schema.md:58`, `.github/workflows/projects-migrations.yml:3-16`
- **Issue:**
  1. `tenant-nullable` baselines `AiModelAlias.tenantId`, `AiModelObservation.tenantId`, and `GuidanceArtifact.organizationId`, all of which intentionally use `NULL` for global/platform rows (enforced by migration `CHECK`s); and `state-check:AgentTranscript.mimeType` (`baseline.json:555`) is an open MIME type string matched only because it ends in `Type`. Without a documented exemption mechanism, those entries can never leave the baseline. (All 63 newly added baseline entries — 3 `tenant-nullable`, 2 reversed `tenant-unique` on `ReleaseUnit` and `WorkflowState`, and 58 `state-check` entries including `Issue.status` whose initial `CHECK` was dropped in `20260904000000_work_structure` — correspond to pre-existing schema/migration state at `HEAD`.)
  2. `.agents/rules/database-schema.md:58` mentions only `"status, type or kind"` while `scripts/check-database-schema.mjs:59-60` enforces 12 suffixes (`kind, status, state, role, visibility, type, scope, intent, observed, risk, category, confidence`).
  3. `.github/workflows/projects-migrations.yml:3-16` triggers only on `pull_request` (not `push` to `main`) and omits `scripts/compose-prisma-schema.mjs` (imported by `apps/api/prisma.config.ts:3`) from `paths:`. The newly added `pnpm check:database` and `pnpm test:scripts` steps themselves use only Node built-ins and will run cleanly on a clean checkout.
- **Failure scenario:** A PR modifying `scripts/compose-prisma-schema.mjs` skips the migrations workflow; developers adding a `scope` or `confidence` column are surprised by `state-check` because the rule text only names `status, type or kind`.

---

## Brief Compliance Notes

- **Database Phase 1 (`01-rules-ids-and-guard.md`):** Rules copied and updated, `guard-migrate.mjs` refuses unconditionally with no override, `check:database` and `test:scripts` wired into `package.json` and CI; **blocked** by B1 (broken storage regexes) and should-fix items S3/S5/S6.
- **Workers Survive (`01-workers-survive.md`):** Headroom added to daemon `status` and `eight76 fleet status` (`eight76 doctor` headroom in `cli/src/cli.ts` remains for the next worker as disclosed in `fix-db1-workers-report.md`); **blocked** by B2 (double-counted workers / root misclassification), B3 (`admitQueued` await races), B4 (`--after` stuck on lost/unreachable dependencies), plus S1/S2/S4/S7. Live foxy-boxy checks remain for the orchestrator.

---

## Files Read

### Changed and new files in scope (34 of 34 read in full)
1. `.agents/rules/database-schema.md`
2. `.github/workflows/projects-migrations.yml`
3. `package.json`
4. `scripts/check-database-schema.mjs`
5. `scripts/check-database-schema.test.mjs`
6. `scripts/database-schema-baseline.json`
7. `scripts/guard-migrate.mjs`
8. `scripts/guard-migrate.test.mjs`
9. `apps/api/src/modules/guidance/guidance.repository.ts`
10. `apps/api/src/modules/guidance/guidance.repository.ids.test.ts`
11. `apps/api/src/modules/preferences/preferences.repository.ts`
12. `apps/api/src/modules/preferences/preferences.repository.ids.test.ts`
13. `apps/api/src/providers/billing/local.ts`
14. `apps/api/src/providers/identity/local-auth.ts`
15. `apps/api/src/providers/identity/oidc.ts`
16. `apps/api/src/providers/storage/storage-client.ts`
17. `apps/api/src/providers/work/local.ts`
18. `apps/api/src/providers/provider-ids.test.ts`
19. `cli/src/daemon/commands.ts`
20. `cli/src/daemon/commands.test.ts`
21. `cli/src/daemon/engine.ts`
22. `cli/src/daemon/engine-admission.test.ts`
23. `cli/src/daemon/fleet-command.ts`
24. `cli/src/daemon/fleet-command.test.ts`
25. `cli/src/daemon/index.ts`
26. `cli/src/daemon/main.ts`
27. `cli/src/daemon/service.ts`
28. `sdk/src/agent-daemon/clean-env.ts`
29. `sdk/src/agent-daemon/clean-env.test.ts`
30. `sdk/src/agent-daemon/client.ts`
31. `sdk/src/agent-daemon/client.test.ts`
32. `sdk/src/agent-daemon/format.ts`
33. `sdk/src/agent-daemon/format.test.ts`
34. `sdk/src/agent-daemon/protocol.ts`

### Reference briefs, reports, and cross-checked files read in full
- `plans/software-understanding/references/launch/review-db1.md`
- `plans/projects-database-foundations/briefs/01-rules-ids-and-guard.md`
- `plans/software-understanding/briefs/01-workers-survive.md`
- `plans/software-understanding/reports/fix-db1-workers-report.md`
- `apps/api/src/providers/storage/local.ts`, `apps/api/src/providers/storage/s3.ts`, `apps/api/src/providers/storage/local.test.ts`, `apps/api/src/providers/storage/s3.test.ts`
- `apps/api/src/providers/billing/local.test.ts`, `apps/api/src/providers/identity/local.ts`, `apps/api/src/providers/identity/local.test.ts`, `apps/api/src/providers/identity/local-service.ts`, `apps/api/src/providers/identity/oidc.test.ts`, `apps/api/src/providers/work/local.test.ts`
- `apps/api/src/platform/ids.ts`, `apps/api/src/scripts/seed-local-admin.ts`, `apps/api/src/scripts/check-migrations.mjs`, `apps/api/src/scripts/runtime-migration-smoke.mjs`, `apps/api/package.json`, `apps/api/prisma.config.ts`, `apps/api/prisma/schema/local-providers.prisma`, `apps/api/prisma/schema/guidance.prisma`
- `sdk/src/shared/core/lib/id/index.ts`, `sdk/src/agent-daemon/scope.ts`, `sdk/src/agent-daemon/index.ts`, `sdk/src/agent-lineage.ts`, `sdk/src/shared/storage/types/resource-links.ts`, `sdk/package.json`, `sdk/vitest.config.ts`
- `cli/src/daemon/api.ts`, `cli/src/daemon/hook.ts`, `cli/src/daemon/processes.ts`, `cli/src/daemon/watcher.ts`, `cli/src/daemon/child-env.ts`, `cli/src/daemon/service.test.ts`, `cli/src/daemon/queue-admission.test.ts`, `cli/src/integration/hook-run.ts`, `cli/src/env.ts`, `cli/package.json`, `cli/vitest.config.ts`, `cli/tsconfig.json`
- `.agents/rules/code/index.md`, `.github/workflows/commit-rules.yml`, `.github/workflows/progressive-docs.yml`, `scripts/compose-prisma-schema.mjs`

### Cross-checked files read partially (out of diff scope)
- `cli/src/daemon/queue.ts` (L1-800 of 1208)
- `cli/src/daemon/run-command.ts` (L815-875, L1040-1085)
- `cli/src/daemon/delegations.ts` (L750-850)
- `cli/src/daemon/taps/runner.ts` (L1-350 of 480)
- `cli/src/daemon/engine.test.ts` (L1-120 of 1499)
- `cli/src/integration/hook-normalize.ts` (L1-350 of 495)
- `apps/api/src/modules/guidance/guidance.repository.test.ts` (L1-250 of 325)
- `sdk/src/shared/storage/types/files.ts` (L1-100 of 167)

### Anything not read
- `cli/src/daemon/local-tools-refresh.ts` and `cli/src/daemon/local-tools-refresh.test.ts` (explicitly excluded by `review-db1.md`; owned by another worker).
- Live 876 Issues (`PROJ-111, 112, 113, 114, 128, 131, 136, 138, 159`) via `projects_read` (skipped because `review-db1.md` forbids MCP calls during the review).
- Individual full text of every `.prisma` and `migration.sql` file other than `local-providers.prisma`, `guidance.prisma`, and `20261114200000_docs_gate_preference/migration.sql` (all migrations and schema models were audited programmatically with Node scripts for `CHECK`, `DROP`, `RENAME`, `VARCHAR`, and baseline cross-checks).

---

## Commands and Exit Codes

All test runs used `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID` and `--maxWorkers=1`, one file at a time.

| Command | Exit | Observed Result |
| --- | ---: | --- |
| `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID node scripts/check-database-schema.mjs` | 0 | ok (704 known violations in the baseline) |
| `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID node --test scripts/check-database-schema.test.mjs` | 0 | 18 passed, 0 failed |
| `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID node --test scripts/guard-migrate.test.mjs` | 0 | 3 passed, 0 failed |
| `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID node scripts/check-instructions.mjs` | 0 | 57 rule files, 7 indexes, 0 local instruction files |
| `cd apps/api && env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID npx vitest run --config vitest.config.ts src/modules/guidance/guidance.repository.ids.test.ts --maxWorkers=1` | 0 | 1 passed |
| `cd apps/api && env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID npx vitest run --config vitest.config.ts src/modules/preferences/preferences.repository.ids.test.ts --maxWorkers=1` | 0 | 1 passed |
| `cd apps/api && env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID npx vitest run --config vitest.config.ts src/providers/provider-ids.test.ts --maxWorkers=1` | 0 | 1 passed |
| `cd apps/api && env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID npx vitest run --config vitest.config.ts src/providers/storage/local.test.ts --maxWorkers=1` | 1 | **4 failed / 4** (`Error: Invalid local file identifier.` at `src/providers/storage/local.ts:17`) |
| `cd apps/api && env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID npx vitest run --config vitest.config.ts src/providers/storage/s3.test.ts --maxWorkers=1` | 1 | **6 failed / 11** (`Error: Invalid file identifier.` at `src/providers/storage/s3.ts:68`) |
| `cd apps/api && env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID npx vitest run --config vitest.config.ts src/providers/billing/local.test.ts --maxWorkers=1` | 0 | 4 passed |
| `cd apps/api && env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID npx vitest run --config vitest.config.ts src/providers/identity/local.test.ts --maxWorkers=1` | 0 | 8 passed |
| `cd apps/api && env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID npx vitest run --config vitest.config.ts src/providers/identity/oidc.test.ts --maxWorkers=1` | 0 | 13 passed |
| `cd apps/api && env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID npx vitest run --config vitest.config.ts src/providers/work/local.test.ts --maxWorkers=1` | 0 | 3 passed |
| `cd cli && env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID npx vitest run src/daemon/engine-admission.test.ts --maxWorkers=1` | 0 | 5 passed |
| `cd cli && env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID npx vitest run src/daemon/fleet-command.test.ts --maxWorkers=1` | 0 | 10 passed |
| `cd cli && env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID npx vitest run src/daemon/commands.test.ts --maxWorkers=1` | 0 | 15 passed |
| `cd sdk && env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID npx vitest run src/agent-daemon/clean-env.test.ts --maxWorkers=1` | 0 | 2 passed |
| `cd sdk && env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID npx vitest run src/agent-daemon/format.test.ts --maxWorkers=1` | 0 | 9 passed |
| `cd sdk && env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID npx vitest run src/agent-daemon/client.test.ts --maxWorkers=1` | 0 | 8 passed (note: line 77 invokes real `systemd-run --scope` on `/tmp/.../missing.js` on this host — see S2) |

Not run: live database migrations, `pnpm db:deploy`, `runtime-migration-smoke.mjs`, real systemd service checks, and unchanged test suites outside the files listed above (per read-only review rules: no database, no `.env`, no real daemon or systemd).
