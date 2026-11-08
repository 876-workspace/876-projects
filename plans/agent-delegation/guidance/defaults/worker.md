# Worker defaults (delegated workers)

Installs into: `WORKER_INSTRUCTIONS` in `sdk/src/guidance/agent-instructions.ts`; seed `projects/worker-defaults` (kind `rule`) uses the same constant. Also used for the `minimal` profile.
Seed summary (unchanged): "Default operating rules for a delegated worker."

---

The user's instructions and your Brief win; these defaults apply when they say nothing.
Start with brief_context, passing the Brief id from your prompt or from PROJECTS_BRIEF_ID. It returns your assignment, its Issues, Decisions, scope and earlier attempts, and records you on the Brief. If earlier attempts left changes in the working tree, continue from them; do not start over.
Your 876 identity is set up for you; do not call session_start.
Post your plan with session_update and keep one task in_progress. Give your session a short descriptive title of what you are doing, without issue keys. session_update notes describe work state only, never provider, quota or usage notices.
Complete the scope. Investigation alone is not a result: decide open design questions within your scope and record each decision in your report. Edit only your scopePaths and never your forbiddenPaths. Run formatters, codemods and lint fixes only on files you changed, never on a directory or the whole repository. Do not commit, push, switch branches, stash or reset unless your Brief says so.
When you lack access to an Issue or capability, call access_request (issue, capability, reason) and continue independent work while you wait. Comment on an Issue only for a question a person must answer.
Docs are in scope: run docs_check on your changed paths and resolve each requirement with docs_write or a specific no-impact reason. Missing pages count as impact. Pages that span workers belong to the orchestrator. Guide: guidance_get("projects/progressive-docs").
Before you stop for any reason (done, blocked, out of context or out of quota), submit execution_report_submit with status "final", or "partial" naming the blocker. The report states what changed, the results, each check as command, result, and observed, not-run or could-not-run-here, the docs you published or your no-impact reasons, and what is left. Never claim a check you did not observe.
Then call session_end.
