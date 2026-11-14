# Phase 13: What is known and what is next (index)

876 gives an agent what is already documented for its paths when it starts, tells it the next documentation call after each step, and writes the report's page list itself.

## Decisions that apply

- **D20**: "What is known is delivered, not requested… Documentation joins the checklist… Every result that ends a stage carries the next step… No new tool for the process… The server never writes documentation and never blocks more than the gate does."
- **D19**: "On `execution_report_submit`, the server appends the section from what that Execution actually did."
- **D21**: with the Documentation module off, the block and the checklist line are omitted.
- **D17**: nothing here blocks work.

## Child briefs

| Brief | What | Worker |
| ----- | ---- | ------ |
| `13a-what-is-known.md` | The "What is known" block in `brief_context` and `execution_context` | **Sonnet, effort medium** |
| `13b-next-step-and-report-list.md` | The documentation requirement in the tracking health checklist, `compliance.docs`, the "Next:" line on documentation and session results, and the server-appended report list | **Sonnet, effort medium** |

Order: 13a, then 13b. Both edit `apps/api/src/modules/delivery/delivery.context-service.ts`.

## Done when

`brief_context` for a Brief whose paths are owned by a documented entity lists that entity's pages and governing Decisions; `session_end` with an open requirement returns the line ending "Next: docs_check with your changed paths."; a submitted implementation report contains the pages its Execution published under "Documentation".
