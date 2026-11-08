# Phase 01 — Prebuilt agent tools, no launch gate, readable reports

Report: `plans/agent-delegation/reports/01-prebuilt-agent-tools-report.md`
Decisions: D01, D06 (report body), D12, D17. Size: S. May run in parallel with Phase 02 (disjoint files).

## Objective

After this phase: nothing in the hook, MCP or CLI path ever compiles code; the wrappers that harnesses invoke are owned by the repo; build provenance is visible in `eight76 doctor`; no hook denies any tool call; `execution_report_get` shows the report body.

## Current state (read these)

- Host wrappers (outside the repo, **read only, do not edit**): `/root/.local/bin/eight76`, `/root/.local/bin/876-projects-mcp`. Both run `pnpm exec tsup --out-dir dist.next` when any `*.ts` under `cli/src|mcp/src|sdk/src` is newer than the entry (mtime), with DTS on; the hook path starts a detached rebuild. This OOMs (2–2.3 GB RSS) and repeats on every hook call.
- `cli/tsup.config.ts`: `dts: true`, `clean: false`, `noExternal: ['@876/projects']`, defines `__AGENT_RUNTIME_COMMIT__` from `git rev-parse --short HEAD`.
- `mcp/tsup.config.ts` and `mcp/src/build-info.ts` (`mcpBuildRevision()`, `__MCP_BUILD_REVISION__`).
- `cli/src/integration/doctor.ts`, `mcp/src/doctor.ts` / `mcp/src/doctor-cli.ts`.
- `cli/src/integration/hook-run.ts:38-53` `delegationDenial()` and `:987-997` return a PreToolUse `deny` for direct delegate launches; `launchesDelegate()` (shell parser, lines ~74+) decides.
- `mcp/src/format.ts:932` `formatExecutionReport()` prints one line for both full reports and summaries; `execution_report_get` uses it, so agents never see the body in text.

## Required changes

1. **Repo-owned wrappers** in `scripts/agent-tools/`:
   - `eight76` (bash): resolve repo dir from `PROJECTS_REPO_DIR` (default: the repo the install script recorded); `entry=$repo/cli/dist/cli.js`.
     - Hook path (`$1 == hook`): if the entry is missing, exit 0 silently; else `timeout -k 1 8 node "$entry" "$@"`, mapping timeout codes 124/137 to exit 0 (fail open, as today). Never build, never print build output.
     - Normal path: if the entry is missing, print `eight76: no build at <entry>; run: pnpm --dir <repo> agent-tools:build` to stderr and exit 1; else `exec node "$entry" "$@"`.
     - No `tsup`, `pnpm`, `find -newer`, `flock` or rebuild logic.
   - `876-projects-mcp` (bash): `export INIT_CWD="${INIT_CWD:-$PWD}"`; keep `export PROJECTS_MCP_PROFILE="${PROJECTS_MCP_PROFILE:-full}"` for now with a comment that Phase 07 removes it; `cd "$repo/mcp"`; if `dist/index.js` is missing print a one-line stderr error naming the build command and exit 1; else `exec node --env-file-if-exists=.env --conditions=react-server dist/index.js "$@"`. Stdout must stay a clean MCP stdio channel.
   - `install.sh`: copies both wrappers to `${BIN_DIR:-$HOME/.local/bin}`, substituting the repo path, backing up an existing file to `<name>.bak-<UTC timestamp>`, `chmod 755`. Prints what it did. Do **not** run it (the orchestrator will).
   - `README.md`: what the wrappers do, how to build, how to install, how staleness is reported.
2. **Build script** `scripts/agent-tools/build.mjs` + root `package.json` script `"agent-tools:build": "node scripts/agent-tools/build.mjs"`:
   - Builds the CLI and the MCP bundles with DTS disabled: both `tsup.config.ts` files read `process.env.AGENT_TOOLS_DTS !== '0'` for `dts` (publishing via `prepack` keeps DTS).
   - Runs each build with `NODE_OPTIONS=--max-old-space-size=3072`, sequentially, into `dist.next`, then renames files into `dist` (preserve the existing "running processes keep their chunks" behaviour: rename per file, do not delete `dist` first). Remove a leftover `dist.next` before starting.
   - Writes `<pkg>/dist/build-info.json`: `{ "package": "cli"|"mcp", "commit": "<full sha>", "dirty": boolean, "sourceHash": "<sha256 hex>", "builtAt": "<ISO>" }`.
   - Exit non-zero with a clear message if a build fails; never leave a half-written `dist`.
   - If the SDK must be built first for either bundle, do it inside the script with the same limits.
