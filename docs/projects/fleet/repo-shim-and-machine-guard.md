# The repo shim and machine guard

Developers and agents do not always invoke `eight76 heavy -- ...` explicitly when running `pnpm typecheck`, `tsc`, `cargo build`, or `pytest`. 876 Projects enforces queue admission transparently at two layers:

1. **The repository shim (`scripts/heavy.mjs`)**: Wraps project scripts inside this repository so `pnpm build`, `pnpm typecheck`, and `pnpm test` route through `eight76 heavy`.
2. **The machine guard (`cli/src/guard/`)**: Intercepts common compiler, test, build, and package-manager invocations on `PATH` anywhere on the host, while whole-machine `/proc` scanning accounts for any unguarded heavy work that still runs outside the wrapper.

Related guides: [Fleet docs index](README.md) · [The heavy-work queue and operation locks](heavy-queue-and-locks.md) · [Cleanup and safe-stop rules](cleanup-and-safe-stop.md)

---

## The repository shim (`scripts/heavy.mjs`)

Inside this repository, root `package.json` wraps heavy scripts with `scripts/heavy.mjs`:

| Script | Definition in `package.json` |
| --- | --- |
| `build` | `node scripts/heavy.mjs build projects:build -- pnpm build:next` |
| `typecheck` | `node scripts/heavy.mjs check projects:typecheck -- pnpm typecheck:all` |
| `test` | `node scripts/heavy.mjs test projects:test -- pnpm test:web` |

Invocation syntax:

```bash
node scripts/heavy.mjs <class> <key> [--max-wait <duration>] -- <command…>
```

### Re-entrancy and fallback behavior

- **Nested invocation bypass (`EIGHT76_HEAVY_ACTIVE=1`)**: When `EIGHT76_HEAVY_ACTIVE` is already `'1'` (for example, when a parent script or machine guard already admitted the job), `scripts/heavy.mjs` spawns `<command…>` directly with inherited stdio instead of re-entering the queue.
- **Queue delegation**: Otherwise it spawns `eight76 heavy --class <class> --key <key> [--max-wait <duration>] -- <command…>`.
- **Binary-missing fallback only**: Direct fallback occurs **only** when spawning `eight76` errors with `ENOENT` (the CLI is not installed on the machine). Non-zero exit codes from `eight76 heavy` — including exit `75` when the host is busy — are propagated as-is and never bypassed.
- **Signals**: `SIGINT` and `SIGTERM` are forwarded to the child process, and signal exits map to `128 + signalNumber`.

---

## The machine guard (`dist/guard.sh` and `dist/guard.js`)

For commands run directly or in other repositories on a machine, `cli/tsup.config.ts` builds `cli/src/guard/main.ts` to `dist/guard.js` and copies `cli/src/guard/entry.sh` to `dist/guard.sh` (`chmod 0o755`).

Guarded tools work by placing symlinks named after each guarded binary (pointing to `dist/guard.sh`) ahead of the real tool binaries on `PATH`. Invoking `entry.sh`, `guard.sh`, `guard.js`, or `main.ts` directly rather than through a tool-named symlink exits `127` (`876-guard: invoke through a guarded tool symlink on PATH.`). *(There is no `eight76 guard` CLI subcommand in this codebase; the compiled `dist/guard.sh` and `dist/guard.js` entrypoints implement the PATH symlink wrapper directly.)*

### Stage 1: Fast POSIX `sh` prefilter (`cli/src/guard/entry.sh`)

To avoid Node.js startup overhead on trivial or bypassed commands, `entry.sh` runs in POSIX `sh` first:

