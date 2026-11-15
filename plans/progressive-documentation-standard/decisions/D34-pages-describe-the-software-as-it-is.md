---
id: D34
status: accepted
date: 2026-11-14
---

# D34: Pages describe the software as it is; change notes and placeholders are flagged on write

## Context

PROJ's pages were written at the end of code changes and read like change notes: "as before", "unchanged by this change", "this phase", PR numbers, "See fields", a one-line quickstart (`pnpm dev:mcp`; see mcp/README.md), and "Delegation implementation in progress" beside a page describing the finished supervisor (PROJ-187 export, findings table). The ChatGPT plan of 2026-11-14 asks for the same check "under a configurable completeness policy" and warns against rigid word counts. `docs_write` already lints section text before publishing (`lintPatchSections` in `apps/api/src/modules/docs/docs.unit-publication.repository.ts`).

## Decision

- `docs_write` returns one warning per section that:
  - is a placeholder (D32's rule: empty, `{}`, or starting with "See " in under twelve words);
  - contains a change-note phrase: `as before`, `unchanged by this change`, `this change`, `this phase`, `in this PR`, `PR #`, `previously`, `implementation in progress`, `remain unfinished`;
  - is a `quickstart` or the `quickstart` field of an `overview` with fewer than two steps and no expected result.
- The page is saved and published as usual; the warnings are in the result (text in `guidance/agent-text.md` §3) and in Maintain's Coverage as a `Needs rewriting` note on the row (shown from Phase 8c). They do not block and do not change readiness.
- At depth `extensive` (D06), a required field whose only content is a placeholder counts as missing (D07), so the requirement stays open.
- No minimum word count. A short reference page with its contract, example and errors is complete.
- The guide text (`agent-text.md` §14, "Where a page appears") already tells agents to write what the software does now; this decision makes 876 check it.

## Why

Agents write documentation at the end of a change, when "what changed" is on their mind. A check at write time catches it when the writer can still fix it, without blocking the work.

## Rejected

- Blocking the write: the page is still better than nothing, and the gate (D08) is where an organization chooses to block.
- A model judging prose quality on the server: out of scope (§9).