3. **Source hash** — one implementation used by the build script and by runtime staleness checks. Algorithm: sha256 over (a) `git ls-files -s -- cli/src mcp/src sdk/src` output and (b) for each path reported by `git status --porcelain=v1 -z -- cli/src mcp/src sdk/src` (modified/untracked), the path plus `git hash-object <path>` (or `deleted`). Content-based: `touch` alone must not change it. Put the runtime implementation in the SDK (`sdk/src/agent-tools/build-provenance.ts`, export `@876/projects/agent-tools/build-provenance`; node-only) with `computeSourceHash(repoDir)` and `readBuildInfo(pkgDir)`, `checkBuildCurrency(repoDir, pkgDir) → { status: 'current'|'stale'|'missing'|'unknown', info?, reason? }` ('unknown' when not in a git checkout, e.g. an npm install). The build script may call the same logic through `node` on the TS source only if Node's type stripping works on this host (`node --version` is v22.23.2); otherwise keep a small duplicate in `scripts/agent-tools/source-hash.mjs` and add a test that both produce the same hash for a temp repo.
4. **Staleness reporting** (never rebuilding):
   - `eight76 doctor` prints CLI and MCP build provenance and currency (`current`, `stale — run pnpm agent-tools:build`, `missing`, `unknown (installed package)`).
   - Non-hook CLI commands print **one** stderr warning line when the CLI build is stale (cheap check: at most one `git` call pair; skip entirely for `hook`).
   - The MCP server logs one stderr line at startup when stale and includes currency in its doctor output. Do not change MCP tool behaviour.
5. **Remove the launch gate**: delete the `PreToolUse` deny branch in `runHook` and `delegationDenial()`. Keep `launchesDelegate()` but export a detector `detectDelegateLaunch(payload): { harness: string; command: string } | null` (which delegate binary the Bash command starts, using the existing parser) for Phase 03. PreToolUse for Bash must now return `''` (no decision). Keep the PreToolUse `Bash` matcher in `hook-config.ts` (Phase 03 uses it to record launch intents).
6. **Report body in text**: `formatExecutionReport()` prints the header line, then for full reports (not summaries) the summary and the full `bodyMarkdown`. `formatExecutionReportList()` stays one line per report. Check `execution_report_get` and `execution_reports_list` handlers use the right one.
7. Remove the leftover `mcp/dist.next/` directory if present (build artifact, not tracked).

## Scope paths

`scripts/agent-tools/**` (new), `package.json` (one script line), `cli/tsup.config.ts`, `mcp/tsup.config.ts`, `cli/src/integration/doctor.ts`, `cli/src/cli.ts` (warning hook-in only), `cli/src/integration/hook-run.ts`, `cli/src/integration/*.test.ts` (tests for the removed deny), `mcp/src/doctor*.ts`, `mcp/src/build-info.ts`, `mcp/src/index.ts` (startup warning only), `mcp/src/format.ts` (+ test), `sdk/src/agent-tools/**` (new) + `sdk/package.json` exports, `cli/README.md`, `mcp/README.md` (build/install notes).

Forbidden: `/root/.local/bin/*`, harness settings, `cli/src/launch.ts` (other than nothing), guidance text.

## Tests

- SDK: `build-provenance.test.ts` with a temp git repo: hash stable across `touch`; changes on content edit; untracked file changes it; `checkBuildCurrency` statuses.
- CLI: hook tests — PreToolUse `Bash` with `codex exec …`, `nohup claude -p …`, `agy …` returns `''`; `detectDelegateLaunch` cases (reuse existing parser test cases, assert detection instead of denial).
- MCP: `format.test.ts` — full report text includes body; list stays one line each.
- Script: run `pnpm agent-tools:build` once (observe peak memory with `/usr/bin/time -v` if available; record "Maximum resident set size"); verify `dist/build-info.json` for both; run `scripts/agent-tools/eight76 --help` via `PROJECTS_REPO_DIR=/root/projects/876-projects bash scripts/agent-tools/eight76 doctor` and record the provenance lines; `echo '{}' | PROJECTS_REPO_DIR=/nonexistent bash scripts/agent-tools/eight76 hook claude-code Stop; echo $?` → `0` and no output.
- MCP typecheck (allowed) and CLI typecheck (try once) per shared rules.

## Acceptance

- `grep -nE 'tsup|pnpm|flock|-newer' scripts/agent-tools/eight76 scripts/agent-tools/876-projects-mcp` finds nothing.
- Build succeeds with DTS off; both `build-info.json` files exist; doctor shows `current`; changing one character in a `cli/src` file shows `stale`; `touch` alone does not.
- No hook returns `permissionDecision: deny` anywhere (`grep -rn "permissionDecision" cli/src` shows no deny path).
- `execution_report_get` text includes the body.
