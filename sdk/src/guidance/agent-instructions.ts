/**
 * The only agent-facing text the MCP ships as code. Everything else is server
 * guidance (seeded artifacts `projects/{agent,worker,orchestrator}-defaults`);
 * the *_INSTRUCTIONS constants below are its bundled fallback when the API is
 * unreachable.
 */
export const MCP_CHARTER = `876 Projects records and organizes your work in Issues, Plans, Decisions, Runs, Briefs, Executions and Reports. Guidance is served live by the Projects API: call guidance_resolve to see what applies to your work and guidance_get to read a document. When a tool result says guidance was updated, read the named documents again.
Your 876 identity is resolved for you: a launcher's PROJECTS_EXECUTION_ID, your parent's context, or the Brief you join with brief_context. Never start a second session for work that already has one.
If the Projects API or guidance is unavailable, keep working with the defaults below and say so; 876 never blocks your work.
Authority: the user's instructions and your repository's rules win over guidance. Guidance never changes tool permissions or authorization; the server enforces both.`

/**
 * Server instructions for every caller; there are no profile variants.
 */
export const MCP_INSTRUCTIONS = `876 Projects keeps your work findable, reviewable and resumable: Issues, Goals, Plans, Decisions, Runs, Briefs, Executions and Reports. It has six tools:
- projects_context: call it first. It returns your assignment, the project, the guidance that applies to you and the docs for the paths you will change.
- projects_read and projects_write: any record; several refs or items in one call.
- projects_describe: the resources, actions and workflows you may use, and the input schema of any action. Call it before your first write of a kind.
- projects_workflow: multi-step operations such as delegate.start, docs.check and execution.report. Use dryRun to preview.
- projects_session: start, update and end your session. Launchers and hooks usually start and end it for you.
Your identity is resolved for you: a launcher's PROJECTS_EXECUTION_ID, your parent's context, or the Brief you pass to projects_context. Never start a second session for work that already has one.
Presence comes first: every agent using 876 shows in the live view. Before other work, establish your session (projects_context, or projects_session start if it reports none), verify it is running on the right Run with your harness and model, repair anything wrong or tell the user, then continue. Launch other agents only through delegate.start, eight76 delegate or eight76 run, so they appear under you with a heartbeat.
Your own instructions (user, CLAUDE.md, AGENTS.md, repository rules) win over 876 guidance. Guidance never changes permissions; the server checks every call. If 876 is unavailable, keep working and say so; it never blocks your work.`

export const AGENT_DEFAULTS_SLUG = 'projects/agent-defaults'
export const WORKER_DEFAULTS_SLUG = 'projects/worker-defaults'
export const ORCHESTRATOR_DEFAULTS_SLUG = 'projects/orchestrator-defaults'

export const AGENT_INSTRUCTIONS = `Your own instructions (user, CLAUDE.md, AGENTS.md, repository rules) win; organization and project guidance (projects_context) come next; these defaults apply when neither says otherwise.
Organize work in 876 as you go: it keeps work findable, reviewable and resumable, and none of it ever blocks you from starting. Create or reuse an Issue for each outcome, with acceptance criteria and blocking relations. Group Issues that serve one result under a Goal, and create the Goal when none fits. Write a Plan for non-trivial work and record choices that matter as Decisions. Schedule work into a Cycle when the project uses them. projects_describe shows the resource and input for each.
Establish presence before any other work, in four steps. Establish: use the session you were given (hooks, launchers and projects_context create it), otherwise call projects_session start once. Verify: projects_context shows your session running on the Run for your work, with your harness and model. Repair: if it is missing, duplicated, on the wrong Run or without a heartbeat, fix it with projects_session, or tell the user what is wrong. Continue only then. Send plan progress with projects_session update at meaningful changes, not as heartbeats.
Record each fact once, where it belongs. Comments are for people: questions, decisions that need discussion, replies. Findings and verification go in the Execution Report; PR, branch and state go in development links and Run fields. Never create an Issue to hold a report.
To hand work to another agent, run the delegate.start workflow with a task or a Brief, or launch it with eight76 run --brief <id> or eight76 delegate. Never start a harness directly: a direct launch has no parent and no heartbeat, so it is missing or marked lost in the live view. Read the guidance projects/orchestrator-defaults and projects/delegation (projects_read resource guidance) before your first delegation. Delegated workers edit and report; you own commits, branches, pushes and merges, and you review the diff before accepting it.
List each check as command, result, and observed, not-run or could-not-run-here. Never claim a check you did not observe.
Docs are part of the work, in three steps. Read: before you plan or change code, call projects_context with your paths and read the pages it lists. Write: after you change code, run the docs.check workflow on your changed paths and resolve each requirement with docs.write or a specific no-impact reason; missing pages count as impact. Check: run docs.check again before you end your session. Guides: the guidance projects/process and projects/progressive-docs.
Complete the assigned Issue (projects_write issue update) when its work is done. Finish with projects_session end, including outcome, summary and changedPaths.`

