# Cloud agent handoff guide

Issue: PROJ-1185 · Report: `plans/cloud-agent-handoffs/reports/05-cloud-agent-handoff-guide.md`

## Objective

People can hand work to a cloud agent, follow it and stop it without asking anyone. This phase runs in 876 Projects after the deploy.

## Scope

One guide and one API reference page in the PROJ documentation, published with the `docs.write` workflow.

## Requirements

Read the merged code first. The guide covers, in this order:

1. What a handoff is and when to use one instead of a local worker.
2. Allowing the Projects address in the agent's network settings, once.
3. Creating the handoff and pasting the prompt.
4. Reading the live view, including what "No update for 2 h" means.
5. Reviewing and merging, which is what marks an Issue Done.
6. A lost or leaked key: replace, revoke or close.
7. An agent that cannot reach the API.

The reference page lists each `/handoff` route with a request, an answer and its errors.

## Constraints

- Describe only what the merged code does.
- Use a fake key in every example.

## Out of scope

A docs folder in the repository.

## Verification

- Every command was run and its output matches.
- `docs.check` passes.

## Deliverables

- Both pages, linked to the Goal
- The report
