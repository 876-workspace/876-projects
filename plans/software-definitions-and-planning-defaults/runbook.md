# Runbook: software definitions and planning defaults

Who runs which brief on which model, in what order, what may run in parallel, how a worker is launched, how the orchestrator reviews and commits, and where the run stands. Design is in `plan.md`; this file is operations only.

## 1. Workers and models

Routing follows the owner's standing order (2026-11-09). If the owner's accounts or limits have changed at launch, the owner's current order wins and this table is updated first.

| Who | Harness / account | Model / effort | Takes |
| --- | ----------------- | -------------- | ----- |
| Implementer | `agy`, `agy2`, `agy3`, used in rotation | `gemini-3.8-flash-high` | every brief not marked Sonnet |
| Critical implementer | `agy3` (`gemini-4-argon-medium`), else a Claude Code subagent | `sonnet`, effort medium | briefs marked **Sonnet** below |
| Fixer | `agy3` (`claude-sonnet-5-5-low`), else a Claude Code subagent | `sonnet`, effort low | every fix pass, as a continuation of the same brief |
| Orchestrator | Claude Code | the session's model | Phases 0 and 11, all text in `guidance/`, every brief, reviews, git, migrations |

Sonnet briefs: **02** (the data migration and the `docs_write` failure path), **04** (authorization across Projects), **06b** (import writes), **08a** (reference target and access to document bodies).

Never use a swarm or multi-agent mode of a harness for these briefs. One worker per brief.

## 2. Order and parallel work

One writer per working tree at a time. A brief starts only after the previous one is accepted (§4).

```
Wave 1:   0 ──▶ 1 ──▶ 2 ──▶ 3
                └──▶ 5            (after 1 is committed: both edit sdk/src/guidance/seed.ts)
Wave 2:   4        6a ▶ 6b ▶ 6c ▶ 6d ▶ 6e        7
Wave 3:   8a ▶ 8b ▶ 8c      9      10 (monorepo)      11
```

| Wave | Order | May run in parallel |
| ---- | ----- | ------------------- |
| 1 | 1, 5, 2, 3 | nothing: 1 and 5 share `sdk/src/guidance/seed.ts`; 2 and 3 share `apps/api/src/modules/docs/docs.init.ts` |
| 2 | 4, 6a–6e, 7 | **4** beside **6a–6b** (software module versus plans and delivery modules). **7** only after 6b: both edit `delivery.plan-import.ts` |
| 3 | 8a–8c, 9, 10, 11 | **9** beside **8a** (docs templates and collectors versus decision references). **10** beside any Community brief: it is in `/root/projects/876` |

Host limit: at most two workers at once, and none beside a dev server plus a type-check.

Every brief is written. Before launching one, the orchestrator checks each point under its "Confirm first" against the code as it then is and corrects the brief when the code differs; the difference is never left for the worker.

## 3. Launch

Give the worker its brief and nothing else. It starts with no context; the brief names everything it must read.

```
You are implementing one brief of a plan in the repository at /root/projects/876-projects.

Read this file and do exactly what it says, from start to finish:
plans/software-definitions-and-planning-defaults/briefs/01-vocabulary-and-kinds.md

It tells you which other files to read first. Finish the whole brief yourself,
including tests, the listed checks and the report. Do not commit.
```

Track each launched worker by its process id and working directory. Check every ten minutes without output; report to the owner only an exit or a stall. Never read a worker's logs or transcript: judge by the report, the diff and the checks.

A continuation prompt adds one line: `You are a continuation (attempt N). Read the existing report at reports/<stem>-report.md and the review appended to it first.`

## 4. Review, once per brief

Review only when `reports/<stem>-report.md` exists.

1. Read the report: outcome, deviations, "How it works now", not done.
2. Read the diff (`git status`, `git diff`). Check:
   - every changed path is inside the brief's Scope, or is listed under "Out-of-scope edits" with a reason;
   - every text an agent or user reads equals `guidance/` exactly (diff the fenced text against the installed text);
   - no compatibility alias, no dual path, no `V2`, `legacy` or `new` in a name;
   - "How it works now" matches the diff.
3. Re-run the brief's checks yourself, scoped as written. A check counts only once observed.
4. Append `## Orchestrator review (attempt N)` to the report: each finding as `file:line — what is wrong — required fix`, or "No findings".
5. Findings go to the fixer as one continuation of the same brief. The orchestrator does not patch code.
6. Commit: one commit per accepted brief, with its report. Follow `.agents/skills/git-workflow/SKILL.md`. No AI attribution lines.
7. Update §5, then upload: `eight76 plans import plans/software-definitions-and-planning-defaults` (D11).

### Brief-specific review points

| Brief | Check in the diff |
| ----- | ----------------- |
| 01 | `SOFTWARE_ENTITY_KINDS` has fifteen entries with `business-rule` directly after `workflow`. Every kind text equals `guidance/definitions.md` §3.2 character for character. `softwareKindFamily` has no default branch. The generated document is byte-equal to the script's output. No file under `apps/api` changed. |
| 05 | `planning.repoStorage` default is `during-work`; its schema values are unchanged. The guide body equals `guidance/planning-records.md` §1. The orchestrator line is inserted at the stated position and nothing else in `ORCHESTRATOR_INSTRUCTIONS` changed. `walkthrough` is `required` and sits directly after `changes`. |

