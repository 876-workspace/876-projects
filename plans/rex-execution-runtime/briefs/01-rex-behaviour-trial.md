# Run the Rex behaviour trial on powerhouse

Issue: PROJ-991
Machine: powerhouse (`ssh powerhouse`). Rex 1.0.1 is installed at `/usr/local/bin/rex`; the per-user server runs from `rex.socket` (`systemctl --user status rex.socket`). Do not install anything on hz-main.
Repository: none changed. Write only `plans/rex-execution-runtime/reports/01-rex-behaviour-trial.md` on branch `plan/rex-execution-runtime`.
Decisions: D04, D05, D06, D11 (`plans/rex-execution-runtime/decisions/`).
Read first: `research/rex-on-powerhouse.md`, then `rex --help`, `rex run --help`, `rex events --help`, `rex wait --help`, `rex block inspect --help`, `rex api --help`.

## Objective

Record what Rex really does for each scenario below, with command output, so Phases 3 to 5 depend on observed behaviour only.

## Setup

- Work in a scratch directory `/root/rex-trial`. Create a session first: `rex new trial -- sleep 86400` (`rex run` fails with `no sessions` otherwise).
- Use a fake worker script for most rows, `/root/rex-trial/worker.sh`, that prints its pid, sleeps N seconds, then exits with the code in `$1`.
- Run `rex events --all --json > events.jsonl` in the background for the whole trial; keep the file in the report as an appendix (trimmed to relevant lines).
- For the process-runtime comparison, run the same script through `eight76` with a throwaway local launch only if it needs no Brief; otherwise compare against the documented process behaviour in `cli/src/daemon/processes.ts` and say so.

## Scenarios

| # | Scenario | Record |
| --- | --- | --- |
| 1 | `rex run -s trial --shell=none --json --focus=false --label exec_test1 -- ./worker.sh 0` | Creation JSON. Is a pid present? Time to creation. |
| 2 | Bad binary: `-- /nonexistent` | What Rex returns; does a block exist afterwards? |
| 3 | Exit 0 | Event type and payload carrying the code; latency from exit to event. |
| 4 | Exit 2 and exit 3 | Same; confirm codes Rex itself uses (2) are distinguishable with `--wait`. |
| 5 | `kill -9` the worker pid | Event and code or signal reported. |
| 6 | Shell-wrapped vs `--shell=none` | Does `child_exited` (or equivalent) fire for a program started through a shell? |
| 7 | Program status: print OSC 7501 from the script (`printf '\e]7501;...\a'`, format from `rex` docs or `rex skill`) | Event payload for idle, working, blocked, done, error, clear. |
| 8 | Restart the events consumer while a block exits | Is the missed exit replayed? Is there a sequence or cursor? |
| 9 | `systemctl --user restart rex.service` with a block running | Does the worker survive? What does `rex ls` show after? |
| 10 | Reboot is out of scope unless the owner approves; instead, stop `rex.service` and start it | Same as 9. |
| 11 | Worker spawns a child that outlives it | Does the block end when the parent exits? Is the child left running? |
| 12 | Env: pass a fake token `TRIAL_SECRET=abc123` once with `--env`, once through an env file sourced by a wrapper that deletes the file | Search `rex block inspect --json`, `events.jsonl`, `rex capture`, `ps -eo args`, `/proc/<pid>/environ` of the Rex server, and `~/.local/state`/`~/.config/rex` for `abc123`. |
| 13 | `systemd-run --user --scope -p MemoryMax=200M -- ./alloc.sh` as the block's command (a script allocating 400 MB) | Does the scope start inside the block? Is the worker OOM-killed while the Rex server survives? Exit code reported? |
| 14 | `rex block inspect --json <block>` on a live block | Fields present: pid, start time, cwd, label, foreground process. |
| 15 | `rex api --help`, `rex api ls` (or equivalent) | Transport: unix socket path, any TCP listener (`ss -ltnp`), auth. |
| 16 | Overhead | RSS and CPU of the Rex server idle and with 6 blocks running (`ps -o rss,pcpu`). |
| 17 | Licence | Licence terms and redistribution: `rex version`, the installer header, superlogical.com terms. Quote them. |

## Metrics table (in the report)

Start latency, exit latency, missed exits, false running states, duplicate records, orphaned processes, server RSS and CPU.

## Go or no-go

End the report with one of:
- **Go**: exits reported for rows 3 to 5 with codes, no secret found through the env-file path, memory scope works (row 13).
- **Go with changes**: list which Decision needs changing (for example D04 or D06) and how.
- **No-go**: which row failed and why; Phase 4 does not start.

## Clean up

`rex kill trial`, remove `/root/rex-trial`, stop any background `rex events`. Leave the Rex server installed.

## Report

Write the report file above, then the 876 execution report with the go or no-go line in its summary.