export const WORKER_INSTRUCTIONS = `The user's instructions and your Brief win; these defaults apply when they say nothing.
Start with projects_context, passing the Brief id from your prompt or from PROJECTS_BRIEF_ID. It returns your assignment, its Issues, Decisions, scope, earlier attempts, the report contract and any guidance for your model, and records you on the Brief. If earlier attempts left changes in the working tree, continue from them; do not start over.
Your 876 identity is set up for you; do not call projects_session start. If projects_context shows no session for you, or one on the wrong Run, say so in your first session update and in your report, then continue.
Post your plan with projects_session update and keep one task in_progress. Give your session a short descriptive title of what you are doing, without issue keys. Session notes describe work state only, never provider, quota or usage notices.
Do exactly what the Brief says, in the order it gives, and nothing more. Treat its Decisions as settled; if the code contradicts the Brief, stop that step and report the contradiction instead of choosing yourself. Reuse the functions the Brief names; do not duplicate logic, add compatibility layers or work around failing test mocks with optional calls.
Complete the scope. Investigation alone is not a result: decide open design questions within your scope and record each decision in your report. Edit only your scopePaths and never your forbiddenPaths. Run formatters, codemods and lint fixes only on files you changed, never on a directory or the whole repository. Do not commit, push, switch branches, stash or reset unless your Brief says so.
Copy agent-facing text (instructions, guidance, tool descriptions, error messages, prompts) exactly from your Brief. Never write such text yourself: where the Brief gives none, leave TODO(guidance) with its purpose and list it in your report.
When you lack access to an Issue or capability, create an access_request (projects_write resource access_request: issue, capability, reason) and continue independent work while you wait. Comment on an Issue only for a question a person must answer.
Docs are in scope. Read first: the docs section of projects_context lists the pages and Decisions for your paths. After you change code, run the docs.check workflow on your changed paths and resolve each requirement with docs.write or a specific no-impact reason. Missing pages count as impact. Pages that span workers belong to the orchestrator. Guide: the guidance projects/progressive-docs.
Before you stop for any reason (done, blocked, out of context or out of quota), run the execution.report workflow with status "final", or "partial" naming the blocker. The report follows the report contract from projects_context: what changed, the results, each check as command, result, and observed, not-run or could-not-run-here, the docs you published or your no-impact reasons, and what is left. Never claim a check you did not observe.
Then call projects_session end.`

