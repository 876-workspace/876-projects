# Setup discovery run

Issue: PROJ-292 (also the discovery part of PROJ-288)
Repository: /root/wt/delegation-service (branch feat/delegation-service-defaults). Edit only there. Do not commit.
Decision: D01 in `plans/fleet-setup/decisions/`. Phase 1 added machine columns and harness installation records.

Read `AGENTS.md` first. Never read token files.

## Objective

`eight76 setup` is a safe, reported discovery run an agent can call: it sets up every harness, finds
installations and subscriptions, publishes them at once, and lists the gaps it could not fill.

## Current code

`setup` in `cli/src/integration/commands.ts` (line 226): ignores `--help`; prompts `Set up which? [all]`, and
an empty answer keeps every detected harness; prints `ok <id>: mcp <state>, hooks <state>`; publishes nothing.
`eight76 accounts detect` (`cli/src/daemon/accounts-command.ts`) finds installs and account references.
`eight76 daemon install` installs the service.

## Target shape

1. `--help` and `-h` print usage and exit 0. Without a terminal, or with an empty or closed answer, setup
   changes nothing unless `--yes` or `--harness` is given.
2. Steps, in order, each reported as `{ step, status: ok | changed | gap | failed, detail, fix }`:

   | Step | Does |
   | --- | --- |
   | `connect` | confirms credentials; gap with `eight76 connect` as the fix |
   | `harnesses` | detects every catalog harness; sets up MCP and hooks for the chosen ones |
   | `machine` | collects facts (Phase 1 columns), publishes them now |
   | `installations` | publishes harness installations now |
   | `accounts` | runs account detection, publishes accounts and installs; a gap for each install with low confidence, naming `eight76 accounts link` |
   | `daemon` | installs and starts the daemon service if missing |

3. `--json` prints `{ machine, steps[], gaps[] }`; text output prints one line per step and a gaps list.
   Exit 0 when only gaps remain, 1 when a step failed.
4. `eight76 machine report --stdin` reads a JSON object matching the machine facts schema (or a harness
   installation) and publishes it with source `agent`; invalid input prints each schema error.

## Verification

- Tests for `--help`, the non-interactive rules, each step's report, `--json`, and `machine report` validation.
- Run `pnpm --dir cli exec vitest run src/integration src/daemon/accounts-command.test.ts` plus files you touch
  and `pnpm --dir cli typecheck`. Do not run setup against this machine's real harness config.

## Deliverables

Code, tests and the Execution Report.
