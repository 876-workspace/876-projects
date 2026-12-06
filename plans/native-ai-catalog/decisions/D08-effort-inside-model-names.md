# Model names that carry an effort are split into model and effort

## Context

Some harnesses put the effort into the model identifier. Antigravity (`agy`) is launched with `gemini-4-neon-high`, `gemini-4-neon-xhigh`, `gemini-4-hydrogen-xhigh`, `claude-sonnet-5-5-medium` (`~/.876/profiles.json` on hz-main, 2026-12-06). These match no catalog model, so the executions record an unknown model and no effort. `checkModelEffortPair` in `cli/src/daemon/profiles.ts` already recognises the suffix pattern `-(minimal|low|medium|high|xhigh|max)$` to refuse a duplicate `--effort`.

## Decision

- `AiHarnessModel` gains `impliedOptions Json @default("{}")`: option values the raw identifier implies, for example `{ "effort": "high" }` for `rawModelIdentifier: 'gemini-4-neon-high'` on harness `agy`.
- `AiHarness` gains `effortInModelId Boolean @default(false)`. The seed sets it for `agy`.
- Resolution order in `resolveCatalogModel` is unchanged, with one new step after the alias lookups and before recording an observation: when the harness has `effortInModelId` and the raw identifier ends in a canonical effort suffix, strip the suffix, resolve the base identifier through the same steps, and return the effort as `impliedEffort`.
- `attributeExecutionRuntime` uses `impliedEffort` as the effective effort when no effort was reported (`reasoningEffort` and `rawReasoningEffort` empty), and records it in `runtimeConfiguration`.
- When launching on such a harness, the CLI builds the raw identifier from model and effort (`gemini-4-neon` + `high` → `gemini-4-neon-high`) from the harness launch profile in the seed (`HARNESS_LAUNCH_PROFILES.agy`), so callers always pass `--model gemini-4-neon --effort high` (Phase 5).

## Rationale

Executions on these harnesses resolve to the real model and effort, so reports group them with the same model run through other harnesses.

## Alternatives considered

- One catalog model per suffix: what the owner rejected for profiles, moved into the catalog.
- Strip effort suffixes for every harness: a model could legitimately end in `-max` or `-high` on another harness.

## Consequences

Phase 1 adds the two columns. Phase 3 changes the resolver and attribution. Phase 4 sets the seed values. Phase 5 builds the raw identifier at launch.
