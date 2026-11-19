---
title: Repository heavy shim and PATH machine guard runbook
summary: Route repo scripts and PATH tool invocations transparently through HeavyQueue, account for unguarded busy trees via /proc, and handle the exit-75 host-busy contract.
layer: operations
kind: runbook
sources:
  - scripts/heavy.mjs
  - cli/src/guard/entry.sh
  - cli/src/guard/main.ts
  - cli/src/guard/signatures.json
  - cli/src/guard/busy.ts
  - cli/src/daemon/proc-scan.ts
replaces:
  - /root/projects/876-projects/docs/projects/fleet/repo-shim-and-machine-guard.md
---

# Repository heavy shim and PATH machine guard runbook

**Owner:** 876 Projects Fleet Runtime.

Because developers and agents run `pnpm typecheck`, `tsc`, `cargo build`, or `pytest` directly rather than typing `eight76 heavy`, 876 Projects enforces host capacity transparently through a repository script shim, a two-stage `PATH` symlink machine guard, and whole-machine `/proc` scanning.

## Layer 1 — Repository shim (`scripts/heavy.mjs`)

Root `package.json` wraps heavy workspace scripts through `scripts/heavy.mjs`:

| Script | Definition |
| --- | --- |
| `build` | `node scripts/heavy.mjs build projects:build -- pnpm build:next` |
| `typecheck` | `node scripts/heavy.mjs check projects:typecheck -- pnpm typecheck:all` |
| `test` | `node scripts/heavy.mjs test projects:test -- pnpm test:web` |

- **Nested bypass:** When `EIGHT76_HEAVY_ACTIVE=1` is already set, executes `<command…>` directly without re-queuing.
- **Fail-closed on exit `75`:** Direct fallback happens **only** when spawning `eight76` fails with `ENOENT` (CLI not installed). Non-zero exit codes — including exit `75` (host busy) — propagate unchanged. Signals `SIGINT`/`SIGTERM` forward and exit `128 + signum`.

## Layer 2 — Two-stage machine guard (`dist/guard.sh` and `dist/guard.js`)

`cli/tsup.config.ts` compiles `cli/src/guard/main.ts` to `dist/guard.js` and copies `cli/src/guard/entry.sh` (`0o755`) to `dist/guard.sh`. Symlinks named after guarded binaries pointing to `dist/guard.sh` sit ahead of real binaries on `PATH` (invoking `entry.sh`/`guard.sh`/`guard.js` directly exits `127`; there is no `eight76 guard` subcommand).

### Stage 1: Fast POSIX `sh` prefilter (`entry.sh`)

1. Scans `PATH` skipping `$self_dir_real` and identical inodes (`-ef`) to locate the real binary without symlink loops (exits `127` if missing).
2. Immediately `exec`s the real binary when `EIGHT76_HEAVY_ACTIVE=1` or `EIGHT76_GUARD=off`.
3. Unless `~/.876/heavy-signatures.json` exists, skips Node immediately for single-arg `--version`/`--help`/`-h`/`-V` and non-matching tools/subcommands.
4. Locates `guard.js` (`$EIGHT76_GUARD_RUNNER`, `$script_dir/guard.js`, or `$script_dir/../../dist/guard.js`) and `node` (`$EIGHT76_GUARD_NODE` or non-guard `PATH`); fails open with a one-line stderr warning if unavailable.

### Stage 2: Signature matching and queue admission (`guard.js`)

