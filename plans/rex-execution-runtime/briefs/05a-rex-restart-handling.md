# Rex restart handling in the forwarder

Issue: PROJ-995
Repository: 876-workspace/876-projects, branch `feat/rex-restart-handling` from `origin/main`. Do not commit.
Parent: Phase 5 (`05-rex-worker-recovery.md`). This child covers target items 1 to 3 on top of the merged forwarder (`cli/src/runtimes/rex-forwarder.ts`, PRs #463 and #466). Items 4 and 5 (a restarted worker as a new attempt, the restart owner D07) need Phase 3 launch recipes and stay in the parent.
Decisions: D02, D03, D15. Read Phase 1 report rows 8 to 11 (`plans/rex-execution-runtime/reports/01-rex-behaviour-trial.md` on branch `plan/rex-execution-runtime`), and PROJ-109 and PROJ-112 in 876 Projects if you can reach them.

## Objective

Restarts never end a live session and never pretend a restarted worker kept running.

## What the forwarder already does

Read it first. It already re-adopts on start and reconnect through `list()`, persists the first child pid and server instance in `rex-forwarder.json`, and ends a tracked worker as lost on a confirmed server restart or a changed child pid. Confirm each against the target below and only change what is missing.

## Target

1. Forwarder (daemon) restart: on start, read the state file, `list()`, and re-adopt every live block whose child pid matches the stored one. Sessions stay running in Projects throughout: no lost, no exited, no new started event for a block already reported as running (dedupe by block ref and pid).
2. Rex server restart: every tracked running worker on this machine ends as `lost` with detail `Rex server restarted`. A restored block (same id, different child pid) is never re-adopted. Make sure this also happens when the daemon itself was down during the Rex restart (state file pid differs, or the server instance id changed).
3. Host restart: a tracked block that is gone after the daemon starts, and whose recorded start time is before the boot time (`/proc/stat` `btime`), ends as `interrupted` with detail `Host restarted`. A gone block that started after boot and was not seen exiting ends as `lost`.
4. Every end above goes through the outbox with `exitedAt` only for real exits; lost and interrupted carry no exit code.

## Tests

Unit tests in `cli/src/runtimes/rex-forwarder.test.ts` for: daemon restart with a live block (no events sent), daemon restart with a restored block (lost), Rex restart while the daemon was down (lost), host restart (interrupted), gone block after boot (lost), duplicate started suppressed. Run only that file plus `cli/src/daemon/outbox.test.ts`, and `npx tsc --noEmit -p .` in cli.

Manual on this machine (powerhouse), only if `rex list` shows no sessions other than your own test session: run a `sleep 120` block labelled `offline-restart-test`, run your forwarder against it with a dry-run outbox as in the forwarder report, restart only your forwarder process and show no new events; then `XDG_RUNTIME_DIR=/run/user/0 systemctl --user restart rex.service` and show the lost event. Close your test session afterwards. If any other session exists in `rex list`, skip the Rex restart and say so.

## Report

Write `/root/sol-995-report.md`: what was already present, what changed, tests with output, manual results, what remains for the parent Phase 5.
