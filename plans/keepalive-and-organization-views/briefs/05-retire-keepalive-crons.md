# Retire the keep-alive cron scripts

Issue: PROJ-297. Decisions: D01.
Orchestrator task, not a worker. Run on hz-main after Phase 2 has run on both machines for 24 hours with pings recorded.

## Steps
1. `crontab -l` on hz-main: remove the lines for `claude-window-keepalive`, `codex-window-keepalive`, `agy-window-keepalive`.
2. Check `/etc/cron.d/` for the same and remove them.
3. Delete `/usr/local/bin/{claude,codex,agy}-window-keepalive`, `window-active`, `keepalive-status`, and `codex-keepalive-models.json` once nothing references them (`grep -rl window-active /usr/local/bin /etc/cron* /etc/systemd`). Keep `usage-sync` if anything else uses it.
4. Remove `/var/run/usage-keepalive` and rotate away `/var/log/*-window-keepalive.log`.
5. Confirm `eight76 keepalive status` still shows running windows the next day.
6. Record the change on PROJ-297.
