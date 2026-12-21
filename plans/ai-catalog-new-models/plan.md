# AI catalog picks up new provider models

Issue: PROJ-1131. Branch: `fix/ai-catalog-new-models` from `main`.

## Summary

Anthropic released Sonnet 5.6 and Opus 5.6 on 2026-12-21. Within 15 minutes the API, models.dev and OpenRouter all served them, but 876 refused to launch either: `invalid-model ... not in the AI catalog for harness claude`. The orchestrator ran `pnpm ai-catalog:sync --source=all --apply` by hand against the production Projects database: both models entered the catalog, but the seed step failed with `Conflicting harness model identity`, and the Claude Code harness only offers models hard-coded in `sdk/src/ai-catalog/seed/harness-models.ts`.

Three causes:
1. No scheduled sync runs. `GET /internal/ai-catalog/sync` exists (it accepts `CRON_SECRET`, a Vercel cron leftover), but `apps/api/wrangler.jsonc` has no cron trigger and the Worker has no `scheduled` handler.
2. Harness bindings are a static list, so every release needs a code change and a seed run.
3. The seed run fails on a conflicting harness model row, so even a code change cannot apply.

## Phases

- Phase 1: fix the seed conflict, bind Claude Code to the 5.6 models with `sonnet` and `opus` pointing at them, add the scheduled sync and automatic Claude Code bindings for newly synced Anthropic models. Brief `briefs/01-new-models-reach-harnesses.md`.
- Phase 2: documentation (catalog sync and harness bindings), after merge.
