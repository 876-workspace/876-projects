# Runbook: progressive documentation standard

Who runs which brief, in what order, how a worker is launched and reviewed, and where the run stands. Design is in `plan.md`.

## 1. Workers and models

Same routing as `plans/software-definitions-and-planning-defaults/runbook.md` §1, re-checked against the owner's accounts at launch.

| Who | Model / effort | Takes |
| --- | -------------- | ----- |
| Implementer | `gemini-3.8-flash-high` on `agy`, `agy2`, `agy3` in rotation | every brief not marked Sonnet |
| Critical implementer | Sonnet, effort medium | **05** (the gate and its data migration), **07a** (the gap computation), **09a** (reads across Projects), **13a** and **13b** (what every agent is told) |
| Fixer | Sonnet, effort low | every fix pass, as a continuation of the same brief |
| Documentation worker (Phase 11) | `gemini-3.8-flash-high` | documentation Briefs, one entity each |
| Orchestrator | Claude Code | Phases 0, 10 and 11's planning, all text in `guidance/`, every brief, reviews, git, migrations |

Never use a swarm or multi-agent mode of a harness for these briefs.

## 2. Order and parallel work

One writer per working tree at a time.

```
Wave 1:   0 ▶ 1 ▶ 2 ▶ 3 ▶ 4
Wave 2:   5        6a ▶ 6b        7a ▶ 7b ▶ 7c ▶ 12
Wave 3:   13a ▶ 13b        8a ▶ 8b ▶ 8c ▶ 8d ▶ 9a ▶ 9b ▶ 9c ▶ 10
Wave 4:   11
```

| Wave | May run in parallel |
| ---- | ------------------- |
| 1 | nothing: every brief edits `sdk/src/docs-templates.ts` or builds on the previous one |
| 2 | **5** (delivery module) beside **6a** (docs collectors). **7a** after **6b**: both edit `apps/api/src/modules/docs`. **12** after **7c**: both edit `sdk/src/guidance/seed.ts` and `contracts.ts` |
| 3 | **13a** and **13b** (API) beside **8a**–**8d** (web reader); one writer at a time inside the web reader; **10** last |
| 4 | documentation Briefs for different Projects may run two at a time |

Host limit: at most two workers at once.

## 3. Launch and review

Give the worker its brief and nothing else:

```
You are implementing one brief of a plan in the repository at /root/projects/876-projects.

Read this file and do exactly what it says, from start to finish:
plans/progressive-documentation-standard/briefs/01-definitions-and-guide.md

It tells you which other files to read first. Finish the whole brief yourself,
including tests, the listed checks and the report. Do not commit.
```

Review once per brief, when its report exists: read the report, read the diff, re-run the brief's checks yourself, append `## Orchestrator review (attempt N)` to the report with each finding as `file:line — what is wrong — required fix` or "No findings", send findings to the fixer as one continuation of the same brief, commit one brief per commit with its report, update §4, then upload the folder with `eight76 plans import`.

Before launching a brief, check each point under its "Confirm first" against the code as it then is. Correct the brief when the code differs; never leave the difference for the worker to resolve.

Additional review points for this plan:

- Every installed text equals `guidance/documentation-standard.md` or `guidance/agent-text.md` character for character.
- No stored key of a mode, audience, status or existing page kind changed.
- Nothing a worker wrote makes a record or a stage mandatory (D17). The words "must" and "required" do not appear in the process guide.
- No code or text names a layer (D01).
- `docsTier1Gate` appears nowhere after Phase 5.
- A phase that changes what `docs_check` returns includes a test at each of the three depths.
- After Phase 12, this run follows its own process: every report of Phases 13 and later has "How it works now" and "Documentation", and the orchestrator reads the published pages with the diff.
- Phase 11 reports are judged by reading the published pages, not the report: each page starts in plain words, names its sources and marks what it could not confirm.

## 4. Status

| Phase | State | Notes |
| ----- | ----- | ----- |
| — | **plan decided** 2026-11-13, uncommitted on `main` | D01–D26 accepted; briefs for every phase written |
| 0 | not started | Starts when the definitions plan's Phases 1–9 are merged |
| 1–9, 12, 13 | briefs written | "Confirm first" points are checked before each launch |
| 10 | not started | orchestrator |
| 11 | brief written | Starts with Invoice's Invoices and Payments areas and the Billing service unless the owner names others |

## 5. Steps only the orchestrator performs

### Phase 0

1. Check the "Confirm first" points of briefs 01–04 against the code after the definitions plan's Phases 1–9. Correct the briefs.
2. Assign a level to every field of the templates not listed in `guidance/documentation-standard.md` §6, and write a description for every field that has none. Add them to that file as §6.9; brief 02 installs them verbatim.
3. Create the branch and file the phase Issues and the follow-up Issues of `plan.md` §10.

### After Phase 5: the gate migration

Development and production share one database.

1. Read the migration SQL. It must only insert or update organization-scope preference rows for `docs.gate` from existing policy rows, then drop the policy column.
2. Count the policy rows with `docsTier1Gate = true` with a read-only query and record the number.
3. Apply it only with the owner's go, then confirm the same number of organizations resolve `docs.gate` to `contracts`.

### Phase 11: adoption

1. Set `docs.depth: extensive` and `docs.gate: all` for 876's organization in preferences. Confirm in the monorepo that `documentation` is entitled on every Cloud plan (D21); if not, that is one brief in `/root/projects/876`.
2. For each Project (`INV`, `CONS`, `CLOUD`, `PROJ`): run the first map (`guidance/agent-text.md` §2.4) and record the `docs_gaps` totals.
3. For each area the owner names: one documentation Brief per Product Area or Subsystem, from `docs_gaps`.
4. Read every published page. Send back the ones that do not start in plain words or that state guesses as facts.
5. Give the owner the System map link and the list of documented areas. Record the owner's verdict in `reports/11-adoption-report.md`.

## 6. Tracking

876 Projects, Project `PROJ`. Issue: **PROJ-185**, "Raise Progressive Docs to a standard an owner can understand software from" (created 2026-11-13). It depends on PROJ-184. Phase Issues are filed in Phase 0 and listed here.

## 7. Changes to this plan

| Date | Decision | Change |
| ---- | -------- | ------ |
| 2026-11-13 | — | Plan proposed |
| 2026-11-13 | D01–D26 | Accepted at the owner's request to decide now. D01 rewritten (no layers), D17 rewritten (no forced workflow), D08 default off, D19 sections recommended and server-filled; D22–D26 added. Every brief written. |
