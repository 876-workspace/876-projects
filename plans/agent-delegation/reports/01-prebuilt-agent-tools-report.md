# Phase 01 report — Prebuilt agent tools, no launch gate, readable reports

Status: complete (two acceptance points need your call, see Decisions 1 and 2)
Worker: Antigravity / Claude Sonnet 5.5 / high
Started: 2026-11-08T19:08Z Ended: 2026-11-08T19:19Z

## Summary

Nothing in the hook, MCP or CLI path compiles code any more. The repo now owns both wrappers (`scripts/agent-tools/eight76`, `876-projects-mcp`) plus `install.sh` (not run) and a README. `pnpm agent-tools:build` builds the CLI and MCP bundles with DTS off and a 3072 MB heap, publishes them by per-file rename and writes `dist/build-info.json` for each. The build took 2.65 s wall and a peak RSS of 161 MB. Staleness is content-based (a source hash computed in the SDK) and is only reported: `eight76 doctor` prints both bundles' provenance, non-hook CLI commands print one stderr warning, and the MCP logs one startup line and lists it in its doctor. The PreToolUse deny is gone; `detectDelegateLaunch()` replaces `delegationDenial()` for Phase 03. `execution_report_get` now returns the summary and full body.

## Changes

| Path                                                              | Change                                                                                                                                                                                          |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scripts/agent-tools/eight76`                                     | New wrapper. Hook path fails open under `timeout -k 1 8`; normal path execs or prints the missing-build error.                                                                                  |
| `scripts/agent-tools/876-projects-mcp`                            | New wrapper. Keeps `INIT_CWD` and the `PROJECTS_MCP_PROFILE=full` default (comment says Phase 07 removes it); execs `mcp/dist/index.js`.                                                        |
| `scripts/agent-tools/install.sh`                                  | New. Substitutes the repo path, backs up to `<name>.bak-<UTC>`, chmod 755. **Not run.**                                                                                                         |
| `scripts/agent-tools/build.mjs`                                   | New. Builds both bundles into `dist.next`, then renames into `dist`, then writes `build-info.json`.                                                                                             |
| `scripts/agent-tools/README.md`                                   | New. Wrappers, build, install, staleness.                                                                                                                                                       |
| `package.json`                                                    | Script `agent-tools:build`.                                                                                                                                                                     |
| `cli/tsup.config.ts`                                              | `dts: process.env.AGENT_TOOLS_DTS !== '0'`.                                                                                                                                                     |
| `sdk/src/agent-tools/build-provenance.ts` (+ `.test.ts`)          | New: `computeSourceHash`, `readSourceState`, `readBuildInfo`, `checkBuildCurrency`, `describeBuildCurrency`, `describeBuildRecord`, `formatBuildProvenance`, `buildCommandFor`, `packageDirOf`. |
| `sdk/package.json`, `sdk/public-exports.json`                     | Export `./agent-tools/build-provenance`; listed under `nodeUtilities`.                                                                                                                          |
| `cli/src/build-currency.ts` (+ `.test.ts`)                        | New: `inspectAgentToolsBuilds()`, `staleCliBuildWarning()`.                                                                                                                                     |
| `cli/src/cli.ts`                                                  | Stale warning in the `isMain` block; skipped for `hook` and `agent __*`.                                                                                                                        |
| `cli/src/integration/doctor.ts`, `commands.ts`                    | `runDoctor(env, fetch, now, builds = null)` adds `cli build provenance` and `mcp build provenance` checks; `eight76 doctor` passes `inspectAgentToolsBuilds()`.                                 |
| `cli/src/integration/hook-run.ts`                                 | Removed `delegationDenial()` and the PreToolUse deny branch. `launchesDelegate()` now returns `DelegateLaunch \| null`; new exported `detectDelegateLaunch(payload)`.                           |
| `cli/src/delegation.test.ts`, `cli/src/harnesses/command.test.ts` | Denial assertions became detection assertions; new tests that PreToolUse Bash returns `''`.                                                                                                     |
| `cli/src/integration/integration.test.ts`                         | Doctor build-provenance test.                                                                                                                                                                   |
| `mcp/src/build-info.ts`                                           | `mcpBuildCurrency()`, `mcpStaleBuildWarning()`.                                                                                                                                                 |
| `mcp/src/index.ts`                                                | One stderr line at startup when stale.                                                                                                                                                          |
| `mcp/src/doctor.ts` (+ test)                                      | `build provenance` check (status `current`/`stale`/`missing`/`unknown`); new optional dep `buildCurrency`.                                                                                      |
| `mcp/src/format.ts` (+ test)                                      | `formatExecutionReport` prints header, summary and body for full reports; new `formatExecutionReportLine`; list uses it.                                                                        |
| `mcp/src/handlers.ts`, `handlers.delivery.test.ts`                | `execution_report_submit` receipt uses the one-line header; `execution_report_get` test asserts the body.                                                                                       |
| `cli/README.md`, `mcp/README.md`                                  | Build/install notes.                                                                                                                                                                            |

## Contracts added or changed

- `pnpm agent-tools:build` (root script) → `scripts/agent-tools/build.mjs`.
- Env: `AGENT_TOOLS_DTS=0` disables DTS in `cli/tsup.config.ts` (MCP never emitted DTS). Wrappers read `PROJECTS_REPO_DIR` (default: the checkout `install.sh` recorded, or the checkout the script sits in). `PROJECTS_MCP_DIR` is no longer read by the MCP wrapper.
- `<pkg>/dist/build-info.json`: `{ package: 'cli'|'mcp', commit: <full sha>, dirty: boolean, sourceHash: <sha256 hex>, builtAt: <ISO> }`. `dirty` = `cli/src`, `mcp/src`, `sdk/src` differ from HEAD at build start.
- Source hash = sha256 over the `git ls-files -s -- cli/src mcp/src sdk/src` output, then for each path from `git status --porcelain=v1 -z --untracked-files=all` (sorted): `\0<path>\0<git hash-object | 'deleted'>`.
- SDK subpath `@876/projects/agent-tools/build-provenance`. `checkBuildCurrency(repoDir, pkgDir)` returns `unknown` unless `repoDir/.git` and `repoDir/cli/src` exist.
- `eight76 doctor` lines: `ok|FAIL cli build provenance: <current | stale — run pnpm agent-tools:build | missing | unknown (installed package)> (commit <7>, [dirty,] source <12>, built <ISO>)`, same for `mcp build provenance`. Stale or missing exits 1.
- `eight76 <non-hook>` stderr (stale only): `eight76: this build is stale (sources changed since it was built); run: pnpm --dir <repo> agent-tools:build`.
- MCP startup stderr (stale only): `876 Projects MCP: this build is stale (sources changed since it was built); run: pnpm --dir <repo> agent-tools:build`. MCP doctor check `build provenance`.
- `detectDelegateLaunch(payload): { harness, command } | null` in `cli/src/integration/hook-run.ts`. `harness` is the `HARNESS_LAUNCH_PROFILES` id (`codex`, `claude`, `cursor` for `cursor-agent`, …). `command` is the simple command from the harness binary onward, quotes removed and **not redacted**; redact before storing.
- No hook output contains `permissionDecision`. `hook-config.ts` is untouched; the PreToolUse `Bash` matcher stays.
- MCP: `execution_report_get` text = header line, blank line, summary, blank line, `bodyMarkdown`. `execution_reports_list` and `execution_report_submit` stay one header line.

## Decisions taken during implementation

1. **The grep acceptance cannot hold literally.** `grep -nE 'tsup|pnpm|flock|-newer' scripts/agent-tools/eight76 scripts/agent-tools/876-projects-mcp` matches two lines: the required missing-build messages (`…run: pnpm --dir <repo> agent-tools:build`). There is no `tsup`, `flock`, `find -newer` or `pnpm` invocation in either wrapper. I kept the message as specified. If you want the grep clean, the message must drop `pnpm`.
2. **MCP has no DTS flag.** `mcp/tsup.config.ts` never emitted declarations; adding `dts: AGENT_TOOLS_DTS !== '0'` would turn DTS on for its normal build (more memory, no consumer). I left that file unchanged; the build script still sets `AGENT_TOOLS_DTS=0` for both.
3. Node's type stripping works here (v22.23.2), so `build.mjs` imports the SDK TypeScript directly and there is **no duplicate hash implementation**. The module therefore uses only erasable syntax and Node built-ins (noted in its header).
4. `build.mjs` builds both bundles first and publishes only if both succeed, so one failure leaves both `dist` directories untouched. Publish order per package: chunks, source maps, entry points, `build-info.json`. Each package's source hash is taken just before that package's build, so an edit made during a build shows as stale.
5. Doctor build checks are opt-in (4th argument, default `null`). `eight76 connect` also calls `runDoctor` and derives its exit code from the checks; a stale build must not fail `connect`. Only `eight76 doctor` passes the builds.
6. `execution_report_submit` now returns the one-line header, not the full body, so a submitter is not sent its own report back. This touches `handlers.ts` (see below).
7. `dirty` and the hash cover only the three source trees named in the brief; `package.json`, tsup configs and lockfile changes do not mark a build stale.
8. The wrapper's recorded path is a placeholder replaced by `install.sh`. A wrapper run straight from the repo uses its own checkout.
9. `install.sh` rejects repo paths containing `'` or a newline (the path is substituted inside single quotes).
10. No `TODO(guidance)` was needed: the stale-warning, missing-build, doctor and error lines are the ones the brief specified, not new guidance prose. They are agent-readable output; review the wording above.

