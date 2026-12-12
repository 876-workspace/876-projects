# Decision record for a separate assistant tool endpoint

Issue: PROJ-779
Repository: 876-workspace/876-projects, branch feature/claude-duet-connector. Edit only `.agents/adr/`. Do not commit.
Decision: D01.

Read `AGENTS.md` and `.agents/adr/0006-*`, `0007-*` first.

## Objective

A short ADR beside 0006 and 0007 that allows the connector endpoint to expose typed assistant tools
instead of the six gateway tools.

## Target shape

New `.agents/adr/0017-<slug>.md` (next free number; check before writing), in the existing ADR format.
It states:

- The decision: the HTTP connector endpoint exposes 16 typed tools (list them); the stdio endpoint for
  coding agents keeps the six gateway tools unchanged.
- The reasons: each typed tool gets its own permission setting in Claude, so people can allow "create
  issue" without allowing deletes; Claude skips the projects_describe round trip; descriptions speak to
  an assistant rather than a coding agent; Linear's connector works this way with 22 tools.
- How it amends ADR 0007.

## Constraints

Passes the three tests: hard to reverse, surprising without context, real trade-off. Short.

## Verification

- [ ] ADR states the decision, the reasons and that the coding-agent endpoint is unchanged
- [ ] `pnpm check:instructions` passes if the repo has it

## Deliverables

Code and tests on the branch, uncommitted. An Execution Report at `plans/claude-duet-connector/reports/NN-<brief name>.md` with Summary, Changes, Changed files, Verification (commands and results), Deviations and Known limitations.
