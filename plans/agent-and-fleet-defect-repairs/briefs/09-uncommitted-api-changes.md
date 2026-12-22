# Recover the uncommitted request volume and API type changes

Phase 9 · Issue PROJ-1167

## Objective

Every uncommitted change in two checkouts on powerhouse is landed, already on `main`, or dropped for a stated reason.

## Sources (read only; never edit, stage, clean or remove them)

| Checkout | Holds | Known |
| --- | --- | --- |
| `/root/projects/876-projects` | 83 changed files and new ones, request volume and database observation work for `plans/catalog-sync-and-request-volume` | 33 already match `main` |
| `/root/.876/worktrees/876-projects-agex_01a2960385cf7507a242b0d3f838a29a` | 53 changed files and 2 new ones, API type errors | Pull request 544 later brought API type errors to zero, so most are probably obsolete |

## Requirements

1. For each file, compare the source with your worktree and with the source's own base commit. Sort it into: already present, still needed, obsolete, or conflicts with newer work.
2. For the request volume work, read that plan's `plan.md`, Briefs and reports first. Land only parts whose Brief is complete and whose tests pass. List the unfinished parts and leave them out.
3. For the API type changes, run the API typecheck in your worktree first. If it reports no errors, land only changes that fix a real defect, and drop the rest as obsolete.
4. Copy needed changes by hand. Never overwrite newer code with an older file.
5. Never run a migration. If a needed change includes one, land the file, check that its number does not collide, and say so in the report.
6. List each file with its category and reason in the report.

## Boundaries

Phases 1 and 3 are changing `apps/api/src/modules/agent-sessions/`, `execution-requests/`, `issue-claims/`, and the plan import, finalize, completion and status cascade files in `apps/api/src/modules/delivery/`. Where a needed change falls in one of these, list it under "Conflicts with newer work" with the exact edit, and leave the file alone.

## Verification

Every test file you land and the tests beside each changed source file, then typechecks of each changed package, `pnpm check:architecture` and `pnpm check:database`. The API typecheck needs `NODE_OPTIONS=--max-old-space-size=8192`.

## Constraints

- Work only in `/root/wt/proj-repairs-p9` on branch `fix/recovered-api-changes` (already checked out, dependencies installed). Edit and report; the orchestrator commits, pushes and merges.
- Reproduce each defect in a failing test before you change the code.
- Pre-launch: replace wrong code outright. Add no compatibility layers or version fields.
- Leave generated files alone unless the package script regenerates them. Do not start servers, deploy, or call the live service to change data. Do not start other agents.
- Run changed test files with `pnpm --filter <package> exec vitest run <files>`, one command at a time. Packages: `@876/projects-api`, `@876/projects-mcp`, `@876/agent-runtime` (cli), `@876/projects` (sdk). Typecheck each package you changed with `pnpm --filter <package> typecheck`; build the sdk first if types look stale.
- If a test fails, check whether it also fails on `origin/main` and record the result. Never delete or weaken a test to make it pass.
- Finish every item without stopping to ask. If one can't be done, finish the rest and say why in the report.
- Write plain English in text people read: full sentences, no internal nicknames.

## Deliverables

The changes, and `plans/agent-and-fleet-defect-repairs/reports/09-uncommitted-api-changes.md` with: Summary, Changes (one entry per Issue with cause and fix), Changed files, Verification (table), Deviations, Known limitations.
