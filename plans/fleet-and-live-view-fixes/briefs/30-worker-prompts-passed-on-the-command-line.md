# Worker prompts passed on the command line

Issue: PROJ-1112. Base: `main`. Branch: `fix/proj-1112-worker-prompts-passed-on-the-c`. Pull request into: `main`.

## Issue

Delegated Claude workers receive the whole prompt, including the full Brief text, as command-line arguments, so it is visible to every user in ps and limited by the argument size limit.

## Steps to reproduce
`pgrep -af "claude -p"` on powerhouse while a delegated worker runs (2026-12-20).

## Actual behaviour
The process command line contains the preamble ("First call the 876-projects tool projects_context with brief …"), the objective, scope, worktree path and the full Brief body ("Full Brief (included because 876 MCP tools are not configured …)").

## Expected behaviour
The prompt is passed on stdin or in a 0600 file the harness reads, as the Rex env file is (D05). Only flags appear on the command line.

## Impact
Brief content (which can name internal paths and hosts) is readable by any process on the machine; large Briefs risk E2BIG.

## Acceptance criteria
- [ ] Claude, Codex, agy and opencode workers get their prompt from stdin or a private file.
- [ ] A test asserts the spawned argv holds no prompt text.

## Rules
- Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.
- Read the code the Issue names before changing it. Find the existing owner before adding anything.
- Pre-launch: replace and delete old code; no compatibility aliases, no version fields.
- Add or update tests for every acceptance criterion you deliver. Run the scoped tests and the typecheck of every package you touch (`pnpm --filter <pkg> exec vitest run <files>`, `pnpm --filter <pkg> typecheck`) and `pnpm check:architecture`.
- One pull request per Issue, conventional commit title in sentence case with no Issue key in the title, body: Summary, Verification (exact commands and results), Known limitations, `Delivers PROJ-1112`. Draft until your checks pass.
- Write your report to `plans/fleet-and-live-view-fixes/reports/30-worker-prompts-passed-on-the-command-line.md` on this plan branch: summary, changed files, checks with results, deviations, anything left undone.
- Anything you cannot finish: deliver what you can, state the rest under Known limitations and in the report, and move on.