- **Default signatures (`cli/src/guard/signatures.json`):** **88** rules across **32** tools (`check`: 33, `test`: 17, `build`: 31, `install`: 7) covering JS/TS (`eslint`, `jest`, `next`, `npm`, `npx`, `playwright`, `pnpm`, `tsc`, `tsup`, `turbo`, `vite`, `vitest`, `vue-tsc`, `webpack`), Python (`mypy`, `pip`, `pip3`, `poetry`, `pyright`, `pytest`, `uv`), and compiled/container tools (`cargo`, `clang`, `cmake`, `docker`, `g++`, `gcc`, `go`, `gradle`, `make`, `mvn`, `ninja`).
- **Query bypasses & context conditions:** Skips `--version`/`--help`/`-h`/`-V`, `-v` (except verbose-flag tools `pytest`, `cargo`, `go`, `gcc`, `g++`, `clang`, `mvn`, `gradle`, `pip`, `pip3`, `uv`, `poetry`), inspection flags (`tsc --showConfig`, `eslint --print-config`, `jest --listTests`, `pytest --collect-only`, `vitest list`), single-file `eslint` (`repo-wide`), and single-file C/C++ compiles without `-j` (`multi-source-or-j`).
- **Custom overrides (`~/.876/heavy-signatures.json`):** Accepts an array or `{ "signatures": [...], "replace": true }` (with `"disabled": true` to silence defaults); malformed files warn once and fall back to defaults.
- **Admission & offline fallback:** Waits up to `EIGHT76_GUARD_WAIT` (default `90` s, max `24h`), pinging daemon socket (2 s timeout), printing progress every 15 s, polling holder liveness every 250 ms, and setting `EIGHT76_HEAVY_ACTIVE=1` plus Linux OOM score `500` (unless `EIGHT76_GUARD_OOM=0`). When the daemon is offline or `PROJECTS_DAEMON=off`, falls back to local `/proc` scan (`readLocalHeavyCheck`, 200 ms CPU window) before running unguarded or exiting `75`.

## Layer 3 — Whole-machine `/proc` scanning (`ProcScanner`)

`cli/src/daemon/proc-scan.ts` samples Linux `/proc` (`HEAVY_SAMPLE_MS = 2000` ms) to detect unguarded heavy work:

- Excludes daemon-owned heavy roots, kernel threads (`pid <= 2` / `ppid === 2`), daemon, infrastructure daemons (`systemd`, `sshd`, `tmux`, `screen`, `code`, `code-server`, `t3`, `cloudflared`, `dockerd`, `containerd`, `codex app-server`, `opencode serve`), and harness binaries.
- Unwraps shell wrappers (`sh`, `bash`, `zsh`, etc.) and matched interpreters (`node`, `bun`, `deno`, `python*`).
- Counts a process tree as a busy heavy holder when `(rssMb >= 1024 && cpuCores > 0.5)` **or** `rssMb > 0.25 * totalMemoryMb`, keyed by `(pid, startTime)`.

## The exit-`75` host-busy contract

On admission timeout or lost admission, `formatHostBusyBlock` (`cli/src/guard/busy.ts`) emits a fixed 5-line block to stderr and exits `75`:

```text
876-host-busy: machine=<machine> class=<class> key=<key> waited=<w>s retry-after=<r>s
holder: <command> (pid <pid>, <gb> GB, running <age>, <who>)
This command did NOT run. Do not retry it right away and do not start another heavy command.
Do other work that does not compile, test or build, then run the same command again after retry-after.
If you have nothing else to do, stop and report this check as: could-not-run-here: host busy.
```

{% callout type="caution" title="Never bypass host-busy refusals in agent workflows" %}
`EIGHT76_GUARD=off` is strictly for interactive human troubleshooting. Agents must never set `EIGHT76_GUARD=off` to bypass exit `75`; do non-heavy work until `retry-after` (minimum 60 s) or report `could-not-run-here: host busy`.
{% /callout %}

## Settings and sources

Environment variables: `EIGHT76_HEAVY_ACTIVE`, `EIGHT76_GUARD`, `EIGHT76_GUARD_WAIT`, `EIGHT76_GUARD_OOM`, `EIGHT76_GUARD_RUNNER`, `EIGHT76_GUARD_NODE`, `PROJECTS_DAEMON`.

{% source path="scripts/heavy.mjs" role="owner" /%}
{% source path="cli/src/guard/entry.sh" role="owner" /%}
{% source path="cli/src/guard/main.ts" role="owner" /%}
{% source path="cli/src/guard/signatures.json" role="owner" /%}
{% source path="cli/src/guard/busy.ts" symbol="formatHostBusyBlock" role="owner" /%}
{% source path="cli/src/daemon/proc-scan.ts" role="enforcer" /%}
