# D12 — Hooks, MCP and the daemon run prebuilt artifacts; nothing compiles at runtime

Status: accepted (2026-11-08).

## Context

`/root/.local/bin/eight76` and `/root/.local/bin/876-projects-mcp` (host files, not in the repo) rebuild with `tsup` when any source is newer than `dist`. The DTS step needs > 2 GB, OOMs on the 7 GB host, took 100 s with a 4 GB heap, and a failed rebuild left `dist` stale so every hook call (including every Claude Stop hook) started another 2 GB rebuild; the kernel OOM killer then killed `tsc`. mtime staleness also misfired on a 216-byte stub entry.

## Decision

- Repo-owned wrappers `scripts/agent-tools/eight76` and `scripts/agent-tools/876-projects-mcp` only `exec` the built entry. On the normal path a stale build prints one stderr warning naming the build command; on the hook path nothing is printed and nothing is built.
- `pnpm agent-tools:build` (script `scripts/agent-tools/build.mjs`) builds SDK-dependent CLI and MCP bundles with DTS disabled (`AGENT_TOOLS_DTS=0` read by both `tsup.config.ts` files), a bounded heap (`--max-old-space-size=3072`), into a side directory renamed into `dist`, and writes `dist/build-info.json` `{ commit, dirty, sourceHash, builtAt }`.
- Staleness = `sourceHash` (hash of `git ls-files -s` + content hashes of modified tracked files under `cli/src`, `mcp/src`, `sdk/src`) differs from the current value; never mtimes.
- `eight76 doctor` reports CLI/MCP build provenance and staleness.
- `scripts/agent-tools/install.sh` installs the wrappers into `~/.local/bin` (run by the orchestrator/user, never by hooks).
- Publishing (`prepack`) keeps DTS for the npm package.
