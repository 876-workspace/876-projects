# Guide to agent state

Issues: PROJ-1822. Report: `reports/08-guide-to-agent-state.md`.

## Objective

One page explains where the details of an agent come from and what to do when a card says that it is out of date.

## Scope

- Pages of the project PROJ in 876 Projects, through the workflow `docs.write`. No files in the repository.

## Requirements

Read the merged code first. Update the page about the live view if there is one.

1. How a detail travels: tool, agent service, one request a minute, server, card. One diagram.
2. The source of the list for each tool, and what the person has to switch on.
3. What "out of date", "by hand" and "unsupported" mean.
4. What to do: `eight76 doctor`, `eight76 check live-view`, the log of refusals, restart of the service.
5. Which Issue a card shows, and that a launch does not change it.
6. Whose rights a session has.
7. How to add a tool: write a `ToolSource`, fixtures and a step in the scripted run.
8. What leaves the machine and what does not.

Correct the pages and shared rules that tell agents to send their list with `projects_session` although their tool keeps one.

## Acceptance criteria

- [ ] Each command on the page was run, and its output is real.
- [ ] `docs.check` passes.
