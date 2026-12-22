# Document the repaired agent and fleet behaviour

Phase 7 · Issue PROJ-1166

## Objective

The 876 Projects documentation matches the merged behaviour of phases 1 to 5 and 8 to 10.

## Requirements

1. Read the merged code and the reports in `plans/agent-and-fleet-defect-repairs/reports/` first.
2. Update the existing pages that cover: the context call, finalizing a Run (blockers, held phases, `--complete-briefs`), plan import (`--continues`, `--supersedes`, `Held:`), session lifetime, the live view tree, fleet accounts, retiring a machine, and usage collection. Create a page only when none covers the subject.
3. Write each page as Markdown under `plans/agent-and-fleet-defect-repairs/reports/07-pages/`, with its target page named at the top. The orchestrator publishes them.
4. Also cover how Run steps move with the work: running when a worker starts or a linked pull request opens, completed when every Issue of the phase is Done, and unchanged while held.
5. Write or update the software overview pages the documentation check lists as open for `apps/api`, `cli`, `mcp` and `sdk`. Read the current list with `eight76 docs coverage --project PROJ --json`. Describe only modules that the phase reports name as changed.
6. Phase 6 is still running and changes tests only, apart from small fixes. Do not wait for it or document it.
7. Run every command example you include with `--help` or `--dry-run`, never in a way that changes data.

## Out of scope

Code changes. A `docs/` folder in the repository.

## Verification

Each statement points to the code that supports it, listed in the report.

## Constraints

- Work only in `/root/wt/proj-repairs-p7` on branch `docs/agent-and-fleet-repairs` (already checked out, dependencies installed). Edit and report; the orchestrator commits, pushes and merges.
- Pre-launch: replace wrong code outright. Add no compatibility layers or version fields.
- Leave generated files alone unless the package script regenerates them. Do not start servers, deploy, or call the live service to change data. Do not start other agents.
- Run changed test files with `pnpm --filter <package> exec vitest run <files>`, one command at a time. Packages: `@876/projects-api`, `@876/projects-mcp`, `@876/agent-runtime` (cli), `@876/projects` (sdk). Typecheck each package you changed with `pnpm --filter <package> typecheck`; build the sdk first if types look stale.
- If a test fails, check whether it also fails on `origin/main` and record the result. Never delete or weaken a test to make it pass.
- Finish every item without stopping to ask. If one can't be done, finish the rest and say why in the report.
- Write plain English in text people read: full sentences, no internal nicknames.

## Deliverables

The changes, and `plans/agent-and-fleet-defect-repairs/reports/07-documentation.md` with: Summary, Changes (one entry per Issue with cause and fix), Changed files, Verification (table), Deviations, Known limitations.