## Verification

| Command                                                                                                                            | Result                                                                                                                                                         | Observed / not run / could not run here |
| ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `pnpm --filter @876/agent-runtime exec vitest run src/build-currency.test.ts src/delegation.test.ts src/harnesses src/integration` | 8 files, 229 tests passed                                                                                                                                      | observed                                |
| `pnpm --filter @876/projects-mcp exec vitest run src/format.test.ts src/doctor.test.ts src/handlers.delivery.test.ts`              | all passed (format 23, doctor 12, delivery 43)                                                                                                                 | observed                                |
| `pnpm --filter @876/projects exec vitest run src/agent-tools src/publication.test.ts src/boundaries.test.ts`                       | 3 files, 28 tests passed (provenance: 12)                                                                                                                      | observed                                |
| `NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit` in `mcp`                                 | no errors                                                                                                                                                      | observed                                |
| same in `cli`                                                                                                                      | no errors (18.6 s)                                                                                                                                             | observed                                |
| sdk / web root / api typecheck                                                                                                     | not run per shared rules; the SDK additions are node-only and tested by vitest                                                                                 | not run (host OOM risk)                 |
| `pnpm exec eslint <19 changed files + build.mjs>`                                                                                  | no output (clean)                                                                                                                                              | observed                                |
| `pnpm exec prettier --write` on changed files only                                                                                 | applied; unrelated reformatting it caused in `handlers.ts`, `cli.ts`, `doctor.ts` was reverted                                                                 | observed                                |
| `/usr/bin/time -v pnpm agent-tools:build`                                                                                          | exit 0, 2.65 s wall, **Maximum resident set size 160880 kB** (GNU time reports the largest waited-for process in the tree)                                     | observed                                |
| `cat cli/dist/build-info.json mcp/dist/build-info.json`                                                                            | both present: package cli/mcp, commit `06e5664d…`, dirty true, sourceHash `1d082296301d…`, builtAt `2026-11-08T19:15:55Z`                                      | observed                                |
| `PROJECTS_REPO_DIR=$PWD bash scripts/agent-tools/eight76 doctor \| grep provenance`                                                | `ok   cli build provenance: current (commit 06e5664, dirty, source 1d082296301d, built 2026-11-08T19:15:55.404Z)` and the same for `mcp`                       | observed                                |
| same after `touch cli/src/build-currency.ts`                                                                                       | still `current`                                                                                                                                                | observed                                |
| same after changing one character in that file                                                                                     | one stderr warning, then `FAIL cli build provenance: stale — run pnpm agent-tools:build …` and the same for mcp; file restored byte-identical, `current` again | observed                                |
| `echo '{}' \| PROJECTS_REPO_DIR=/nonexistent bash scripts/agent-tools/eight76 hook claude-code Stop; echo $?`                      | no output, `0`                                                                                                                                                 | observed                                |
| `PROJECTS_REPO_DIR=/nonexistent bash scripts/agent-tools/eight76 doctor`                                                           | `eight76: no build at /nonexistent/cli/dist/cli.js; run: pnpm --dir /nonexistent agent-tools:build`, exit 1                                                    | observed                                |
| `echo '{"tool_name":"Bash",…"codex exec x"…}' \| … eight76 hook claude-code PreToolUse \| wc -c` (built bundle)                    | `0`                                                                                                                                                            | observed                                |
| `876-projects-mcp --build-info` from `/tmp` with `PROJECTS_REPO_DIR` set; and with a nonexistent repo                              | JSON identity on stdout, exit 0; second: `cd` error, exit 1                                                                                                    | observed                                |
| `eight76 --help` through the wrapper                                                                                               | usage printed                                                                                                                                                  | observed                                |
| `grep -rn permissionDecision cli/src`                                                                                              | no matches                                                                                                                                                     | observed                                |
| `grep -nE 'tsup\|pnpm\|flock\|-newer' scripts/agent-tools/eight76 scripts/agent-tools/876-projects-mcp`                            | 2 matches, both the specified error messages                                                                                                                   | observed (see Decision 1)               |
| `scripts/agent-tools/install.sh`                                                                                                   | `bash -n` only; not executed, as instructed                                                                                                                    | not run                                 |
| `876-projects-mcp` full server start with credentials                                                                              | not exercised (no credentials used); startup stale line covered only by `mcpStaleBuildWarning` code path and the CLI-equivalent test                           | not run                                 |
| `mcp/dist.next/`                                                                                                                   | does not exist                                                                                                                                                 | observed                                |

