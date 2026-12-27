# Codex home without the 876 server

Issue: PROJ-1501. Report: `reports/15-codex-home-without-the-876-server.md`

## Objective

A worker starts with a Codex home that does not define the 876 server.

## Scope

- `cli/src/harnesses/command.ts`: only `forwardCodexMcpEnv` and its callers
- the test file beside each of them

## Current code

- `forwardCodexMcpEnv(command, names)` adds `-c mcp_servers.876-projects.env_vars=[...]`. When `config.toml` of the Codex home has no such server, Codex refuses to start: "invalid transport in mcp_servers.876-projects".
- `CANONICAL_PROJECTS_MCP` in `cli/src/sync.ts` holds the `command` and the `args` of the server. `tomlSection` in the same file finds the section in a file.
- The Codex home is `CODEX_HOME` of the worker's environment, or `~/.codex`.

## Requirements

1. When the server is missing in `config.toml` of the Codex home, or the file does not exist, add two more options before `env_vars`: `-c mcp_servers.876-projects.command="..."` and `-c mcp_servers.876-projects.args=[...]`, from `CANONICAL_PROJECTS_MCP`.
2. When the section is there, change nothing.
3. Reading the file is done by the caller, and `forwardCodexMcpEnv` gets a boolean, so that it stays a pure function. Export the function that finds the section from `sync.ts` and use it. Do not write a second one.
4. A file that cannot be read counts as missing. Never write to the file.

## Tests to write

- Section present: the command is as today.
- Section missing: `command`, `args` and `env_vars` are there, in this order.
- No file: the same as missing.

## Verification

`pnpm --dir cli exec vitest run src/harnesses/command src/sync --maxWorkers=2`. Read `guidance/worker-rules.md` of this plan first.
