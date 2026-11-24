# Make the MCP, SDK and CLI suites green

In /root/projects/876-projects (branch feature/software-understanding), run `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID` before every test command. These MCP tests fail now; decide for each whether the code or the test is wrong, and fix the right one. Never delete, skip or loosen a test to get green; update an assertion only when the code change is intended (the 26 new Phase 3 operations make the old 233/234 operation count stale: derive the expected count from the catalog, not a new literal).
- mcp/src/server.test.ts (two tests, counts 260 vs 234)
- mcp/src/feature-policy.test.ts "refreshes changed features without sending a tools list notification"
- mcp/src/tool-surface-budget.test.ts "starts every gateway result with its first line"
- mcp/src/gateway/context.test.ts (two tests: orchestrator without a Brief; project.json repoContract). The .876/project.json organization is a known mismatch (PROJ-137): fix the test setup, never the manifest.
- mcp/src/gateway/session.test.ts (two tests, PROJ-158 shared-connection isolation and session.end text). Treat a failure here as a possible security regression first: read the production code before changing any assertion.
Then run the whole suites, one package at a time with --maxWorkers=1: `mcp`, `sdk`, `cli`, and fix every failure you find that this branch caused. Report anything else as pre-existing with proof (run it on `git stash`-free baseline by reading, not by checking out). Also re-run `pnpm --filter @876/projects-mcp typecheck` and `pnpm --filter @876/projects typecheck` with NODE_OPTIONS=--max-old-space-size=4096: exit 0 required.
Rules: no commit, no push, no migration, no dev server, no large installs (disk is tight). Write `plans/software-understanding/reports/fix-suites-report.md` with per-failure cause, fix, exact commands, exit codes and counts, and what you did not do.
