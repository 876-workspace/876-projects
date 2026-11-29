# fleet-reap

Fleet machine health reporter and leftover cleaner for 876 fleet hosts (for example `worker-1`, `worker-2`).

## Usage

```bash
fleet-reap            # report only (default; safe to run anytime)
fleet-reap --kill     # stop eligible leftovers, remove clean ended worktrees, free disk
```

Every line is written to stdout and appended to `/var/log/fleet-reap.log` (override with `REAP_LOG`).

## What it checks

| Check | Report mode | `--kill` mode |
| --- | --- | --- |
| 1. Finished tmux sessions (panes idle at shell or `sleep`) | `WOULD STOP` | Kills tmux session |
| 2. Idle tmux sessions (> `REAP_IDLE_HOURS`) and hung headless agents (> `REAP_MAX_HOURS`); interactive agents on tty are only noted | `WOULD STOP` / `NOTE` | Kills idle tmux session or hung headless agent (never touches protected services or interactive agents) |
| 3. Orphaned 876 MCP servers (`ppid == 1`, `dist/index.js`) | `WOULD STOP` | Sends `SIGTERM` |
| 4. Root disk usage over `REAP_DISK_PERCENT` | Logs disk warning | Prunes pnpm store, Docker build cache, systemd journal (100M), and `/tmp` exports older than 2 days |
| 5. Memory pressure (`MemAvailable < REAP_MEM_MB` or swap > `REAP_SWAP_PERCENT`) + top 5 process trees by RSS (agents, `tsc`, `vitest`, etc.) | `WARN` + top 5 RSS trees | Report only (never kills processes for memory) |
| 6. Worker git worktrees under `REAP_WORKTREE_ROOT` whose worker ended (checked via `eight76 children --json` by `cwd`, falling back to live `/proc` process `cwd`) | `WOULD STOP` (clean) / `WARN dirty` (uncommitted or unpushed/unmerged) | Removes only clean pushed/merged worktrees; dirty or unpushed worktrees are reported and never deleted |
| 7. Stopped process trees (`state T` / `SIGSTOP` > `REAP_STOPPED_MINUTES`) | `WARN` | Report only (never resumes or kills) |
| 8. Ghost 876 executions (`eight76 children --json` showing `connected`/`running` on this machine with no live process) | `WARN` | Report only |
| 9. `/tmp` usage over `REAP_TMP_PERCENT`; lists the top 5 entries with owners | `WARN` + `WOULD REMOVE` stale `vitest*` folders | Removes `vitest*` folders in `REAP_TMP_DIR` older than `REAP_TMP_STALE_MINUTES` that no process has open |

Protected services (`remote-control`, `rc`, `--sdk-url`, `daemon.js`, `app-server`, `opencode serve`, `agy --hub`, `.vscode`, `fleet-reap`) are never stopped.

## Environment variables

| Variable | Default | Description |
| --- | --- | --- |
| `REAP_IDLE_HOURS` | `3` | Idle tmux / interactive agent note threshold in hours |
| `REAP_MAX_HOURS` | `12` | Hung headless agent threshold in hours |
| `REAP_DISK_PERCENT` | `85` | Root filesystem usage percent threshold |
| `REAP_MEM_MB` | `15%` of total RAM | Minimum `MemAvailable` in MB before warning |
| `REAP_SWAP_PERCENT` | `80` | Swap usage percent threshold before warning |
| `REAP_STOPPED_MINUTES` | `60` | Minutes in state `T` (`SIGSTOP`) before warning |
| `REAP_WORKTREE_ROOT` | `/root/wt` | Root directory scanned for linked worker git worktrees |
| `REAP_TMP_DIR` | `/tmp` | Temp directory checked in check 9 |
| `REAP_TMP_PERCENT` | `80` | `/tmp` usage percent threshold |
| `REAP_TMP_STALE_MINUTES` | `60` | Age before a `vitest*` folder counts as stale |
| `REAP_LOG` | `/var/log/fleet-reap.log` | Log file path |
| `REAP_HOSTNAME` | `$(hostname)` | Hostname used for log lines and 876 execution machine matching |
| `REAP_PROC_ROOT` | `/proc` | Procfs root (test override; disables host `tmux`/`ps`/`df` unless explicitly set) |
| `REAP_EIGHT76_BIN` | `eight76` | `eight76` CLI binary path (test override) |
| `REAP_FREE_BIN` | _(unset)_ | `free` binary path (test override; defaults to reading `$REAP_PROC_ROOT/meminfo`) |
| `REAP_TMUX_BIN` / `REAP_PS_BIN` / `REAP_DF_BIN` | `tmux` / `ps` / `df` | Binary overrides for testing |
| `REAP_NOW` | current epoch seconds | Timestamp override for testing |

## Installation

Run the idempotent installer on each fleet machine as root:

```bash
./install.sh
```

This installs:
- `/usr/local/bin/fleet-reap`
- `/etc/systemd/system/fleet-reap.service` (oneshot, report mode only)
- `/etc/systemd/system/fleet-reap.timer` (every 15 minutes via `OnCalendar=*:0/15`, `Persistent=true`)

And runs `systemctl daemon-reload && systemctl enable --now fleet-reap.timer`.

Inspect timer status and logs:

```bash
systemctl list-timers fleet-reap.timer
journalctl -u fleet-reap.service -n 50 --no-pager
tail -n 50 /var/log/fleet-reap.log
```

## Tests

```bash
bash fleet-reap.test.sh
```
