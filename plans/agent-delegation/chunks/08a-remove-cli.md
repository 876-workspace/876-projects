# Chunk 08a — Remove the old launcher from the CLI

Parent brief: `briefs/08-remove-superseded-delegation.md` — implement **"CLI (cli/src)"** and **"Leftover advice from the old launcher"** only.
Depends on: Phase 07 committed.

Files you own: `cli/src/**`, `cli/README.md`.
Method: inventory first (`grep -rn` each symbol), port still-needed helpers into `cli/src/daemon/*` before deleting, then delete leaf code, imports, types and tests whose subject is gone.

Done when: `eight76 agent run|dispatch|__supervise` and their modules are gone; daemon, hooks, setup, connect, doctor and sync still pass their tests; `PROJECTS_MCP_REFRESH` advice replaced.

Tests to run: `pnpm --filter @876/agent-runtime test`; CLI typecheck once.
Report: `reports/08a-remove-cli-report.md`
