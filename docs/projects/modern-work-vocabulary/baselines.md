# Vocabulary validation and measurement

This is a coordinated breaking update. It has no legacy aliases or flag-based rollback. Deploy the database migration, Projects API, shared clients, UI hosts, and MCP together.

Automated gates cover modern vocabulary, schema contracts, permissions, Plan ownership, MCP tool metadata, and rendered labels. The migration must preserve authored text, Goal references and custom names, and canonical Plan uniqueness.

Human comprehension and multi-model agent evaluations remain release gates; no baseline or passing evaluation is claimed by this document. Use realistic Goal / Milestone / Issue / Cycle scenarios, including single bugs that require no additional structure.

After deployment, compare Goal creation, Milestone reuse, single-Issue Milestone frequency, Cycle assignment, and user corrections to agent-created structure. Record canonical concept keys and avoid raw query text. Legacy-alias share and transitional hint metrics do not apply.

Measurement status (2026-10-13): the read-only vocabulary metrics report ran successfully against the migrated production database for Project PROJ, using the 14-day window `[1790650454, 1791860054)`. It reported 666 active Issues, 300 linked to a Milestone, and 366 without one. Of 39 Milestones, 6 had no Issues, 1 had one Issue, and 32 had multiple Issues. No Issues were assigned to Cycles. There were 16 Goal creations among 383 Issue creations in the window. This is a migration-time baseline, not evidence of post-release adoption.

Run `apps/projects-api/scripts/vocabulary-metrics.ts --tenant-id=<id> --since=<unix> --until=<unix>` through the owning API workspace. Agent correction counts explicitly return `unavailable` because Issue/Milestone events lack execution linkage. Actual DB migration passed and a verified backup/restore rehearsal is on record (see `audit.md`). Human comprehension and production application rollout remain pending; no evaluation numbers are invented.

## Agent evals (2026-10-13, PROJ-640)

Graded scenarios: `apps/projects-mcp/evals/vocabulary-cases.json` (10 cases, strict rubric, no partial credit). Prompt: generated v3/v4 instruction block plus case prompts, JSON `{id, answer}` answers, read-only, no tools.

- v3 block, opencode/big-pickle harness: 8/10. Failures: `run-step-vs-milestone` (did not name compact-context `projectMilestone` field) and `result-states` (Run outcome given as Status rather than Result wording). Root cause: instruction coverage gaps — the v3 block never named compact-context fields and did not map Run→Result vs Verification→passed/failed.
- v3 block, second model (opencode/ling-3.1-flash-free): 8/10, same two cases fail. Finding is cross-model consistent.
- Hardening: `agentVocabularyBlock` extended with compact-context field rule (`steps`, `projectMilestone`, no `milestones` alias) and state-wording rule (Run Result wording; checks passed/failed/skipped); `VOCABULARY_VERSION` bumped 3→4; terminology doc regenerated; manifest test pins the new rules.
- v4 block, opencode/big-pickle harness: 10/10.
- Second CLI harness not graded: `claude` CLI OAuth expired, `codex` CLI usage-limited at eval time. Cross-harness coverage remains a gap; the two graded runs are different models on the same (opencode) harness.
