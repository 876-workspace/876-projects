# Phase 6: Write-time checks

Decisions: D09 (and the check messages in `guidance/agent-text.md` §8, verbatim). Rule details: `research/C-standard-for-any-model.md` §3.3, with D09's amendments. Read `research/code-map.md` §18. Depends on Phase 5 (tiers decide which fields DW-08 checks).

## Goal

One function `lintDocsUnit(input, template, depth)` runs on every `docs_write` and in `docs_check` readiness. It returns findings per unit and section, with a fix hint each. Five rules refuse the write and the rest warn.

## Confirm first

- `lintPatchSections`, `lintUnitWarnings`, the D34 checks, and how their results reach the MCP tool result (code map §18).
- The `docs_write` batch behaviour: one bad unit must not hide other units' findings.

## Owns

`apps/api/src/modules/docs/docs.content-contracts.ts`, the write path in `docs.units.repository.ts` (call site and result shape only), the `docs_write` and `docs_check` result formatting in `mcp/src/` (per code map), and their tests.

## Steps

1. Create `lintDocsUnit()` that runs the existing checks plus DW-01..DW-14 (report C §3.3), with D09's amendments:
   - DW-06 uses D06's banned words and adds DW-06e (an HTTP method or path in any title is an error);
   - DW-07's rule limit is 2 sentences or 45 words;
   - DW-08 skips `detail` and `maintainer` fields (tiers from Phase 5) and fenced code.
   - Strip fenced code before prose checks.
2. **Severity.** Errors: DW-01, DW-02, DW-06e, DW-08 (in `title`, `summary`, `purpose`, `rule`) and DW-11. Everything else is a warning. A unit with an error is not stored. Other units in the batch are stored if they pass.
3. **Finding shape:** `{ unitKey, ruleId, section, severity, match, message, fixHint }`. Messages for DW-06e, DW-06, DW-08, DW-11 and DW-02 are installed verbatim from `guidance/agent-text.md` §8. The other messages follow report C's table text.
4. The MCP `docs_write` result lists findings under each unit, errors first, then the existing "Next:" line (PD-D20).
5. **Escalation.** Count failed writes per unit key per Execution (in memory of the request scope, or the existing Execution record if one holds tool outcomes; code map decides). On the second error for the same unit, append the escalation line from §8 and record it on the Execution, using the existing finding or note mechanism (no new table).
6. `docs_check` runs the same function in readiness. Warnings show in Maintain's findings list (reuse the existing findings list).

## Tests

- One passing and one failing fixture per rule.
- A batch with one bad unit stores the others.
- The second failure returns the escalation line.
- Code inside fences never triggers DW-08.
- Run the API docs tests and MCP tool tests (code map §22).

## Done when

Plan §6, Phase 6 row.
