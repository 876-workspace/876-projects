# Persist mapped brand icon keys in the models.dev sync

Issue: PROJ-364 · Plan: Native AI catalog, Phase 11 (continuation) · Worker: Codex `gpt-6.1-terra` high, or Gemini `gemini-4-neon` high

## Objective

Phase 11 bundled 41 organization and 27 provider icons and made the models.dev mapping produce manifest-backed `logoKey` and `iconKey` values. It stopped before the sync writer used them, so no icon key reaches the database. Finish that and verify the whole phase. Don't redo the icon acquisition.

## Where you work

`apps/api/src/modules/ai-catalog/sources/models-dev.sync.ts` and its tests. This file was excluded from the first Brief only to avoid a clash with Phase 2, which is committed.

## Facts you need

- `models-dev.mapping.ts` sets `logoKey` (organizations, via `brandKey('organizations', lab)`), `iconKey` for providers (`brandKey('providers', provider.id)`) and for models (from the lab's `logoKey`). `brandKey` returns null for a key with no bundled asset.
- `models-dev.sync.ts` builds the rows to write with `logoKey: existing?.logoKey ?? null` (line 468) and `iconKey: existing?.iconKey ?? null` (lines 518 and 659), so mapped values are ignored.
- D06 (source precedence) says a value set by hand (a source of `manual`) is never overwritten by a sync. Keep that.
- 50 organization keys have no logo upstream (listed in the Phase 11 report, `agexrpt_01a2498d85ba721cb60d80e1357c617a`). They stay null and the web app shows initials.

## Steps

1. In `models-dev.sync.ts`, at the three assignments, use the mapped value when the existing row's value is null or was last written by the sync, and keep the existing value when it was set manually. Reuse the precedence helper the file already uses for other fields; don't add a second rule.
2. Add tests next to the existing `models-dev.precedence.test.ts`: a mapped icon fills an empty row; a manual icon is kept; a key with no asset leaves null.
3. Run the scoped tests listed below.
4. In the report, state the count of organizations, providers and models that would receive an icon key from the committed snapshot (use a dry run of the sync against the snapshot, with no database).

## Constraints

- No database. Set `PROJECTS_DATABASE_URL` and `PROJECTS_DIRECT_DATABASE_URL` to `postgresql://invalid:invalid@127.0.0.1:9/none`.
- Scoped tests only, from the package directory: `npx vitest run src/modules/ai-catalog/__tests__ --maxWorkers=1` in `apps/api`, and `npx vitest run src/ai/branding --maxWorkers=1` in the repository root. No full typecheck or full suite; the orchestrator runs them once at the end.
- Don't commit, push, switch branches, stash or reset.

## Verification

- The scoped tests pass, including the new ones.
- `pnpm ai-icons:audit` still passes.

## Deliverables

The change, the counts from step 4 and a report with each check as command, result and observed or not run.