I also started `node scripts/verify-sdk-package.mjs` by mistake and killed it; it is not counted as a check.

## Out-of-scope edits

- `mcp/src/handlers.ts` — one import and the `execution_report_submit` receipt line (Decision 6); the brief asks to check the report handlers.
- `cli/src/integration/commands.ts` — pass the build currency to `runDoctor` for `eight76 doctor` (the doctor entry point is not in the scope list by name).
- `mcp/src/handlers.delivery.test.ts`, `cli/src/build-currency.ts` (+ test), `sdk/public-exports.json` — supporting changes for the above.

## Not done / remaining work

- `install.sh` was not run and the installed wrappers were not exercised; run it, then re-check `eight76 doctor` from `~/.local/bin`.
- `cli/src/api-version.ts` (`inspectMcpBuildCurrency`) and `eight76 mcp doctor` still recommend `PROJECTS_MCP_REFRESH=1 876-projects-mcp --doctor`, which belongs to the old rebuilding launcher and no longer does anything. Out of scope here; replace with the new build command when that text is next touched.
- `dist` keeps old hashed chunks forever (existing behaviour, needed so running processes keep theirs). `cli/dist` now has 46 files. Prune by hand when no harness is running.
- The existing host wrappers in `/root/.local/bin` still rebuild until `install.sh` replaces them.