For every other brief, the review checks its Scope, its Contracts and its Tests as written, and that installed text equals `guidance/`.

## 5. Status

| Phase | Brief | State | Commit | Report | Notes |
| ----- | ----- | ----- | ------ | ------ | ----- |
| — | plan, decisions, guidance | **decided** 2026-11-13 | uncommitted on `main` | — | D01–D16 accepted; every brief written |
| 0 | orchestrator | not started | — | — | Starts when the monorepo plan is complete |
| 1 | `briefs/01-vocabulary-and-kinds.md` | **done** 2026-11-13 | see git log | `reports/01-vocabulary-and-kinds-report.md` | Reviewed, no findings. |
| 2 | `briefs/02-one-mapping-for-pages-and-seeds.md` | **done**, migration not applied | see git log | `reports/02-one-mapping-for-pages-and-seeds-report.md` | Codex terra. Reviewed. Owner go needed for migrate deploy. |
| 3 | `briefs/03-product-areas-from-a-catalog.md` | **done** 2026-11-13 | see git log | `reports/03-product-areas-from-a-catalog-report.md` | Reviewed, no findings. |
| 4 | `briefs/04-relations-across-projects.md` | **done** 2026-11-13 | see git log | `reports/04-relations-across-projects-report.md` | Reviewed, no findings. DB cascade test not run. |
| 5 | `briefs/05-planning-folder-default-and-guide.md` | **done** 2026-11-13 | see git log | `reports/05-planning-folder-default-and-guide-report.md` | Reviewed, no findings. |
| 6 | `briefs/06-plan-documents.md`, 06a–06e | 06a–06e **done** | see git log | `reports/06a-plan-document-entity-report.md` | Both migrations (02, 06a) are already applied to the shared database: see 06a report. |
| 7 | `briefs/07-completeness-check.md` | **done** | — | — | |
| 8 | `briefs/08-why-it-is-this-way.md`, 08a–08c | **done** | — | — | 08a Sonnet |
| 9 | `briefs/09-interface-and-statistics-pages.md` | **done** | — | — | |
| 10 | `briefs/10-monorepo-inputs.md` | **done in clone**, pin and commit after merge | — | — | Needs monorepo P11 `done` |
| 11 | orchestrator | **done**; folder import pending (needs merge) | — | — | |

## 6. Steps only the orchestrator performs

### Phase 0

1. Confirm the monorepo plan is complete: `/root/projects/876/plans/product-sdks-and-operator-scope/runbook.md` §2.
2. Re-read its `plan.md` §5 and `decisions/D13`–`D15`. Compare with `guidance/definitions.md` §2 and §8 and with D03, D08 and D09 here. Correct this folder first if a contract changed.
3. Ask the owner whether any choice in `plan.md` §12 should be reversed. For each one reversed, amend its decision file and fix the briefs it lists.
4. Create the branch `feature/software-definitions-and-planning-defaults` from `main`.
5. File the Issues in `plan.md` §10 and note their identifiers in §7.

### After Phase 2: the data migration

Development and production share one database.

1. Read the migration SQL in the report and in the file. It must be exactly one `UPDATE` on `projects_software_entities` with the predicate `kind = 'module' AND profile = 'business-rule'`.
2. Count the rows it will change with a read-only query and record the number in the review.
3. `pnpm --filter @876/projects-api exec prisma migrate deploy` only with the owner's go, then confirm the count is zero.

### After Phase 6: the table migration

Same procedure. The SQL must be one `CREATE TABLE`, its indexes and nothing else.

### Phase 10

The monorepo branch `feat/projects-software-map-inputs` starts from the monorepo's `main` after its own plan is merged. The Community pin is bumped only to a commit that is on Community `main`.

### Phase 11

Diff every installed agent-facing text against `guidance/`. Update `docs/architecture/projects-progressive-documentation.md`, `docs/projects/domain-model.md`, `docs/projects/mcp-agent-guide.md`, `docs/architecture/editions-feature-map.md` and `sdk/src/product/editions.ts`. Run `pnpm check:instructions`. Import this folder. Write `reports/11-final-report.md`. Removing the folder is a separate pull request and needs the owner's agreement.

## 7. Tracking

876 Projects, Project `PROJ`. Issue: **PROJ-184**, "Pin software definitions and make the planning folder the default" (created 2026-11-13). Phase Issues are filed in Phase 0 and listed here. The files in this folder are the source of truth for design and briefs during the run; Projects records state and receives the upload after each accepted brief.

## 8. Changes to this plan

Change a decision by editing its file and adding a dated line under "Amendments", then fix every brief the change touches before launching it.

| Date | Decision | Change |
| ---- | -------- | ------ |
| 2026-11-13 | — | Plan proposed |
| 2026-11-13 | D01–D16 | Accepted at the owner's request to decide now. D10, D11 and D15 amended: 876 does not force a planning layout or a check; the completeness check is off by default. Every brief written. |
| 2026-11-13 | D07, brief 04 | Advisor (Opus medium): no per-Project read rule exists; cross-Project relations require the same organization; redaction and `projects/software-relation-forbidden` removed. Migrations 02 and 06a left applied. |
