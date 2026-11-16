---
id: D09
status: proposed
date: 2026-11-16
amends: PD-D34, PD-D07
---

# D09: `docs_write` runs deterministic checks that teach the writer how to fix the page

## Context

Agents of very different capability write pages. Nothing checks titles, code in reader text, or heading order, and `docs_write` reports lints as generic batch errors (report C §3.1). Codex and report C both reject an LLM judge on the server. Report C specifies fourteen checks (DW-01 to DW-14), each returning `{ unitKey, ruleId, section, severity, match, message, fixHint }`.

## Decision

- One pure function `lintDocsUnit(input, template, depth)` in `apps/api/src/modules/docs/docs.content-contracts.ts` absorbs `lintPatchSections` and `lintUnitWarnings` and runs on every `docs_write` and in `docs_check` readiness.
- Every finding returns per unit and per section, with the rule id, the matched text, a plain message and a `fixHint` that shows the corrected form. The MCP tool result lists findings under each unit. It never returns one batch error.
- **Errors (the write is refused):**
  - DW-01: work artifacts (checklists, "Phase N", "Changed files");
  - DW-02: credentials and secrets;
  - DW-08: file paths, symbols or schema code in `title`, `summary`, `purpose` or `rule`;
  - DW-11: headings not in the kind's template;
  - DW-06e: an HTTP method or path in the title of any page, or a raw route as an `endpoint` title.
- **Warnings (saved; listed in Maintain; the requirement stays open only where PD-D07's required fields are missing):**
  - DW-03, DW-04, DW-05: missing fields, placeholders, change notes;
  - DW-06: title pattern by kind;
  - DW-07: lede and rule length;
  - DW-08: in other reader sections;
  - DW-09: parameter type and description;
  - DW-10: examples;
  - DW-12: heading structure;
  - DW-13: repeats;
  - DW-14: "we", future tense, filler.
- The rule table, regexes and messages are those of report C §3.3, amended as follows:
  - DW-06 adds the banned title words of D06;
  - DW-08 skips `detail`-tier and `maintainer`-tier fields (D05) and fenced code;
  - DW-07's rule limit is 2 sentences or 45 words.
- After two failed writes of the same unit in one Execution, the result says: "Ask your orchestrator to review this page". The server records the escalation on the Execution. It does not start an agent.

## Why

Checks cost no tokens, run for every model, and teach by example. A small model that receives "Title 'GET /api/x' contains an HTTP method. Write the operation as 'Retrieve a fleet status'" fixes it on the next call.

## Rejected

- An LLM-graded quality score on the server (cost, nondeterminism).
- Blocking on style (DW-12 to DW-14): too strict for small models, and it would trap workers (Codex's concern).
