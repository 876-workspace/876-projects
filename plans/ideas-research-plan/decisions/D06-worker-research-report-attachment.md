# OPEN: Attach worker research reports to Research records with explicit claim verification

Status: Proposed (draft for orchestrator and owner review)

## Context

PROJ-427 requires that worker research reports attach to Research records, with unverified claims marked, and that proposed Issues from a research report can be turned into real Issues in one step.

Today, workers submit Execution Reports via the `execution.report` MCP workflow, and research reports are stored either as markdown files under `plans/<slug>/reports/` or as free-text Execution Reports on a Run. There is no link from a Research record to a worker's Execution Report or structured representation of unverified claims.

## Decision

Add a `projects_research_reports` table linking a `Research` record to an optional `executionId` / `runId` / `executionReportId`, storing the markdown report body, source citations, and structured `findings` entries with an explicit `verificationState` (`verified` | `unverified` | `contradicted`) plus an optional `proposedIssues` JSON array (`title`, `summary`, `typeKey`, `promotedIssueId`).

## Rationale

- Lets workers attach research reports directly via MCP (`research.attach_report`) or CLI without creating a Plan folder first.
- Preserves the distinction between verified observations and unverified claims required by `.agents/rules/projects/writing.md` and PROJ-427.
- Enables one-click conversion of proposed Issues in a research report into real Issues linked back to the Research record.

## Alternatives considered

- **Attach research reports only as uploaded files via `record-attachments`:** Loses structured findings, verification badges, and one-step Issue extraction.
- **Reuse `PlanDocument` with `kind: 'report'`:** Couples Research to Plans, blocking pre-Plan research attached only to an Idea.

## Consequences

- Workers running a research Brief can attach their final report directly to the target Research record.
- Research detail UI renders attached worker reports alongside structured findings, highlighting `unverified` items until a human or verifying worker confirms them.
