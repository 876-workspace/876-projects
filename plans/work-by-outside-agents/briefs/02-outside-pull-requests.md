# Outside pull requests in the live view

Issue: PROJ-1389 · Report: `plans/work-by-outside-agents/reports/02-outside-pull-requests.md`

## Objective

An open pull request that no 876 session made is visible in the live view, with its agent, its Issue and its review state, and orchestrators are told about it.

## Current code

- `CodePullRequest` in `apps/api/prisma/schema/code.prisma` and `apps/api/src/modules/code/` hold the pull requests the GitHub connection receives.
- Development links and Executions name the pull requests and branches of 876 workers. `execution.record_external` (`sdk/src/external-execution.ts`) records one outside pull request by hand.
- `src/features/agents/handoffs/` draws work held by cloud agents. `src/features/agents/agents-page.tsx` places it.
- `projects_context` returns the Fleet section to an orchestrator.

## Requirements

- [ ] A pull request is outside work when it is open and nothing in 876 made it: no Execution, Run branch, development link by an 876 session, or worker worktree names its URL or head branch. A pull request that an 876 orchestrator opened for its worker is not outside work.
- [ ] One read, `GET /work-handoffs/outside`, returns these for the projects the caller may read, newest activity first, at most 50: title, URL, repository, agent key and name, model, how the agent is known, Issues, draft, checks state, review state, opened and last activity times. Repositories linked to no readable project are left out.
- [ ] The Issues are the development links, else the Issue keys in the title, the branch or an `Issues:` line of the body. A key in ordinary prose does not count.
- [ ] The agent follows `decisions/D02-naming-an-outside-agent.md`. The marks are a commit trailer or a body line that names the product. Store what was found with its evidence when the event is processed; do not store the body.
- [ ] A person with `projects.edit`, or an orchestrator, can set the agent, model and Issue: in the page, with `eight76 handoff identify <pull request URL> --agent <key> [--model <name>] [--issue <key>]`, and through the MCP `work_handoff` resource. What was set by hand is never replaced.
- [ ] The live view shows them in the existing group of outside work, with the same row design: title, agent mark and name, Issue links, "Needs review", "Checks failing" or "Draft", and the time. A pull request of an open handoff appears on that handoff, not twice.
- [ ] It leaves the live view when it merges or closes. Merging moves its linked Issues as any merged pull request does today.
- [ ] `projects_context` gives an orchestrator one line, such as "2 pull requests from outside agents wait for review: #453, #513", and nothing when there are none.
- [ ] The guidance text for orchestrators (`sdk/src/guidance`) says: outside agents may never report; check their pull requests, branches and Issues; review them like a worker's; keep their records.

## Tests

See each fail first. Outside and worker pull requests; one that becomes a worker's after a link is added; each way to name an agent, and that a hand-set name survives an event; an unreadable project; an Issue key in prose; the handoff that owns the pull request; the context line.

## Constraints

- Follow `AGENTS.md`. Starts after Phase 1 is merged. Use its agent keys and names.
- No request to GitHub while a page loads. No new colours or components.
- A migration only adds.
- Port 5432 on this machine is a live database. Never connect to it. A throwaway PostgreSQL runs on 127.0.0.1:55438.
- Don't commit, push, switch branches or start other agents.

## Verification

- The test files you changed and those beside them, run in parallel where they don't depend on each other
- Type checks of `sdk`, `apps/api` (`NODE_OPTIONS=--max-old-space-size=12288`), `cli`, `mcp` and the web app
- ESLint on the changed files, and `EXPLAIN` of the new read on the test database

## Deliverables

The uncommitted change and the report: changed files, contracts added, and a row per check with the result you saw.
