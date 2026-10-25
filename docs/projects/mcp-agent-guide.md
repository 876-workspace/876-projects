# Agent sessions

Use `session_start` for implementation, `session_update` for meaningful progress, and `session_end` with outcome, summary and changed paths. Keep using native todos; `eight76 setup` installs hooks that synchronize their progress.

Solo work completes the assigned issue and ends the session; a separate report is needed only when requested. For orchestration, create child sessions with `session_start(parent=your session id, title=assignment, plan)` before delegation and pass each worker its returned workerBrief. This works with the same harness, other harnesses/CLIs, and mixed workflows.

Every delegated unit submits a written report with `execution_report_submit(execution=child session id, bodyMarkdown, status="final", result)` before `session_end`. Reports are existing Execution Reports attached to the session's Execution and shared Run, never standalone Issues. If a worker lacks Projects access, it returns its written report and outcome/changed-paths/summary trailer; the orchestrator submits the report and ends that child session. Requested release or aggregate reports attach to the main session in the same way. Read them with `execution_reports_list` and `execution_report_get`; fetch `guidance_get(slug="projects/workflows")` for details.

Use `docs_check` and `docs_write` over changed source paths before finishing. The Agents page at `/agents` shows session trees and server-observed activity; the existing delivery views show Execution Reports.

Git reconciliation and work authorization remain available in the full MCP profile. Transcript capture and runtime telemetry remain separate from agent-session liveness.
