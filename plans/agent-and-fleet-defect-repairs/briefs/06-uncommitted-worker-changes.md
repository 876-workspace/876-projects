# Recover the uncommitted CLI test fixes and repair the remaining failing tests

Phase 6 · Issue PROJ-1121 · Also delivers the rest of PROJ-1135 and PROJ-1167

## Objective

Every uncommitted change in one checkout on powerhouse is landed, already on `main`, or dropped for a stated reason. The CLI, MCP, API and SDK test suites then pass in full.

## Sources (read only; never edit, stage, clean or remove them)

| Checkout | Holds | Known |
| --- | --- | --- |
| `/root/.876/worktrees/876-projects-agex_01a29602b097729ba0b4d36b9af44bfd` | 28 changed files, repairs to failing CLI tests | None match `main` |

## Requirements

1. For each file, compare the source with the integration branch and with its own base commit. Sort it into: already present, still needed, obsolete, or conflicts with newer work.
2. The other two checkouts belong to phase 9. Leave them alone.
3. For the CLI tests, run each on the integration branch first. Keep a change only when the test still fails without it. A test change that removes coverage or loosens an assertion needs a stated reason; otherwise fix the code.
4. Copy needed changes by hand into your worktree. Never overwrite newer code with an older file.
5. List each file with its category and reason in the report.
6. After the recovered changes are in, run the full cli, mcp, api and sdk suites, one package at a time, and repair every test that still fails. Decide for each whether the code or the test is wrong, from the Issue, Decision or pull request that last changed the behaviour, and say which in the report. Phase 8 repaired the MCP suite, and phase 10 repairs the SDK suite and the API suite outside delivery and sessions. The API delivery module had 4 failing tests before this delivery; the list is in a comment on PROJ-1135. Never skip, delete or loosen a test only to make it pass.

7. Phases 4 and 5 run at the same time and own the files below. Do not edit them or their tests. If a failing test needs a change there, write the exact change in the report and leave it.
   - Phase 4: `apps/api/src/modules/agent-sessions/`, `delivery.execution-sweep.ts`, `delivery.status-cascade.ts`, `runtime.repository.ts`, `mcp/src/agent-session-tools.ts`, and the session hooks in `cli/src/integration/` (including `integration.test.ts` and `hook-lineage.test.ts`).
   - Phase 5: `cli/src/daemon/fleet-command.ts`, the usage and account files in `cli/src/daemon/`, help text in `cli/src/cli.ts`, and `mcp/src/fleet*.ts`.
8. Several daemon tests fail only while the machine is busy: `daemon.integration.test.ts`, `engine.test.ts`, `engine-admission.test.ts`, `processes.test.ts` and `heavy-socket.test.ts`. Find what each one waits on and make it wait for that event instead of a fixed time. Do not only raise a timeout. Run each repaired file three times.

The three module imports listed in the phase 10 report are out of scope. The orchestrator makes those after phase 4.

## Verification

Every test file you land and the tests beside each changed source file, then typechecks of all four packages and `pnpm check:architecture` and `pnpm check:database`.

## Constraints

- Work only in `/root/wt/proj-repairs-p6` on branch `fix/recovered-worker-changes` (already checked out, dependencies installed). Edit and report; the orchestrator commits, pushes and merges.
- Reproduce each defect in a failing test before you change the code.
- Pre-launch: replace wrong code outright. Add no compatibility layers or version fields.
- Leave generated files alone unless the package script regenerates them. Do not start servers, deploy, or call the live service to change data. Do not start other agents.
- Run changed test files with `pnpm --filter <package> exec vitest run <files>`, one command at a time. Packages: `@876/projects-api`, `@876/projects-mcp`, `@876/agent-runtime` (cli), `@876/projects` (sdk). Typecheck each package you changed with `pnpm --filter <package> typecheck`; build the sdk first if types look stale.
- If a test fails, check whether it also fails on `origin/main` and record the result. Never delete or weaken a test to make it pass.
- Finish every item without stopping to ask. If one can't be done, finish the rest and say why in the report.
- Write plain English in text people read: full sentences, no internal nicknames.

## Deliverables

The changes, and `plans/agent-and-fleet-defect-repairs/reports/06-uncommitted-worker-changes.md` with: Summary, Changes (one entry per Issue with cause and fix), Changed files, Verification (table), Deviations, Known limitations.
