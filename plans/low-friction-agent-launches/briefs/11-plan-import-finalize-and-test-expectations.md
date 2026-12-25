# Plan import, finalize and test expectations

## Objective

Importing a plan and finalizing a Run touch only the records they own, and a reviewer sees when a change bent a test.

## Scope

- `apps/api/src/modules/delivery/delivery.plan-import.ts`, `delivery.plan-import-write.ts`, `delivery.run-closeout.ts`, `delivery.run-finalize.ts`
- `cli/src/plans.ts`, `cli/src/run-finalize.ts`, `run-finalize-merge.ts`, `cli/src/cli.ts`
- New: `cli/src/test-expectations.ts`
- The tests beside these files

Read `../plan.md` first.

## Requirements

### 1. Two plans with the same folder name

An import finds its Plan by `plan:<folder>` in the project. A second orchestrator with a new folder of the same name and no manifest rewrote a live plan on 23 December 2026.

| Import has | Existing Plan has | Result |
| --- | --- | --- |
| A manifest that names that Plan | Any Issue | Updates it, as today |
| No manifest, or one for another Plan | The same Issue | Updates it, as today |
| No manifest, or one for another Plan | Another Issue | Refused before any write |
| No manifest and no Issue | Any Issue | Refused before any write |

The refusal names the existing Plan, its Issue and Run, and says: use another folder name, or run `eight76 plans pull` to continue that Plan. The check comes before the Goal, Issue, Plan and Briefs are written, and it also runs with `--dry-run`. A Plan that is completed or canceled still blocks the name; say so in the text.

### 2. The preview finds what the import refuses

`--dry-run` runs every check of the real import, including `checkRecordWriting` on each Goal, Issue, Brief, Decision and Report, and the length and format limits of the API schemas. Both go through one function that returns all findings with file, line where known, field and message. The case that was reported: a Brief whose header line has a third part between Issue and Report. The answer of the real import names the file too, and never only `field: description`.

### 3. Finalize closes only what was delivered

`classifyIssueKeys` in `delivery.run-closeout.ts` guesses from the wording of the pull request. Make it exact when the author was:

- A line in the body that starts with `Issues:` is the full list of delivered Issues. Keys anywhere else are then ignored, also in the title.
- Without that line the present rules apply.
- The answer, with and without `--dry-run`, lists which Issues close and which stay open, and why.
- The caller's own session is not ended by finalizing, unless it belongs to that Run and has no other open work. Report each session that was ended. A finalize with `--pr` and no `--run` looks up the Run from the delivered Issues, and refuses when it finds none or several. It never falls back to the caller's Run.

### 4. Changed test expectations

`eight76 review expectations [--base <ref>] [--json]` reads the Git diff between the merge base and the working tree, and lists in this order:

1. Changed or removed expectations in tests about permissions, sign-in, sessions, tenants or money. Decide it from the path, the test name and the values 401, 403 and 404.
2. Other changed or removed expectations.
3. Tests that were removed, skipped or given `.only`.
4. A changed snapshot, as one line per file.

Each entry has the file, line, test name, the old and the new line, and whether product code of the same module changed too. An added expectation is not listed. Recognise `expect(...)` and `assert` in TypeScript and JavaScript tests, also over several lines: use the TypeScript parser that the repository has, and not only patterns on lines.

The report that the daemon files for a worker, and `execution.report` from the command line, add a line "Changed expectations: 3, 1 about permissions" when there are any, and the full list to the report's body. It informs and never blocks.

## Constraints

- A refused import leaves no record behind.
- Never run the code of the repository that is reviewed.

## Out of scope

Renaming imported plans, and judging whether a changed expectation is right.

## Verification

- `vitest run` on every test file you change and the existing tests of every file you change.
- Typecheck of `cli`, `sdk` and `apps/api`.
- New tests: every row of the import table; one fixture that the preview and the import both refuse with the same text; a pull request with an `Issues:` line that mentions another key; and a small Git repository made in a temporary folder with each of the four kinds of change.

## Deliverables

The code, the tests and `plans/low-friction-agent-launches/reports/11-plan-import-finalize-and-test-expectations.md`.