1. **Real-binary resolution**: Scans `PATH` while skipping its own directory (`$self_dir_real`) and any path pointing to the same inode (`-ef`), defeating infinite symlink loops. Exits `127` if no underlying binary exists (`found only inside guard directory; no underlying binary on PATH` or missing).
2. **Immediate bypass**: Immediately runs `exec "$real_tool" "$@"` when `EIGHT76_HEAVY_ACTIVE=1` or `EIGHT76_GUARD=off`.
3. **Subcommand/query prefilter**: Unless `~/.876/heavy-signatures.json` exists, skips Node and `exec`s the real binary immediately for single-argument `--version`, `--help`, `-h`, or `-V`, as well as tools/subcommands that cannot match any default heavy signature.
4. **Runner lookup**: Finds `guard.js` (checking `$EIGHT76_GUARD_RUNNER`, `$script_dir/guard.js`, and `$script_dir/../../dist/guard.js`) and `node` (`$EIGHT76_GUARD_NODE` or non-guard `PATH`). If either is missing, fails open with a single-line warning to `stderr` (`876-guard: runner or node unavailable, running <tool> unguarded`) and `exec`s `$real_tool`.

### Stage 2: Node signature matching and queue admission

When the command reaches `dist/guard.js` (`main.ts`, `runner.ts`, `resolve.ts`, `signatures.ts`):

#### Covered tools and default signatures (`signatures.json`)

The default rule table contains **88 signatures** across **32 tools** (`check`: `33`, `test`: `17`, `build`: `31`, `install`: `7`):

- **JS/TS & web**: `eslint`, `jest`, `next`, `npm`, `npx`, `playwright`, `pnpm`, `tsc`, `tsup`, `turbo`, `vite`, `vitest`, `vue-tsc`, `webpack`
- **Python**: `mypy`, `pip`, `pip3`, `poetry`, `pyright`, `pytest`, `uv`
- **Rust / Go / JVM / C & C++ / Containers**: `cargo`, `clang`, `cmake`, `docker`, `g++`, `gcc`, `go`, `gradle`, `make`, `mvn`, `ninja`

#### Query bypasses and conditional triggers

- **Query invocations** never queue (`isQueryInvocation`):
  - `--version`, `--help`, `-h`, `-V`
  - `-v`, **except** for tools where `-v` means verbose execution rather than version (`pytest`, `cargo`, `go`, `gcc`, `g++`, `clang`, `mvn`, `gradle`, `pip`, `pip3`, `uv`, `poetry`)
  - Tool inspection flags: `tsc`/`vue-tsc --init|--showConfig`, `eslint --print-config`, `jest --listTests|--showConfig`, `pytest --collect-only|--fixtures`, and `vitest list`
- **Context conditions (`when`)**:
  - `repo-wide` (`eslint`): matches when invoked with no targets, `.`, `..`, glob characters, or non-extension directory targets; single-file lints run unguarded.
  - `multi-source-or-j` (`gcc`, `g++`, `clang`): matches when `-j`/`--jobs` is passed or `>= 2` C/C++/ObjC/assembly source files are compiled; single-file invocations run unguarded.

#### User overrides (`~/.876/heavy-signatures.json`)

Custom rules can be placed in `~/.876/heavy-signatures.json` either as an array of signature rows or as `{ "signatures": [...], "replace": true }` (also accepts `"rows"`). Setting `"disabled": true` suppresses matching default rules. If the override file is unreadable or malformed, the guard prints a one-line warning to `stderr` and fails open to defaults without blocking work.

#### Wait budget, execution, and offline fallback

- **Wait budget (`EIGHT76_GUARD_WAIT`)**: Defaults to `90` seconds (`DEFAULT_GUARD_WAIT_MS = 90_000`), accepting bare seconds or `<N>(ms|s|m|h)` up to `24h`. Invalid values fall back to `90` s with a warning.
- **Daemon queue path**:
  1. Pings the daemon over its Unix socket (`2` s timeout).
  2. Enqueues with `provenance: 'guarded'`, `ownerPid: process.pid`, `executionId` (from `PROJECTS_EXECUTION_ID` or the local ancestor PID registry), and `role` (overridden server-side by the daemon when an execution ID is present).
  3. While queued, prints a progress line to `stderr` every `15` s and checks holder liveness (`isHolderAlive`) every `250` ms.
  4. Before spawning the underlying binary, sets `EIGHT76_HEAVY_ACTIVE=1` and on Linux sets `/proc/self/oom_score_adj` to `500` unless `EIGHT76_GUARD_OOM=0`.
