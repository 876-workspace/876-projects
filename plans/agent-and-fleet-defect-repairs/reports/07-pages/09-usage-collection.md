Target: new page. No existing page found for this subject.
Unit key: `how-to:cli/collect-usage`. Kind: `how-to`.
Summary: Read and record the remaining quota of every account on a machine, by hand or on a schedule.

# Collect usage

```sh
eight76 usage collect [--account <name>] [--json]
```

The command reads how much quota each account on this machine has left and records it. It takes no model turn.

## Results

Each account is reported as `read`, `failed` or `skipped`, with the reason. The command exits 0 when at least one account was read, and 1 when none was.

## Time limits

Four accounts are read at a time, oldest readings first. Reading stops at 42 seconds and keeps what was read. Each API or provider request ends after 3 seconds. After one unanswered 876 API request the rest of the run skips the API, keeps the readings on the machine and a later run sends them.

## On a schedule

`cli/scripts/usage-sync-worker.mjs` runs the command, stops it after 50 seconds and prints one line, `ok=N bad=M`. It exits non-zero when any account failed, so the caller retries. `EIGHT76_CLI` sets the path to the built command line tool, and `USAGE_SYNC_TIMEOUT_MS` changes the 50 second limit.

A machine that limits the scheduled job to read-only commands must allow `claude auth status`, `claude -p /usage --output-format json`, `codex app-server --listen stdio://` and `agy -p /usage --output-format json`.

## Sources

- `cli/src/daemon/usage-collect.ts`
- `cli/src/daemon/usage-snapshot.ts`
- `cli/scripts/usage-sync-worker.mjs`