## Notes for later phases

- Phase 03: use `detectDelegateLaunch(payload)` from `hook-run.ts`; it is detection-only, never denies, and its `command` must be passed through `redactSecrets` before storage. PreToolUse Bash currently falls through `normalizeHookPayload` and returns `''`; record the launch intent before that point in `runHook`.
- Phase 07: remove the `PROJECTS_MCP_PROFILE` default from `scripts/agent-tools/876-projects-mcp` (comment marks the line).
- Rebuild after any source change with `pnpm agent-tools:build`; `eight76 doctor` shows `current` or `stale`.
- Fixtures: `sdk/src/agent-tools/build-provenance.test.ts` and `cli/src/build-currency.test.ts` build a temp git repo; `cli/dist/cli.js` URL as `moduleUrl` stands in for an installed CLI.
- `runDoctor` takes `builds` as a 4th argument; pass `null` (the default) where build state must not affect the result.

## Orchestrator review

Verdict: **accepted** (2026-11-08, 19:20 UTC).

- Decision 1 (grep matches only the required missing-build messages) and Decision 2 (MCP config never emitted DTS, left unchanged): accepted as reasoned.
- Decisions 5 and 6 (doctor build checks opt-in; `execution_report_submit` receipt stays one line): accepted.
- Reviewed: both wrappers (no build logic), `hook-run.ts` deny removal and `detectDelegateLaunch`.
- Re-ran: CLI `vitest run src/build-currency.test.ts src/delegation.test.ts src/harnesses src/integration` → 229 passed (observed); MCP `format/doctor/handlers.delivery` → 78 passed (observed); SDK `src/agent-tools` → 12 passed (observed).
- Installed the wrappers: `bash scripts/agent-tools/install.sh` (backups `/root/.local/bin/{eight76,876-projects-mcp}.bak-20261108T191956Z`); `grep -c tsup` on both installed files → 0; `eight76 doctor` → cli and mcp build provenance `current`; `echo '{}' | eight76 hook claude-code Stop` → exit 0, no output (all observed). Hooks no longer rebuild anything; already-running MCP processes keep their old binary until their session restarts.
- Follow-up carried to Phase 08: replace the stale `PROJECTS_MCP_REFRESH=1 876-projects-mcp --doctor` advice in `cli/src/api-version.ts` (`inspectMcpBuildCurrency`) and `eight76 mcp doctor` with `pnpm --dir <repo> agent-tools:build`.
- Remember after every phase that edits `cli/src`, `mcp/src` or `sdk/src`: run `pnpm agent-tools:build` so hooks and new MCP sessions use current code.
