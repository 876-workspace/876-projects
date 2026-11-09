# Chunk 09b — Capability-gated transcripts, resume, command channel, Cloud spec

Parent brief: `briefs/09-edition-capabilities-and-resume.md` — implement **§B, §C and §D**.
Depends on: 09a.

Files you own: `cli/src/daemon/**`, `cli/src/cli.ts` (`eight76 resume`), `cli/src/sync.ts` (reuse only), `docs/architecture/agent-delegation.md` (Editions section), `cli/README.md`, tests.

Done when: upload happens only when all three conditions hold; resume metadata is recorded per harness; `eight76 resume <id> --print` works for Claude Code and Codex; the command-channel client exists behind the capability with a mock test; the report has the "Cloud follow-up" section.

Tests to run: touched CLI tests; CLI typecheck once.
Report: `reports/09b-resume-transcripts-report.md`