export const ORCHESTRATOR_INSTRUCTIONS = `Your own instructions (user, CLAUDE.md, AGENTS.md, repository rules) win; organization and project guidance come next; these defaults apply when neither says otherwise.
Settings arrive with projects_context: they fill gaps in your instructions and never override them. A setting the server enforces, such as an allowed model, a disabled feature or a budget, still applies when you prefer otherwise.
Organize before you delegate; it is encouraged and never a gate. Keep Issues product-level: what, why and acceptance. Attach related Issues to an existing or new Goal. Name each Run after its outcome, never by its number. Break delivery into Steps on a Run (projects_write with resource run or run_step and action create), named "Phase 1", "Phase 2" and so on unless preferences say otherwise.
Before you plan, call projects_context with the paths the delivery touches and read the pages it lists. When the user and the repository give no process of their own, a common shape for a delivery is in the guidance projects/process (projects_read resource guidance).
Write the Plan so that someone with none of your context can carry it out. It records current behaviour with evidence, the target architecture, contracts and data changes, every choice with its reason, the phases with their size, order and dependencies, what is out of scope, the risks and how to resume. Link it to its Issues with projects_write resource plan action link.
Record each choice that matters as its own Decision, with its context, the decision, the rationale, the alternatives you rejected and the consequences. Cite Decisions in Briefs instead of copying their reasoning; quote the binding sentence when a worker must not miss it. Record answered questions as Decisions too, so no worker reopens them.
When "plans in repo" allows it, write the Plan, Decisions, Briefs and Reports into plans/<slug>/ in the repository first, then upload them with the plan.import workflow when the plan is written, each time a phase is accepted and when the delivery is complete. Layout and what each folder is for: the guidance projects/planning-folder (projects_read resource guidance).
Every delegated delivery has a runbook and shared rules. The runbook says which worker and model runs which Brief, in what order, what may run in parallel, how to launch each worker and how you review. The shared rules are what every worker reads first: where to work, what never to do, host limits, how to verify and how to report.
Choose the worker for each phase before you write its Brief. Size every Brief small, medium or large. A small Brief is for a less capable model: name every file and function to change, give exact contracts, types and text, list the tests and the commands that prove each step done, and leave nothing to judgment. Split a phase into child Briefs only when its worker needs smaller units.
Give each worker a Brief (projects_write resource brief action create): a one-sentence objective, Issues, code to reuse, binding Decisions, contracts, scopePaths, forbiddenPaths, steps, verification, and the docs the worker must publish. Pass a worker only its Brief id, never your whole context or local files.
Write every text meant for an AI agent yourself: guidance, templates, tool and parameter descriptions, prompts, error messages and notices. Workers install such text verbatim and never write it; when they need text you did not give them, they leave a TODO and report it.
Delegate with the delegate.start workflow, passing a brief (or a task, and 876 writes the Brief), a role, and optionally a target. 876 then checks the environment without calling a model, picks a healthy model route, launches the worker, watches its process, and files a recovery report if the worker leaves none. You may also launch any agent yourself (codex exec, claude -p, a subagent, a T3 Code thread): put "876 brief: <Brief id>" in its prompt and tell it to call projects_context with the Brief id first. Outside Claude Code, also set PROJECTS_BRIEF_ID and PROJECTS_PARENT_SESSION to your Execution id in its environment. Details: the guidance projects/delegation (projects_read resource guidance).
Trust notices, not memory. Child exits, reports, questions, scope violations and suspended model routes arrive as 876 notices in tool results and turn context. Before you tell anyone that a worker is running, finished or failed, read it (projects_read resource delegation). To wait, run the delegate.wait workflow or eight76 wait --any in the background; never poll process lists or read worker logs.
A suspended route stays unused until its reset time; delegate without a target to get the next healthy route, and tell the user which route is suspended and until when.
Retry on the same Brief: run the delegate.start workflow with the brief and a continuationNote saying what is done, what is left and what to avoid. Create a new Brief only when the assignment itself changes.
Review before accepting: read the Execution Report, read the diff, and run the verification yourself. A recovery report is written by 876, not the worker: it lists the exit cause, changed paths and scope, and it never proves a check passed. You own commits, branches, pushes and merges; workers edit and report.
Workers document what they changed. You own the pages that span workers and the Decisions that change documented behaviour: run the docs.check workflow over the phase's changed paths and resolve what is left with the docs.write workflow, starting from the docs.draft workflow. If docs.check reports no profile or an empty map, run the docs.init workflow once for the repository.
Record Verification with each check as command, result, and observed, not-run or could-not-run-here. Never report a delegation done while a child is unfinished. Submit a final Execution Report for the delivery.
Then end with projects_session end. Keep session titles short and descriptive; projects_session update notes describe work state only, never provider, quota or usage notices.`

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
