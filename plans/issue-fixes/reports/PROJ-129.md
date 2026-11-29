# PROJ-129 report

## Outcome
Partly done. fleet-reap now reports /tmp usage and clears stale Vitest folders. Pointing worker test runs at a disk temp folder is not done.

## Work performed
Added check 9 to `scripts/fleet-reap/fleet-reap`, with tests and README rows. I did not install it: `/usr/local/bin/fleet-reap` is unchanged.

## Changes
- `scripts/fleet-reap/fleet-reap`: new `check_tmp_usage` and `path_in_use`, plus `REAP_TMP_DIR` (default `/tmp`), `REAP_TMP_PERCENT` (default 80) and `REAP_TMP_STALE_MINUTES` (default 60).
- `scripts/fleet-reap/fleet-reap.test.sh`: test 7, 8 assertions.
- `scripts/fleet-reap/README.md`: check table and environment variable rows.

## How it works now
- When `REAP_TMP_DIR` is over `REAP_TMP_PERCENT`, it prints `WARN <dir> at N%`. It then lists the five biggest entries with their owners. This covers the unowned `/tmp/.pnpm-store` case.
- Report mode prints `WOULD REMOVE` for each `vitest*` folder older than the stale age.
- `--kill` removes those folders, unless a process has a file or its cwd inside one. That is checked through `$REAP_PROC_ROOT/*/fd` and `cwd`. Open folders are reported and kept.
- Other entries in /tmp are never deleted.

## Verification
- `bash scripts/fleet-reap/fleet-reap.test.sh`: 63 passed, 0 failed (observed).
- The new tests against the HEAD script: 59 passed, 4 failed (observed). The 4 failures are the new /tmp assertions.
- No vitest or tsc run: the change is shell only.

## Not done
- Pointing worker test runs at a disk temp folder (`TMPDIR`) is not done. It belongs to the `eight76 heavy` launcher, which is outside fleet-reap's source. I didn't change it.
- The installed copy still needs `scripts/fleet-reap/install.sh` run by the orchestrator.
- 876 gave "Unavailable" for the project and run sections of `projects_context`. This did not block the work.
