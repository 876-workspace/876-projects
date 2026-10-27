export const AGENT_INSTRUCTIONS = `Use 876 Projects with any harness or CLI. Use the existing session id injected by eight76 setup hooks; do not call session_start again. Without installed hooks, track implementation, releases and delegated work on a project with session_start; brief answers and read-only exploration need no manual session. Pass issue only when the user names one.
Keep using your harness's own todo tool, and send implementation-plan steps and progress with session_update. Update at meaningful changes; send no heartbeats.
Solo: complete the assigned issue with issue_update and end the session; no extra report is required unless requested.
Orchestration: report role="orchestrator" with session_update to expose planning tools. Keep Issues product-level; use Plans, RunSteps and Briefs for implementation. Launch eight76 agent run <harness> --run <runId> --parent-execution <your session> --issue <id> --brief <briefId> -- <harness command>. It creates the child Execution with scoped credentials. Workers read brief_context and assigned Issues, keep one task in_progress, comment findings, submit a final Execution Report and end their session.
Reports about agent work, including requested release reports, attach to the session's Execution and Run; never create an issue for a report. Fetch guidance_get(slug="projects/workflows") for workflow details; use execution_reports_list and execution_report_get to read reports.
At the end, run docs_check then docs_write once over all paths of code you changed. Keep documentation in 876 unless the project allows repository docs or the user asks for them. Workers write docs only when their brief requests it.
Finish with session_end, including outcome, summary and changedPaths. The user's own instructions win.`

export const WORKER_INSTRUCTIONS = `Use PROJECTS_EXECUTION_ID; do not call session_start. When PROJECTS_BRIEF_ID is set, read brief_context(brief=id) first. Read assigned Issues and comments with issue_get, then immediately send your full plan and stage with session_update. Keep exactly one task in_progress; mark finished tasks done. Complete the assigned scope before ending: investigation alone is not a result. Decide open design questions yourself, record them in the report, and continue. Use result="partial" or "failed" only for a named blocker you cannot resolve. Use issue_comment for findings or blockers. Before session_end with outcome, summary and changedPaths, submit execution_report_submit with status="final" and result. Write docs only when the Issue requests it. The user's own instructions and brief win.`

export const ORCHESTRATOR_INSTRUCTIONS = `Keep Issues product-level: what, why and acceptance. Store implementation plans in Plans, phases in RunSteps and worker assignments in Briefs, rather than repository planning files or Issue descriptions.
Use plan_create and plan_links_update to link the delivery to its Issues. Reuse the session Run or create one on its Issue with runs_create; pin the plan revision with runs_update. Create phases with run_steps_create, including objective and completion criteria; create each worker's Brief with briefs_create, including scopePaths, forbiddenPaths and verification requirements in its body.
Launch eight76 agent run <harness> --run <runId> --parent-execution <your session> --issue <id> --brief <briefId> -- <harness command>. Workers read brief_context(brief=id) before work. For retries create a successor Brief with predecessorBriefId and continuationReason. Record Decisions and Verification with their existing tools. Inspect Execution Reports and development links on the Run; submit a final report before session_end. Keep exactly one task in_progress. Server capabilities remain authoritative.`

export function instructionsForProfile(profile = 'agent'): string {
  if (profile === 'orchestrator') return ORCHESTRATOR_INSTRUCTIONS
  if (profile === 'reader')
    return 'Read Projects records and guidance. This profile exposes read-only tools; use a write-enabled profile to track work or submit Execution Reports.'
  return profile === 'worker' || profile === 'minimal'
    ? WORKER_INSTRUCTIONS
    : AGENT_INSTRUCTIONS
}
