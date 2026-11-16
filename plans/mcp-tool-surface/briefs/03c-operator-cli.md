---
size: medium
---

# Phase 3c: Operator commands in `eight76`

Decisions: D06. Needs Phase 0 committed (the final `route=cli` list). Can run in parallel with Phases 1–3b (it touches only `cli/`).

## Goal

Every `route=cli` row of `inventory.csv` is an `eight76` command that does what the legacy MCP tool did, through the same SDK operator client calls, so operators lose nothing when agents lose the tool.

## Owns

- `cli/src/operator/**` (new): one module per command family (`access.ts`, `routing.ts`, `policy.ts`, `deploy-rollback.ts`, `repos.ts`, `projects.ts`, `labels.ts`, `catalog.ts`), with tests
- `cli/src/cli.ts`: dispatch and usage lines for the new subcommands only
- `plans/mcp-tool-surface/reports/03c-operator-cli-report.md`

## Forbidden

`mcp/**`, the other `cli/src/**` files (Phase 4c rewrites their text), `sdk/**`, `apps/**`.

## Confirm first

- Which commands already exist and cover a row: `eight76 usage`, `eight76 fleet`, `eight76 doctor`, `eight76 deploy`. Map those rows to the existing command (write it in the report) and don't duplicate them.
- For each remaining row, the MCP handler (file in `inventory.csv` notes) and the SDK client method it calls.

## Steps

1. For each remaining row, add the subcommand named in `inventory.csv`'s `operation` column (e.g. `eight76 access grant`), with flags named after the SDK method's input fields in kebab-case. `--json` prints the SDK result; the default output is one summary line per record, matching the style of `eight76 fleet`.
2. Authentication uses the same `resolveDelegationApi` path `eight76 plans` uses.
3. Destructive commands (`deploy rollback`, `access grant`, `policy set`, `routing set`, `repos set`) require `--yes`. Without it, print what would change and exit 2.
4. Usage text: follow the existing usage block format in `cli.ts`. Command help strings are operator-facing CLI text (not agent text), so you write them, in the style of the existing lines.

## Tests

Per module: argument parsing, the `--yes` guard, and the SDK method called with mapped input (mock client). Run `pnpm --dir cli exec vitest run src/operator`, then `pnpm --dir cli typecheck`.

## Done when

Every `route=cli` row maps to a command that exists (new or existing), listed in the report as `legacy tool → command`.
