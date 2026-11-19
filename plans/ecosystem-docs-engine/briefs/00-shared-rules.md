# Shared rules for every worker

- Repository: `/root/projects/876-projects`, branch `feature/ecosystem-docs-engine`. Work in this main tree. No worktrees.
- First call `projects_context` with your Brief id. End with the `execution.report` workflow (status final, every check listed as command, result, observed / not-run) and `projects_session end`.
- Edit only the paths your Brief owns. **Never commit, push, switch branches or stash.** The orchestrator reviews and commits.
- Never touch these uncommitted files from another session: `plans/mcp-tool-surface/**`, `scripts/agent-tools/fleet-reap.sh`.
- No builds of the web app (`next build`) on hz-main: disk is at 86% and the build needs about 6 GB of heap. Run targeted tests: `pnpm vitest run <file>` and `pnpm tsc --noEmit -p <package>` where the Brief says.
- No `pnpm agent-tools:build` (the live MCP runs from this checkout's `mcp/dist`).
- No database migrations against shared databases. Write Prisma migrations as files only.
- Pre-launch: no backward compatibility, no version fields on payloads, delete replaced code.
- Write plainly. Do not add new guidance documents.
- Before you finish, run `fleet-reap` and stop anything you started.
