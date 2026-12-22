# Recover uncommitted fixes from three worker checkouts

Phase 6 · Issue PROJ-1167 · Also delivers PROJ-1121, 1135, 1151

## Objective

Every uncommitted change in three checkouts on powerhouse is landed, already on `main`, or dropped for a stated reason. The CLI, MCP, API and SDK test suites then pass in full.

## Sources (read only; never edit, stage, clean or remove them)

| Checkout | Holds | Known |
| --- | --- | --- |
| `/root/.876/worktrees/876-projects-agex_01a29602b097729ba0b4d36b9af44bfd` | 28 changed files, repairs to failing CLI tests | None match `main` |
| `/root/.876/worktrees/876-projects-agex_01a2960385cf7507a242b0d3f838a29a` | 53 changed files and 2 new ones, API type errors | Pull request 544 later brought API type errors to zero, so most are probably obsolete |
| `/root/projects/876-projects` | 83 changed files and new ones, request volume and database observation work for `plans/catalog-sync-and-request-volume` | 33 already match `main` |

## Requirements

1. For each file, compare the source with the integration branch and with its own base commit. Sort it into: already present, still needed, obsolete, or conflicts with newer work.
2. For the request volume work, read that plan's `plan.md`, Briefs and reports first. Land only parts whose Brief is complete and whose tests pass. List the unfinished parts and leave them out.
3. For the CLI tests, run each on the integration branch first. Keep a change only when the test still fails without it. A test change that removes coverage or loosens an assertion needs a stated reason; otherwise fix the code.
4. Copy needed changes by hand into your worktree. Never overwrite newer code with an older file.
5. List each file with its category and reason in the report.
6. After the recovered changes are in, run the full cli, mcp, api and sdk suites, one package at a time, and repair every test that still fails. Decide for each whether the code or the test is wrong, from the Issue, Decision or pull request that last changed the behaviour, and say which in the report. Before phase 6, the MCP suite had 17 failing tests and the API delivery module had 4; both lists are in comments on PROJ-1121 and PROJ-1135. Never skip, delete or loosen a test only to make it pass.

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