- **Offline / daemon-unreachable fallback (`PROJECTS_DAEMON=off` or ping failure)**:
  - Runs `waitViaLocalProcFallback` using `readLocalHeavyCheck` (a pure local `/proc` scan with a `200` ms CPU measurement window and no network calls).
  - If the host is free, warns once to `stderr` and runs unguarded. If busy, waits up to `EIGHT76_GUARD_WAIT` before emitting the exit-`75` host-busy block.

---

## Whole-machine `/proc` scanning (`ProcScanner`)

Even when commands start outside `eight76 heavy` and outside guard symlinks, the daemon monitors whole-machine load via `ProcScanner` (`cli/src/daemon/proc-scan.ts`, throttled by `HEAVY_SAMPLE_MS = 2000` ms on Linux):

- **Excluded processes**: Daemon-owned heavy roots (`ownedRoots`, already tracked by `HeavyQueue`), kernel threads (`pid <= 2` or `ppid === 2`), the daemon itself, infrastructure daemons (`systemd`, `init`, `tini`, `dumb-init`, `sshd`, `login`, `su`, `sudo`, `tmux`, `screen`, `code`, `code-server`, `code-tunnel`, `t3`, `t3-resource-monitor`, `cloudflared`, `containerd`, `dockerd`), `vscode-server`, `codex app-server`, `opencode serve`, and harness binaries (`harnessOf`).
- **Wrapper unwrapping**: Shell wrappers (`sh`, `bash`, `zsh`, `fish`, `dash`, `ash`, `ksh`, `tcsh`, `csh`) are transparently skipped down to the underlying heavy child root; interpreter invocations (`node`, `nodejs`, `bun`, `deno`, `python*`) are unwrapped when matching command signatures.
- **Busy-heavy threshold**: A process tree counts as an active busy heavy holder when:
  - `(rssMb >= 1024 && cpuCores > 0.5)` **or**
  - `rssMb > 0.25 * totalMemoryMb`
- **Identity and attribution**: Holders are tracked by `(pid, startTime)` (`isHolderAlive`) so OS PID reuse cannot masquerade as an active lock/job holder. Attribution resolves `who` from live links, `PROJECTS_EXECUTION_ID`, harness + account context, terminal host (`tmux`, `sshd`, `code`, `t3`), or `unattributed`. Unmatched busy trees record candidate `observed:<tool>:<arg>` keys in machine cost stats.

---

## The exit-`75` host-busy contract

When `eight76 heavy` or the machine guard cannot obtain host capacity before `--max-wait` / `EIGHT76_GUARD_WAIT` expires (or loses admission), it writes a fixed 5-line block to `stderr` (`formatHostBusyBlock` in `cli/src/guard/busy.ts`) and exits with code **`75`**:

```text
876-host-busy: machine=<machine> class=<class> key=<key> waited=<w>s retry-after=<r>s
holder: <command> (pid <pid>, <gb> GB, running <age>, <who>)
This command did NOT run. Do not retry it right away and do not start another heavy command.
Do other work that does not compile, test or build, then run the same command again after retry-after.
If you have nothing else to do, stop and report this check as: could-not-run-here: host busy.
```

- When no single holder process is identifiable (for example, high PSI or reserve shortfall), line 2 prints `holder: none (<reason>)`.
- `retry-after` (`computeRetryAfterSec`) is at least `MIN_RETRY_AFTER_SEC = 60` s, estimated from active holders' learned p90 duration minus their elapsed runtime.
- **Manual emergency override**: `EIGHT76_GUARD=off` disables the guard for interactive troubleshooting. Agents must never set `EIGHT76_GUARD=off` to bypass capacity refusals; instead, continue non-heavy work until `retry-after` or report `could-not-run-here: host busy`.
