# Rex on powerhouse, first look

Observed by the orchestrator on 2026-12-19. Not a substitute for the Phase 1 trial.

## Install

- Installer `https://pkgs.superlogical.com/rex/install.sh` (2,780 lines) read before running. Ran `sh install.sh --tarball` as root: binary to `/usr/local/bin/rex` (and `rex-open` link), sha256 verified by the script.
- `rex server install`: wrote `rex.service` and `rex.socket` to `/root/.config/systemd/user`, enabled `rex.socket`, turned on lingering. The server starts on the first connection and at boot.
- `rex version`: `rex 1.0.1`, commit `fd6318a2a8b1aeb29f554dc25d55aaaa8febbdb0`, built 2026-12-03, `api: revision 31 (supports 0 to 31)`. Machine: aarch64.

## Commands seen

`new`, `ls`, `run`, `do`, `send`, `send-key`, `capture`, `kill`, `cp`, `forward`, `session`, `window`, `block` (`new`, `ls`, `inspect`, `stream`, `call`, `close`, ...), `events`, `wait`, `api`, `actions`, `server`, `skill`, `version`.

## Facts relevant to the plan

- `rex run` needs an existing session; otherwise `Error: session target default not found: no sessions`. `rex new <label> --json -- <cmd>` creates one.
- `rex run --shell=none` starts the command directly. `--wait` returns the terminal child's exit status, "even when it matches one Rex uses for its own errors". Probe: `rex run -s probe --shell=none --json --wait --focus=false --label probe-exit3 -- sh -c "exit 3"` printed creation JSON, then `Error: exit status 3`, exit code 3.
- Creation JSON has `window_id`, `block_ids`, `revision`. No pid in it.
- `--env NAME`: "saved with the terminal, not for secrets". Confirms Decision D05.
- `rex events --json` streams one JSON object per line; `--all` includes clients. Without `--session` it follows session-level changes only.
- Probe session removed with `rex kill probe`.
