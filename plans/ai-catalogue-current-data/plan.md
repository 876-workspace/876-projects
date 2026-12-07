# Current AI catalogue data

Project: PROJ
Issue: PROJ-700
Goal: Native AI catalog
Issues delivered: PROJ-700, PROJ-697, PROJ-698

Owner, 2026-12-07: the AI catalogue seeded on 2026-12-06 shows plans under names retired in October 2026 (Anthropic's Max 5x and Max 20x, now Max and Ultra), misses plans launched since (OpenAI's Pro 500, launched 2026-09-29), and shows no logo for most models. Every plan was stamped `checkedAt: '2026-12-06'` although its contents predate October. The worker that wrote it most likely wrote from memory because it could not read the vendor pages.

## Summary

- `sdk/src/ai-catalog/seed/plans.ts` holds 15 shared plans for 7 providers. Their names, prices and limits are not checked against the live pages.
- `sdk/src/shared/ai-branding/identity.ts:82` `AI_MODEL_FAMILIES` gives a model logo only to Claude and Gemini. `resolveModelLogoKey` (line 138) returns null for every other family, so GPT, DeepSeek, Hy and others render with no icon.
- `sdk/src/ai-catalog/seed/harness-models.ts` and `seed/harnesses/` were written the same day from the same knowledge.

The seed upserts shared plans by `(providerKey, key)` and retires shared plans missing from the seed (`apps/api/src/modules/ai-catalog/ai-catalog.seed.ts:169`), so renamed keys need no migration.

## Phases

| Phase | Name | Issue | Brief |
| --- | --- | --- | --- |
| Phase 1 | Anthropic and OpenAI plans | PROJ-700 | `briefs/01-anthropic-and-openai-plans.md` |
| Phase 2 | Other providers' plans | PROJ-700 | `briefs/02-other-provider-plans.md` |
| Phase 3 | Model logos from the developer | PROJ-697 | `briefs/03-model-logos-from-the-developer.md` |
| Phase 4 | Harness model bindings | PROJ-698 | `briefs/04-harness-model-bindings.md` |
| Phase 5 | AI catalogue data sources page | PROJ-700 | `briefs/05-catalogue-data-sources-page.md` |
| Phase 6 | Issue summary in Recently completed | PROJ-700 | `briefs/06-home-recent-work-issue-summary.md` |
| Phase 7 | Recently completed card design | PROJ-700 | `briefs/07-recently-completed-card-design.md` |
| Phase 8 | Agent identity with the model logo | PROJ-700 | `briefs/08-agent-identity-model-first.md` |

One Gemini Neon high worker runs the phases in order, in the main checkout on branch `fix/ai-catalogue-current-data`. The orchestrator reviews each diff, runs the checks, commits and opens one PR.

## Decisions

- D01 Plans are written only from pages the worker read
- D02 Renamed plans take the vendor's new key and keep old names as aliases

## Verification

- `pnpm --filter @876/projects-sdk test -- ai-catalog` (or the SDK package's vitest run for `sdk/src/ai-catalog` and `sdk/src/shared/ai-branding`).
- `pnpm typecheck` once at the end.
- The orchestrator spot-checks three plans against their pages.

## Out of scope

Fleet plan detection and the link from fleet accounts to plans: PROJ-701 and PROJ-699, planned separately.