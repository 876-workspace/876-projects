# Agent tools

Harness hooks, the MCP launcher and the `eight76` command all run **prebuilt**
bundles. Nothing in the hook, MCP or CLI path compiles code: a hook that
rebuilt on every call took 2 GB+ of RAM on the 7 GB host and ran out of
budget. Decision: `plans/agent-delegation/decisions/D12-prebuilt-agent-tools.md`.

## What is here

| File               | Purpose                                                                                                |
| ------------------ | ------------------------------------------------------------------------------------------------------ |
| `eight76`          | Wrapper that runs `cli/dist/cli.js`. Installed as `~/.local/bin/eight76`.                              |
| `876-projects-mcp` | Wrapper that starts `mcp/dist/index.js` (MCP stdio; stdout stays clean). Installed next to `eight76`.  |
| `build.mjs`        | `pnpm agent-tools:build`: builds both bundles and records `dist/build-info.json`.                      |
| `install.sh`       | Copies both wrappers into `${BIN_DIR:-$HOME/.local/bin}`, recording this checkout as the default repo. |

## What the wrappers do

Both resolve the checkout from `PROJECTS_REPO_DIR`, defaulting to the checkout
`install.sh` recorded (or, run straight from the repo, the checkout they sit in).

- `eight76 hook …` runs the existing build under `timeout -k 1 8` and **fails
  open**: a missing build, a timeout or a kill exits 0 with no output. It never
  builds and never prints build messages.
- Any other `eight76 …` execs `cli/dist/cli.js`. A missing build prints
  `eight76: no build at <entry>; run: pnpm --dir <repo> agent-tools:build` to
  stderr and exits 1.
- `876-projects-mcp` exports `INIT_CWD` (default `$PWD`) and
  `PROJECTS_MCP_PROFILE` (default `full`; Phase 07 of the agent-delegation plan
  removes that default), then execs `mcp/dist/index.js`. A missing build prints
  a one-line stderr error naming the build command and exits 1.

## Build

```bash
pnpm agent-tools:build
```

- Builds the CLI and MCP bundles one after the other with **DTS off**
  (`AGENT_TOOLS_DTS=0`, read by `cli/tsup.config.ts`; the MCP bundle emits no
  declarations) and `NODE_OPTIONS=--max-old-space-size=3072`. `pnpm build` in a
  package, and publishing through `prepack`, keep DTS.
- Output goes to `<pkg>/dist.next`; once **both** builds succeeded, files are
  renamed into `<pkg>/dist` one at a time (chunks, source maps, entry points,
  `build-info.json` last). Running processes keep the chunks they loaded and no
  caller sees a deleted or half-written `dist`. A failed build removes
  `dist.next`, prints the reason and exits non-zero without touching `dist`.
- Old hashed chunks stay in `dist` until `rm -rf <pkg>/dist` when nothing is
  running.
- Before publishing, five-second smoke checks exercise CLI help and a hook,
  link the daemon's imports without starting it, and run MCP's credential-free
  `--build-info` startup path. Loader errors (including `Dynamic require of`)
  and timeouts fail the build and leave the existing `dist` untouched.
- The SDK needs no separate build: both bundles compile it from source through
  the `projects-source` export condition.

`<pkg>/dist/build-info.json`:

```json
{
  "package": "cli",
  "commit": "<full sha>",
  "dirty": true,
  "sourceHash": "<sha256 hex>",
  "builtAt": "<ISO>"
}
```

`dirty` means the bundled source trees (`cli/src`, `mcp/src`, `sdk/src`)
differed from `HEAD` when the build started.

## Install

```bash
scripts/agent-tools/install.sh          # BIN_DIR=/some/dir to override ~/.local/bin
```

Each wrapper is copied with this checkout's path substituted, mode 755. An
existing file is first moved to `<name>.bak-<UTC timestamp>`. The script prints
what it did and never builds or runs from a hook.

## Staleness

Staleness is content-based, never mtime-based. `sourceHash` is the sha256 of
`git ls-files -s -- cli/src mcp/src sdk/src` plus, for every path
`git status --porcelain=v1 -z` reports as modified or untracked there, the path
and its `git hash-object` (or `deleted`). `touch` alone does not change it.
The one implementation is `sdk/src/agent-tools/build-provenance.ts`
(`@876/projects/agent-tools/build-provenance`); `build.mjs` loads that file
directly through Node's type stripping.

Nothing rebuilds on staleness; it is only reported:

- `eight76 doctor` prints `cli build provenance` and `mcp build provenance`:
  `current`, `stale — run pnpm agent-tools:build`, `missing`, or
  `unknown (installed package)` (not a git checkout), with commit, source hash
  and build time.
- Every non-hook `eight76` command prints one stderr warning when the CLI build
  is stale (one `git` call pair; skipped for `hook` and the internal
  `agent __…` supervisors).
- The MCP server logs one stderr line at startup when its build is stale, and
  the MCP doctor (`mcp/dist/doctor-cli.js`, `876-projects-doctor`) lists
  `build provenance`.
