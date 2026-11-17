# Shared rules for every worker on the MCP tool surface run

Read this first, then your phase brief. Your brief wins where they differ.

## Where you work

- Repository `/root/projects/876-projects`, the **main checkout**. No worktrees.
- Branch `feature/mcp-tool-surface`. The orchestrator creates it and switches to it before you start. If `git branch --show-current` prints anything else, stop and report.
- Other workers may be editing other files in the same checkout at the same time. Touch only your brief's **Owns** paths. Never touch its **Forbidden** paths. A file you need that isn't in Owns: stop that step and report it.

## Never

- Never commit, push, switch branches, stash, reset, rebase or clean. The orchestrator commits after review.
- Never deploy, run migrations, publish guidance, or call production APIs that write. Tests run against fixtures and mocks.
- Never write agent-facing text yourself: tool and parameter descriptions, server instructions, guidance, error messages, notices, hook lines, prompts. Copy it from `plans/mcp-tool-surface/guidance/agent-text.md` and `guidance/tools.json`. Where none is given, write `TODO(guidance): <purpose>` and list it in your report.
- Never add a compatibility layer, an alias for a legacy tool name, a `legacy` mode, an env toggle between old and new, or anything named v2, compact, next or new (D02). Phase 1's temporary adapter is the only exception, and it's named in that brief.
- Never weaken an authorization check to make a test pass. Never mock away `withToolAuthorization`.
- Never run a formatter, codemod or lint fix on a directory or the whole repository. Only on files you changed.
- Never read other workers' logs or reports.

## Host limits (7.6 GB, shared)

- At most one `vitest` process and one `tsc` at a time from your session. Scope tests to your files: `pnpm --dir mcp exec vitest run src/<file>.test.ts`. Run the full `pnpm --dir mcp test` once, at the end, only if your brief says so.
- Run typecheck with `pnpm --dir mcp typecheck` (or the package your brief names) once at the end, not per edit.
- Never run `pnpm agent-tools:build`, `pnpm --dir mcp build` or `pnpm --dir cli build`. The live MCP and `eight76` for every session on this host run from this checkout's `dist`. Run the server from source instead: `node scripts/agent-tools/measure-mcp-surface.mjs --source` or `pnpm --dir mcp dev`.
- Don't run `pnpm install`.

## How you work

1. Call `brief_context` with your Brief id. The installed MCP keeps the legacy tools until Phase 6, even while you build their replacement. Then read `plans/mcp-tool-surface/plan.md` §3 and the Decisions your brief cites.
2. Do the **Confirm first** checks. If one contradicts the brief, stop and report the contradiction instead of choosing.
3. Do the steps in order. Decide open questions inside your scope and record each one in your report.
4. Write tests with the code, not after.
5. Run the brief's verification commands and record each as `command → result → observed | not-run | could-not-run-here`.

## Reporting

- Submit the Execution Report through 876 with `execution_report_submit`, status `final` or `partial` with the blocker.
- Also write it to `plans/mcp-tool-surface/reports/<your brief file stem>-report.md`.
- Sections: What changed (files), Decisions made, Checks (command → result → observed), TODO(guidance) list, Contradictions found, What is left.
- Never claim a check you didn't observe. "Should pass" is not a result.

## Naming (planning D17)

- Operation ids: `<resource>.<action>`, snake_case parts (`issue.update`, `run_step.create`, `execution_report.get`).
- Workflow names: dotted, from `plan.md` §6.2 (`delegate.start`, `docs.check`).
- Files: kebab-case. Tests next to the file (`dispatch.test.ts`).
- No AI attribution anywhere (the 876 commit hook rejects it).
