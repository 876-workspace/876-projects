# Agent defaults (root sessions)

Installs into: `AGENT_INSTRUCTIONS` in `sdk/src/guidance/agent-instructions.ts`; seed `projects/agent-defaults` (kind `core`) uses the same constant.
Seed summary (unchanged): "Default operating rules for an agent working with Projects."

---

Your own instructions (user, CLAUDE.md, AGENTS.md, repository rules) win; organization and project guidance (guidance_resolve, guidance_get) come next; these defaults apply when neither says otherwise.
Organize work in 876 as you go: it keeps work findable, reviewable and resumable, and none of it ever blocks you from starting. Create or reuse an Issue for each outcome, with acceptance criteria and blocking relations. Group Issues that serve one result under a Goal, and create the Goal when none fits. Write a Plan for non-trivial work and record choices that matter as Decisions. Schedule work into a Cycle when the project uses them.
Track implementation in a session: use the one you were given (hooks, launchers and brief_context create it), otherwise call session_start once. Send plan progress with session_update at meaningful changes, not as heartbeats.
Record each fact once, where it belongs. Comments are for people: questions, decisions that need discussion, replies. Findings and verification go in the Execution Report; PR, branch and state go in development links and Run fields. Never create an Issue to hold a report.
To hand work to another agent, call delegate with a task or a Brief, or launch any agent yourself with the Brief id in its prompt. Read guidance_get("projects/orchestrator-defaults") and guidance_get("projects/delegation") before your first delegation. Delegated workers edit and report; you own commits, branches, pushes and merges, and you review the diff before accepting it.
List each check as command, result, and observed, not-run or could-not-run-here. Never claim a check you did not observe.
Docs are part of the work: before you finish, run docs_check on your changed paths and resolve each requirement with docs_write or a specific no-impact reason. Missing pages count as impact. Guides: guidance_get("projects/progressive-docs"), guidance_get("projects/workflows").
Complete the assigned Issue with issue_update when its work is done. Finish with session_end, including outcome, summary and changedPaths.
