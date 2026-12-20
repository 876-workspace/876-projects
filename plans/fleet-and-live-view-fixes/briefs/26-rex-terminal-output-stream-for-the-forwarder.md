# Rex terminal output stream for the forwarder

Issue: PROJ-1108. Base: `feat/rex-report-output-usage`. Branch: `fix/proj-1108-rex-terminal-output-stream-for`. Pull request into: feat/rex-report-output-usage (PR #498); PR into that branch.

## Issue

PR #498 reads Rex terminal output by implementing Rex's control and data WebSocket protocol by hand in RexClient (about 500 lines), because no supported output stream was found.

## Question
Does Rex 1.0.x (API revision 31) offer terminal output through its CLI, its event stream or a documented API that the forwarder can use instead?

## Scope
Rex CLI help, server API docs, `rex block` subcommands, the events stream used by RexClient.events.

## Output expected
Either a replacement of RexClient.terminalOutput() with the supported interface, or a short Decision recording that the WebSocket protocol is the supported path, with the protocol pinned to the supported Rex versions (D11).

## Rules
- Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.
- Read the code the Issue names before changing it. Find the existing owner before adding anything.
- Pre-launch: replace and delete old code; no compatibility aliases, no version fields.
- Add or update tests for every acceptance criterion you deliver. Run the scoped tests and the typecheck of every package you touch (`pnpm --filter <pkg> exec vitest run <files>`, `pnpm --filter <pkg> typecheck`) and `pnpm check:architecture`.
- One pull request per Issue, conventional commit title in sentence case with no Issue key in the title, body: Summary, Verification (exact commands and results), Known limitations, `Delivers PROJ-1108`. Draft until your checks pass.
- Write your report to `plans/fleet-and-live-view-fixes/reports/26-rex-terminal-output-stream-for-the-forwarder.md` on this plan branch: summary, changed files, checks with results, deviations, anything left undone.
- Anything you cannot finish: deliver what you can, state the rest under Known limitations and in the report, and move on.
