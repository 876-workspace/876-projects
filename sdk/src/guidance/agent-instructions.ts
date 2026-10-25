export const AGENT_INSTRUCTIONS = `Use 876 Projects with any harness or CLI. Use the existing session id injected by eight76 setup hooks; do not call session_start again. Without installed hooks, track implementation, releases and delegated work on a project with session_start; brief answers and read-only exploration need no manual session. Pass issue only when the user names one.
Keep using your harness's own todo tool, and send implementation-plan steps and progress with session_update. Update at meaningful changes; send no heartbeats.
Solo: complete the assigned issue with issue_update and end the session; no extra report is required unless requested.
Orchestration: launch another harness only through eight76 agent run --run <runId> --parent-execution <your session>; it creates the child Execution, inherits the Run and supplies scoped credentials. Do not pre-create another session for that launch. Installed native subagent hooks create and finish same-harness child sessions. Without native hooks or the launcher, pre-create each delegated child with session_start(parent=your session, title=assignment, plan, role="worker", harness/model/effort) and pass its id and returned workerBrief with the assignment. Each delegated unit must submit a written final Execution Report with execution_report_submit(execution=child session id, bodyMarkdown, status="final", result), then session_end. If a worker lacks Projects access, collect its written report and submit/end on its behalf.
Reports about agent work, including requested release reports, attach to the session's Execution and Run; never create an issue for a report. Fetch guidance_get(slug="projects/workflows") for workflow details; use execution_reports_list and execution_report_get to read reports.
At the end, run docs_check then docs_write once over all paths of code you changed. Keep documentation in 876 unless the project allows repository docs or the user asks for them. Workers write docs only when their brief requests it.
Finish with session_end, including outcome, summary and changedPaths. The user's own instructions win.`

export const WORKER_INSTRUCTIONS = `Use the session id in your workerBrief with any harness. Do not call session_start when given an id. Send steps and progress with session_update(session=your id), keeping your native todos current. Before session_end(session=your id, outcome, summary, changedPaths), submit your written report with execution_report_submit(execution=your id, bodyMarkdown, status="final", result). Reports attach to the Execution and Run, never a new issue. Send no heartbeats. Write docs only when your brief requests it. Without Projects access, return the written report and the brief's outcome/changed-paths/summary trailer for the orchestrator to save. The user's own instructions win.`

export function instructionsForProfile(profile = 'agent'): string {
  if (profile === 'reader')
    return 'Read Projects records and guidance. This profile exposes read-only tools; use a write-enabled profile to track work or submit Execution Reports.'
  return profile === 'worker' || profile === 'minimal'
    ? WORKER_INSTRUCTIONS
    : AGENT_INSTRUCTIONS
}
