# Integration of the local phases

Phase 20 · Claude Sonnet, medium · Issue PROJ-1271

## Objective

Phases 14, 15 and 16 work together on the integration branch, with nothing from Phases 1, 17, 18 and 19 lost.

## Context

Your worktree holds `feature/low-friction-agent-launches` with main merged in and Phases 14, 15 and 16 merged on top by the orchestrator. The conflicts are left in the files for you, between conflict markers. Phase 14 was written by another model and nobody has reviewed it.

## Requirements

- [ ] Resolve every conflict by keeping the behaviour of both sides. Read both versions and the reports `reports/14-*.md`, `15-*.md` and `16-*.md` first.
- [ ] `sdk/src/ai-catalog/seed/harness-models.ts`: keep the Grok row that is on main. PROJ-1284 is already fixed there.
- [ ] Review Phase 14: compare each claim in its report with the code. Repair what is wrong and list it.
- [ ] Look for the same thing built twice in Phases 15, 17 and 19: launch refusals, end reasons and start checks. Keep one.
- [ ] A refused launch right never reveals an Issue or session that the caller cannot read. Check this in the code and by test.
- [ ] No assertion is weakened to make a test pass.

## Constraints

Don't commit, push, switch branches, stash or reset. Edit files only. Don't touch the files of Phases 2 to 12 beyond the conflicts: Claude Duet is writing them. Don't start other agents.

## Verification

- Run `pnpm generate` first: Phase 1 added a column.
- Typecheck `sdk`, `cli`, `mcp` and `apps/api`. The API needs `NODE_OPTIONS=--max-old-space-size=8192`.
- `vitest run` on every test file that Phases 14 to 16 or you changed. Run independent groups at the same time, at most three.
- Known failures on the base: 2 cases in `offline-launch.test.ts` and 35 in the finalization, foundation and orchestrator delivery database files. Prove any other failure is on the base before you call it old.
- Port 55438 belongs to another test database. Use `unshare -n` for your own.

## Deliverables

The files, uncommitted, and `plans/low-friction-agent-launches/reports/20-integration-of-the-local-phases.md`: how each conflict was resolved, what the review of Phase 14 found, and each check with its result.
