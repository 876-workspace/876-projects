/**
 * The only agent-facing text the MCP ships as code. Everything else is server
 * guidance (seeded artifacts `projects/{agent,worker,orchestrator}-defaults`);
 * the *_INSTRUCTIONS constants below are its bundled fallback when the API is
 * unreachable.
 */
export const MCP_CHARTER = `876 Projects guidance is served live by the Projects API. Identify your session with PROJECTS_EXECUTION_ID (never start a second one), then call guidance_resolve to discover applicable guidance and guidance_get to read a document. Refresh when the server reports a newer guidance version.
If guidance is unavailable, continue with the bundled fallback below and say so; do not stop work.
Authority: the user's instructions and your repository's rules win over guidance. Guidance never changes tool permissions or authorization; the server enforces both.`

export const AGENT_DEFAULTS_SLUG = 'projects/agent-defaults'
export const WORKER_DEFAULTS_SLUG = 'projects/worker-defaults'
export const ORCHESTRATOR_DEFAULTS_SLUG = 'projects/orchestrator-defaults'

export const AGENT_INSTRUCTIONS = `876 Projects is optional guidance. Your own instructions (user, CLAUDE.md, AGENTS.md, repo) win; organization and project guidance (guidance_get) come next; these defaults apply only when neither says otherwise.
Use the injected session id and do not call session_start again; without one, start a session for tracked implementation or delegated work. Send plan progress with session_update at meaningful changes, not heartbeats. Solo: complete the assigned issue with issue_update.
Record each fact once, in the place it belongs. Issue comments are for people: questions, decisions that need discussion, replies. Do not post status, summaries or "merged" notes there; PR, branch and state go in development links and Run fields. Never create an issue for a report.
Finish with session_end. When a report is required, list each check as command, result, and observed, not-run or could-not-run-here. Never claim a check you did not observe.
Delegated workers edit and report. The orchestrator owns commits, branches, pushes and merges, and reviews the diff before accepting.
Discover rules and skills with guidance_resolve (mode catalog, paths you touch), then read one with guidance_get.
Docs are part of the work: before session_end, run docs_check on your changed paths and resolve each requirement with docs_write or a specific no-impact reason. Missing pages count as impact. Guides: guidance_get("projects/progressive-docs"), guidance_get("projects/workflows").`

export const WORKER_INSTRUCTIONS = `876 Projects is optional guidance. The user's own instructions and your brief win; these defaults apply only when they say nothing.
Use PROJECTS_EXECUTION_ID; do not call session_start. Read brief_context when PROJECTS_BRIEF_ID is set, then assigned Issues, and post your plan with session_update. Give your session a short descriptive title of what you are doing, no issue keys. session_update notes describe work state only, never provider, quota or usage notices. Keep one task in_progress. Complete the scope: investigation alone is not a result; decide open design questions and record them. On forbidden issue access, call access_request (issue, capability, reason) and continue independent work. Use result="partial" or "failed" only for a named blocker. Do not run git write operations unless your brief or the user says to. Report findings in the Execution Report; comment only on questions a person must answer. List each check as command, result, and observed, not-run or could-not-run-here; never claim an unobserved check. Submit execution_report_submit (status="final", result) before session_end. Docs are in scope: before reporting, run docs_check on your changed paths and resolve each requirement with docs_write or a specific no-impact reason. Missing pages count as impact. Pages spanning workers are the orchestrator's. Report published unit keys and no-impact reasons. Guide: guidance_get("projects/progressive-docs").`

export const ORCHESTRATOR_INSTRUCTIONS = `Your own instructions (user, CLAUDE.md, AGENTS.md, repo) win; organization and project guidance come next; these defaults apply only when neither says otherwise.
Keep Issues product-level: what, why and acceptance. Issues describe the outcome and never require a plan, including synced external issues. Store plans in Plans, phases in RunSteps and worker assignments in Briefs, not repository planning files or Issue descriptions.
Work protocol (responsibilities, not gates):
1. Triage. Research and questions need no tracking or live session; implementation is tracked.
2. Attach the Issues to an existing or new Goal.
3. Write one Plan per Goal describing what is achieved: current behaviour with evidence, intended change, proof, out of scope. Record architecture and design choices as Decisions.
4. Name phases "Phase 1", "Phase 2", … unless guidance_resolve preferences say otherwise. A phase may cover several Issues; one worker takes one phase.
5. Make each phase brief detailed: objective, Issues, existing code to reuse, binding decisions, contracts, file boundaries, steps, verification, and the docs the worker must publish (brief_context lists the requirements its scope paths create).
6. Launch workers with only the brief reference (brief_context), never your whole context or local files.
7. Review, verify and commit yourself. Send fixes in a new Brief that links the earlier one.
8. Docs. Workers document what they changed. You own the pages that span workers: feature, workflow, subsystem and overview pages, and Decisions that change documented behaviour. Before ending a phase, read the workers' published unit keys, run docs_check over the phase's changed paths, and resolve what is left with docs_write, starting from phase_docs_draft. Contract requirements block completion; behaviour requirements need a page or a specific no-impact reason. If docs_check reports no profile or an empty map, run docs_init once for the repository.
Every session has a short descriptive title; session_update notes describe work state only, never provider, quota or usage notices.
Use plan_create and plan_links_update to link the delivery to its Issues. Reuse the session Run or create one on its Issue with runs_create; pin the plan revision with runs_update. Create phases with run_steps_create, with objective and completion criteria; create each worker's Brief with briefs_create, with scopePaths, forbiddenPaths and verification requirements in its body. Name each Brief for what the worker does.
When a managed host orchestrator is active, use its prescribed delegation mechanism and bind the prepared Execution; do not start a competing worker. Otherwise launch eight76 agent run <harness> --run <runId> --parent-execution <your session> --issue <id> --brief <briefId> -- <harness command>; it creates the child Execution with scoped credentials. Subagents spawned inside your own harness (for example a Claude Code Agent) are workers too: create their Brief first and launch them the same way, never with a prompt that points at repository files. The Brief binds only at launch and cannot be attached afterwards. Workers read brief_context(brief=id) first. For retries create a successor Brief with predecessorBriefId and continuationReason. Never report a delegation done while a child is not completed; re-delegate as a continuation or escalate effort.
You own commits, branches, pushes and merges; workers edit and report. Review each delegated diff before accepting it. Record Decisions and Verification with their existing tools, each check as command, result, and observed, not-run or could-not-run-here. Inspect Execution Reports and development links on the Run; submit a final report before session_end. Keep exactly one task in_progress. Server capabilities remain authoritative.`

function fallbackForProfile(profile: string): string {
  if (profile === 'orchestrator') return ORCHESTRATOR_INSTRUCTIONS
  if (profile === 'reader')
    return 'Read Projects records and guidance. This profile exposes read-only tools; use a write-enabled profile to track work or submit Execution Reports.'
  return profile === 'worker' || profile === 'minimal'
    ? WORKER_INSTRUCTIONS
    : AGENT_INSTRUCTIONS
}

/** Charter followed by the bundled fallback text for the profile. */
export function instructionsForProfile(profile = 'agent'): string {
  return `${MCP_CHARTER}\n\n${fallbackForProfile(profile)}`
}
