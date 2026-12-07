# Check the harness model bindings against each harness's current models

Issue: PROJ-698 · Plan: Current AI catalogue data, Phase 4 · Worker: Gemini Neon high

## Objective

Each harness in the seed lists the models it offers today, with the effort levels it accepts, checked against the harness's own docs.

## Where you work

Same checkout, branch and rules as Phase 1. D01 applies: change a binding only from a page you read, and record it in `research/harness-sources.md` (URL, date, quoted model list).

## Current code

- `sdk/src/ai-catalog/seed/harness-models.ts` (540 lines): model bindings per harness, with efforts.
- `sdk/src/ai-catalog/seed/harnesses/first-party.ts`, `coding-agents.ts`, `controllers.ts`: harness records.
- Model keys follow models.dev IDs without the developer prefix (for example `claude-opus-5-5`, `gpt-6.2-sol`, `gemini-4-neon`).

## Steps

1. For Claude Code, Codex, Antigravity, Gemini CLI, Cursor, GitHub Copilot, opencode and Cline, open the harness's model list page and quote it in `research/harness-sources.md`.
2. Add bindings for current models that are missing; remove bindings for models the harness no longer offers; fix efforts.
3. Make sure every plan family in `plans.ts` points at a family that has current models.
4. Update `seed.test.ts` expectations that list bindings.

## Do not

Do not add harnesses or models that are not in the model seed; list them under "Not added" in your report.

## Done when

`cd /root/projects/876-projects/sdk && pnpm vitest run src/ai-catalog` passes, and every harness has a quoted section or a reason it was not checked.
