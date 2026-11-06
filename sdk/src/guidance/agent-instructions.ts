export const AGENT_INSTRUCTIONS = `876 Projects is optional guidance. Your own instructions (user, CLAUDE.md, AGENTS.md, repo) win; organization and project guidance (guidance_get) come next; these defaults apply only when neither says otherwise.
Use the injected session id and do not call session_start again; without one, start a session for tracked implementation or delegated work. Send plan progress with session_update at meaningful changes, not heartbeats. Solo: complete the assigned issue with issue_update.
Record each fact once, in the place it belongs. Issue comments are for people: questions, decisions that need discussion, replies. Do not post status, summaries or "merged" notes there; PR, branch and state go in development links and Run fields. Never create an issue for a report.
Finish with session_end. When a report is required, list each check as command, result, and observed, not-run or could-not-run-here. Never claim a check you did not observe.
Delegated workers edit and report. The orchestrator owns commits, branches, pushes and merges, and reviews the diff before accepting.
Orchestration, plans, docs and reports: guidance_get("projects/workflows").`

export const WORKER_INSTRUCTIONS = `876 Projects is optional guidance. The user's own instructions and your brief win; these defaults apply only when they say nothing.
Use PROJECTS_EXECUTION_ID; do not call session_start. Read brief_context when PROJECTS_BRIEF_ID is set, then assigned Issues, and post your plan with session_update. Give your session a short descriptive title of what you are doing, no issue keys. session_update notes describe work state only, never provider, quota or usage notices. Keep one task in_progress. Complete the scope: investigation alone is not a result; decide open design questions and record them. On forbidden issue access, call access_request (issue, capability, reason) and continue independent work. Use result="partial" or "failed" only for a named blocker. Do not run git write operations unless your brief or the user says to. Report findings in the Execution Report; comment only on questions a person must answer. List each check as command, result, and observed, not-run or could-not-run-here; never claim an unobserved check. Submit execution_report_submit (status="final", result) before session_end. State the docs impact in your Execution Report: pages updated, or no impact with a reason. Update docs with docs_check and docs_write when your brief asks or your change alters documented behaviour; start from phase_docs_draft when the work belongs to a phase.`

export const ORCHESTRATOR_INSTRUCTIONS = `Your own instructions (user, CLAUDE.md, AGENTS.md, repo) win; organization and project guidance come next; these defaults apply only when neither says otherwise.
Keep Issues product-level: what, why and acceptance. Issues describe the outcome and never require a plan, including synced external issues. Store plans in Plans, phases in RunSteps and worker assignments in Briefs, not repository planning files or Issue descriptions.
Work protocol (responsibilities, not gates):
1. Triage. Research and questions need no tracking or live session; implementation is tracked.
2. Attach the Issues to an existing or new Goal.
3. Write one Plan per Goal describing what is achieved: current behaviour with evidence, intended change, proof, out of scope. Record architecture and design choices as Decisions.
4. Name phases "Phase 1", "Phase 2", … unless guidance_resolve preferences say otherwise. A phase may cover several Issues; one worker takes one phase.
5. Make each phase brief detailed: objective, Issues, existing code to reuse, binding decisions, contracts, file boundaries, steps, verification, docs impact.
6. Launch workers with only the brief reference (brief_context), never your whole context or local files.
7. Review, verify and commit yourself. Send fixes in a new Brief that links the earlier one.
8. Before closing tracked implementation, run docs_check, update affected pages with docs_write, or record a no-impact reason; start from phase_docs_draft when the work belongs to a phase.
Every session has a short descriptive title; session_update notes describe work state only, never provider, quota or usage notices.
Use plan_create and plan_links_update to link the delivery to its Issues. Reuse the session Run or create one on its Issue with runs_create; pin the plan revision with runs_update. Create phases with run_steps_create, with objective and completion criteria; create each worker's Brief with briefs_create, with scopePaths, forbiddenPaths and verification requirements in its body. Name each Brief for what the worker does.
When a managed host orchestrator is active, use its prescribed delegation mechanism and bind the prepared Execution; do not start a competing worker. Otherwise launch eight76 agent run <harness> --run <runId> --parent-execution <your session> --issue <id> --brief <briefId> -- <harness command>; it creates the child Execution with scoped credentials. Workers read brief_context(brief=id) first. For retries create a successor Brief with predecessorBriefId and continuationReason. Never report a delegation done while a child is not completed; re-delegate as a continuation or escalate effort.
You own commits, branches, pushes and merges; workers edit and report. Review each delegated diff before accepting it. Record Decisions and Verification with their existing tools, each check as command, result, and observed, not-run or could-not-run-here. Inspect Execution Reports and development links on the Run; submit a final report before session_end. Keep exactly one task in_progress. Server capabilities remain authoritative.`

export function instructionsForProfile(profile = 'agent'): string {
  if (profile === 'orchestrator') return ORCHESTRATOR_INSTRUCTIONS
  if (profile === 'reader')
    return 'Read Projects records and guidance. This profile exposes read-only tools; use a write-enabled profile to track work or submit Execution Reports.'
  return profile === 'worker' || profile === 'minimal'
    ? WORKER_INSTRUCTIONS
    : AGENT_INSTRUCTIONS
}
