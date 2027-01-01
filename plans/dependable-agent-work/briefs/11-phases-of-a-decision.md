# Phases of a Decision

Issues: PROJ-1617. Report: `reports/11-phases-of-a-decision.md`.

## Objective

876 knows which phases of a plan a Decision applies to, from the files of the planning folder, and shows it from both sides.

## Scope

- `sdk/src/planning-folder.ts` and its tests
- `apps/api/src/modules/delivery/delivery.plan-import.ts`, step 8 only
- `apps/api/src/modules/delivery/delivery.decision-references.ts`, `delivery.phase-service.ts`, `delivery.decision-inbox.ts` (`describeDecisionScope`), `delivery.phase-context.ts`
- `cli/src/plans.ts`, `formatDecisionFile`
- `sdk/src/guidance/seed.ts`, the text about the planning folder and the template of a Decision
- `src/app/(app)/projects/[projectId]/plans/[planId]/phases/page.tsx` and `src/features/decisions/decision-record-view.tsx`

## Faults to repair

| Issue | Fault | Where | What is wrong | Wanted |
| --- | --- | --- | --- | --- |
| PROJ-1617 | Imported Decision without its phases | `delivery.plan-import.ts:2249` | `createScopedDecision` gets `{ planId }` only. | One reference for each phase. |
| PROJ-1617 | Words of a status that are ignored | `sdk/src/planning-folder.ts`, the status of a Decision | `Status: agreed` and `Status: open` both become proposed without a word about it. `Status: accepted as the default, open to the owner` becomes accepted. | See point 2. |

Confirm each one in the code first.

## Current code

- `DecisionReference` already links a Decision to a `phase` with the relation `governs`. `cascadeImplementationStart` and `findOpenDecisionBlockersForBrief` already read such a reference, so an open question can hold back one phase.
- `Decision.phaseId` holds one phase. It stays for a Decision that is made inside a phase.
- `ParsedDecision` has no phases. Files can have front matter, for example `supersedes`.
- A Decision with a sourceRef is found again by the next import, also when its number changed.

## Target design

### 1. In the folder

Front matter of a Decision file: `phases: [2, 5]`. Accept one number, a list, and the text `all`. No key and `all` mean the whole plan.

A Brief that names a Decision by its file (`decisions/D05-approval-of-a-plan.md`) or by its number (`D05`) adds its phase, when that file is in the same folder. A reference to another folder does not count: the path then contains another plan. A Decision with `phases` uses only that list, so the author has the last word.

A number of a phase that the plan does not have is a problem in the report of the import, with the path. The rest is imported.

### 2. Status words

The first word decides, without regard to capitals. `proposed` and `agreed` mean an agreed Decision that waits for approval. `open` means an open question and sets `kind: open-question`, as `OPEN:` in the title does. `accepted`, `rejected` and `superseded` stay. When more text follows and contains the word `open`, it is an open question. Any other word is a problem in the report, and the Decision is imported as proposed.

The import still cannot accept a Decision for an agent. It says so once: how many files say accepted, and that the approval of the plan accepts them.

### 3. In the database

After phases and Decisions exist, compare the wanted references with those the import wrote before, and add or remove only the difference, in one write. References that a person or an agent made by hand stay. Mark the ones of the import by `provenance: imported`. A dry run lists the changes. A second import changes nothing.

### 4. Reading

- A phase lists its Decisions: those with its `phaseId` and those that reference it, each once. `GET /delivery/phases/:phaseId/decisions` and the context of a Brief use the same query.
- A Decision lists its phases. `describeDecisionScope` says "Phases 2, 5" when it names several.
- `formatDecisionFile` writes `phases`, so that an export and an import give the same record.

### 5. Screens

The list of phases of a Plan shows under each phase the titles and states of its Decisions, as links, with the existing chip for a Decision. The page of a Decision shows its phases among its properties. Nothing else changes.

## Tests to write

| Case | Expected |
| --- | --- |
| `phases` as a number, a list, `all`, and missing | The phases, or the whole plan |
| A Brief names `D05`, and `phases` is missing | The phase of the Brief |
| A Brief names a Decision of another plan | No link |
| A phase that does not exist | One problem, all else imported |
| Import, remove a phase from the file, import again | One reference less; one made by hand stays |
| The same import twice | No write |
| Each status word of point 2 | As written there |
| An open question on Phase 2 | It holds back Briefs of Phase 2 only |
| Export and import | The same phases |

## Constraints

Phase 3 changes step 9 (reports) in the same file, and Phase 10 the fields of a Decision. Do not move code there. Use one query for all phases of a page, never one for each row.

## Acceptance criteria

- [ ] A plan with front matter in its Decisions shows them under the right phases after one import.
- [ ] The import names every status word and every phase it did not understand.
- [ ] The text about the planning folder explains `phases` and the words of the status with one example.

## Verification

`pnpm test:shared`, `pnpm test:api:delivery-db` with PostgreSQL, the changed test files, and the typecheck of `sdk`, `apps/api`, `cli` and the web app. Import `plans/dependable-agent-work` in a test database and name the links it made in the report.
