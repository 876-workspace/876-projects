# Phase 7: Planning folder import and export (index)

Wave 2. Depends on Phases 04 and 05 (accepted). The design is in `plan.md` §6.1, §6.5 and §18.3.

## Goal

A planning folder (`plan.md`, `briefs/`, `decisions/`, `reports/`, optional folders) imports idempotently into a Plan with phases, a Run, Briefs (including child Briefs), Decisions and Execution Reports, without fabricating approvals or executions. A Plan exports back to the same layout.

## Decisions that apply

- **D05**: folder layout and naming; native records authoritative; import idempotent; never delete files.
- **D06**: one Decision per file; imported "accepted" is a source assertion (`provenance: 'imported'`).
- **D07**: `NNa` files are child Briefs of phase `NN`.
- **D16** and plan §18.3: a report with a `worker` front-matter block creates an imported Execution; otherwise it is staged.

## Child briefs (all detail lives in them)

| Brief | File                              | What                                                                 | Worker |
| ----- | --------------------------------- | -------------------------------------------------------------------- | ------ |
| 07a   | `07a-folder-parser.md`            | Pure SDK parser of a planning folder into a typed model              | Gemini |
| 07b   | `07b-plan-import-api.md`          | API import endpoint: create/update records, conflicts, staging       | Gemini |
| 07c   | `07c-plans-cli-and-mcp.md`        | `eight76 plans import` and `plans export`, MCP `plan_import`, manifest | Gemini |

Order: 07a → 07b → 07c.

## Done when (phase)

1. Importing a copy of `plans/agent-delegation` (into a scratch project) creates 1 Plan, 11 phases, every phase brief and child brief (from `chunks/` and `NNa` files) with parents, 18 Decisions (imported) and every report: imported Executions where the front matter has `worker`, staged otherwise.
2. A second import reports everything unchanged.
3. Exporting the Plan writes the same layout.
