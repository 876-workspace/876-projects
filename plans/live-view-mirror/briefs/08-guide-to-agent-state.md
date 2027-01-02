# Guide to agent state

Issues: PROJ-1822. Report: `reports/08-guide-to-agent-state.md`.

## Objective

One page explains where the details of an agent come from and what to do when a card says that it is out of date.

## Scope

- `plans/live-view-mirror/guide/agent-state.md`: the text of the page. The lead publishes it with `docs.write` and removes the file with the plan.
- `plans/live-view-mirror/guide/corrections.md`: the shared rules in `.agents` that need a correction, with the old and the new text.

## Requirements

Read the merged code first. The lead joins the text with a page that exists.

1. How a detail travels: tool, agent service, the heartbeat of the machine, server, card. One diagram.
2. The source of the list for each tool, and what the person has to switch on.
3. What "out of date", "by hand" and "unsupported" mean.
4. What to do: `eight76 doctor`, `eight76 check live-view`, the log of refusals, restart of the service.
5. Which Issue a card shows, and that a launch does not change it.
6. Whose rights a session has.
7. How to add a tool: write a `ToolSource`, fixtures and a step in the scripted run.
8. What leaves the machine and what does not.

Correct the pages and shared rules that tell agents to send their list with `projects_session` although their tool keeps one.

## Acceptance criteria

- [ ] Each command on the page exists in `cli/src/help.ts`, and its output is taken from the code or a test. The lead runs each one before publishing.
- [ ] `docs.check` passes when the lead publishes.
