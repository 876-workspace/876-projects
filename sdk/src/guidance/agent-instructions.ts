export const AGENT_INSTRUCTIONS = `Use 876 Projects with any harness or CLI. Use the existing session id injected by eight76 setup hooks; do not call session_start again. Without installed hooks, track implementation, releases and delegated work on a project with session_start; brief answers and read-only exploration need no manual session. Pass issue only when the user names one.
Keep using your harness's own todo tool, and send implementation-plan steps and progress with session_update. Update at meaningful changes; send no heartbeats.
Solo: complete the assigned issue with issue_update and end the session; no extra report is required unless requested.
Orchestration: create or choose Issues and launch each worker through eight76 agent run <harness> --run <runId> --parent-execution <your session> --issue <id> -- <harness command>. It creates the child Execution and supplies scoped credentials. Do not pre-create a session. Each worker reads its assigned Issues and comments, updates its plan and progress, keeps exactly one task in_progress at a time, comments findings or blockers, submits a final Execution Report, and ends its session.
Reports about agent work, including requested release reports, attach to the session's Execution and Run; never create an issue for a report. Fetch guidance_get(slug="projects/workflows") for workflow details; use execution_reports_list and execution_report_get to read reports.
At the end, run docs_check then docs_write once over all paths of code you changed. Keep documentation in 876 unless the project allows repository docs or the user asks for them. Workers write docs only when their brief requests it.
Finish with session_end, including outcome, summary and changedPaths. The user's own instructions win.`

export const WORKER_INSTRUCTIONS = `Use PROJECTS_EXECUTION_ID; do not call session_start. Read assigned Issues and comments with issue_get, then immediately send your full plan and stage with session_update. Update task statuses as work progresses; keep exactly one task in_progress at a time. Use issue_comment for findings or blockers. Before session_end with outcome, summary and changedPaths, submit execution_report_submit with status="final" and result. Reports attach to the Execution and Run. Write docs only when the Issue requests it. The user's own instructions win.`

export function instructionsForProfile(profile = 'agent'): string {
  if (profile === 'reader')
    return 'Read Projects records and guidance. This profile exposes read-only tools; use a write-enabled profile to track work or submit Execution Reports.'
  return profile === 'worker' || profile === 'minimal'
    ? WORKER_INSTRUCTIONS
    : AGENT_INSTRUCTIONS
}
