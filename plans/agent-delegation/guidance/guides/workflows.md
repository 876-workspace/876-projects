# Guide `projects/workflows` — Solo and delegated delivery

Installs into: `seed.ts` `guides` entry with slug `projects/workflows` (replace `body`; keep `name`).
New summary: "Solo, orchestrated and mixed delivery: what to organize in 876, how delegated work reports back, and who owns what."
Seed `changeSummary`: "Describe delivery with delegate, native launches and recovery reports".
The body no longer interpolates `ORCHESTRATOR_INSTRUCTIONS`; it links to the defaults and the delegation guide instead.

---

Projects supports solo, orchestrated and mixed work across Claude Code, Codex, opencode, Cursor, Gemini, Antigravity, T3 Code and other harnesses or CLIs.

## Solo

Track code changes and release work in a session on a tracked project. Pass an Issue only when the user names one; otherwise the session creates one. Organize as you go: acceptance criteria on the Issue, a Goal when several Issues serve one result, a Plan for non-trivial work, Decisions for choices that matter. Send plan progress with session_update, verify the work, complete the Issue with issue_update, and finish with session_end. A separate report is optional unless requested.

## Orchestrated

Organize the delivery first: Issues with acceptance criteria, a Goal that groups them, a Plan, Decisions, and a Run whose Steps are the phases. Give each worker a Brief. Delegate with `delegate`, or launch any agent yourself with the Brief id in its prompt; `guidance_get("projects/delegation")` explains both ways, how notices report child outcomes, how to wait without polling, and how to retry on the same Brief. Operating rules: `guidance_get("projects/orchestrator-defaults")`. You own commits, branches, pushes and merges, and you review every diff before accepting it.

## Reports

Every delegated unit ends with a written Execution Report: work performed, results, verification evidence (each check as command, result, and observed, not-run or could-not-run-here), changed paths, docs impact, limitations and handoff needs, including failures. Workers submit it with `execution_report_submit` (status `final`, or `partial` naming the blocker, plus `result`) before `session_end`; use a stable `sourceRef` when retrying a submission. A `session_end` summary alone is not the written report.

When a worker ends without a report, 876 files a recovery report for it: written by 876, labelled synthetic, listing the exit cause, changed paths and scope. It preserves the evidence; it never proves that a check passed.

## Workers and access

Workers with Projects access update, report and end their own Execution. A worker denied an Issue calls `access_request` with issue, capability and reason, and continues independent work while waiting. A worker without Projects access returns the complete written report in its reply; the orchestrator saves it against that child with `execution_report_submit` and ends the child. Never share privileged credentials with another harness. Deeper delegation follows the same rules; each child's parent is the Execution that launched it, and its Run is its Brief's Run.

## Inspecting work

`delegation_status` shows your children with process status, work result and review state. `sessions_list(root=<session id>, state="all")` shows the whole tree. Read reports with `execution_reports_list(executionId)` and `execution_report_get(report)`. Aggregate results on the main session: a requested release or orchestration report belongs there via `execution_report_submit`, never in `issue_create`, `issue_comment` or Docs. Complete the assigned Issue only when its work is complete.

## Docs

Docs are a normal finishing step. Before closing tracked implementation, run `docs_check` then `docs_write` over the paths you changed, or record a specific no-impact reason. Keep documentation in 876 unless the project allows repository docs or the user asks for them. Workers state their docs impact in the report; the orchestrator owns pages that span workers. Guide: `guidance_get("projects/progressive-docs")`.

## Preferences

Project preferences from `guidance_resolve` (kind preference; project scope overrides organization scope) override these defaults, for example phase naming. Mixed workflows follow these rules per unit; solo work needs no additional report.
