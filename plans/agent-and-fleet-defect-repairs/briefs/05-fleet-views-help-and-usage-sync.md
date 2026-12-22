# Finish the fleet views, command help and usage sync

Phase 5 · Issue PROJ-1105 · Also delivers PROJ-1111, 1152, 1163, 1170, 1171

## Objective

Each account and live machine appears once everywhere, every command explains itself, and the usage sync records readings again.

## Current state (2026-12-22)

- **PROJ-1105.** Pull request 525 grouped `eight76 fleet status` rows by provider and name (`groupFleetAccounts`, `cli/src/daemon/fleet-command.ts:101`). The usage part of the same command still prints claude4 three times and OpenCode four times, and the context call's `fleetContext` lists claude4 three times under different `accountRef` values: a full hash, its first 12 characters, and one with no machines. claude4's fresh reading sits on one row while the others say "no reading".
- **PROJ-1111.** Pull request 532 added `eight76 fleet retire <machine>` with a migration. foxy-boxy is still listed because nobody has retired it.
- **PROJ-1163.** `eight76 run --help` says "Unknown option --help"; `eight76 plans --help` prints the global list; `eight76 delegate --help` starts with the `recipe` usage. Global help is `usage` in `cli/src/cli.ts:520`.
- **PROJ-1152.** `/usr/local/bin/usage-sync-worker.mjs` on hz-main and powerhouse imports `runCli` from `cli/dist/cli.js`. That file is now the process entry (`cli/src/bin.ts`) and exports nothing. The script also puts `/usr/local/bin/usage-readonly.d` first on PATH, whose wrapper accepts only the exact commands `claude -p /usage`, `codex app-server --listen stdio://` and `agy -p /usage --output-format json`.
- **PROJ-1170.** `inputFor` in `mcp/src/gateway/write.ts:124` drops an item's `ref` for every `create` action. Creating a comment with the Issue in the item's `ref` fails with "ref: expected a valid value".
- **PROJ-1171.** `selectFields` in `mcp/src/gateway/projection.ts` returns `{}` when a list read with `fields` matches nothing.

## Requirements

1. One account identity in one shared place, used by fleet status, usage, the board, `fleetContext` and the daemon. Match on the full account reference; treat a 12-character reference as the same account when it is a prefix of exactly one full reference on that provider. Never merge two accounts only because their labels match when both have different full references. Installs without a link show once under their account.
2. The freshest successful reading wins for an account; a failed reading from another machine never hides it.
3. Test that a retired machine is absent from status, board, account lists, `fleetContext`, admission and session start text, and that history still names it. Do not run the retire command; the orchestrator does that after the release.
4. Every command and subcommand answers `--help` and `-h` with its own usage first, exit code 0, with no network call. Add a test that walks every command in the global list.
5. Replace the script's private import with a supported command: `eight76 usage collect [--account <name>] --json`, with one result per account and a non-zero exit when none could be read. Keep the script's limits: no model turn, 3 seconds per API request, 50 seconds in total. Put the new worker script in `cli/scripts/usage-sync-worker.mjs` with a test. Do not edit `/usr/local/bin`; the orchestrator installs it on both machines.
6. Check whether the read-only wrapper blocks any command the current collector runs, and list the exact change it needs in the report.
7. When a create action's own input has a `ref` parameter that names the parent record, pass the item's `ref` to it. For any other create action, refuse an item `ref` with a message that says so. Never drop it silently.
8. A list read with `fields` always keeps the total count and the paging fields, so no matches reads as zero matches.

## Out of scope

Session files owned by Phase 4: `apps/api/src/modules/agent-sessions/` and `mcp/src/agent-session-tools.ts`.

## Verification

Tests for each item, the fleet, usage, account and help tests in cli, `mcp/src/fleet.test.ts`, the machine and account tests in api, and typechecks of cli, mcp, api and sdk.

## Constraints

- Work only in `/root/wt/proj-repairs-p5` on branch `fix/fleet-views-help-and-usage-sync` (already checked out, dependencies installed). Edit and report; the orchestrator commits, pushes and merges.
- Reproduce each defect in a failing test before you change the code.
- Pre-launch: replace wrong code outright. Add no compatibility layers or version fields.
- Leave generated files alone unless the package script regenerates them. Do not start servers, deploy, or call the live service to change data. Do not start other agents.
- Run changed test files with `pnpm --filter <package> exec vitest run <files>`, one command at a time. Packages: `@876/projects-api`, `@876/projects-mcp`, `@876/agent-runtime` (cli), `@876/projects` (sdk). Typecheck each package you changed with `pnpm --filter <package> typecheck`; build the sdk first if types look stale.
- If a test fails, check whether it also fails on `origin/main` and record the result. Never delete or weaken a test to make it pass.
- Finish every item without stopping to ask. If one can't be done, finish the rest and say why in the report.
- Write plain English in text people read: full sentences, no internal nicknames.

## Deliverables

The changes, and `plans/agent-and-fleet-defect-repairs/reports/05-fleet-views-help-and-usage-sync.md` with: Summary, Changes (one entry per Issue with cause and fix), Changed files, Verification (table), Deviations, Known limitations.
