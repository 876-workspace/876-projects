# Update the other providers' plans from their live pricing pages

Issue: PROJ-700 · Plan: Current AI catalogue data, Phase 2 · Worker: Gemini Neon high

## Objective

Do for Google, GitHub Copilot, Cursor, OpenRouter and OpenCode what Phase 1 did for Anthropic and OpenAI, and add current plans those providers sell that the seed is missing.

## Where you work

Same checkout, branch and rules as Phase 1 (`briefs/01-anthropic-and-openai-plans.md`). Same Decisions D01 and D02.

## Facts you need

- Current plans in the seed (`sdk/src/ai-catalog/seed/plans.ts`): `google-ai-pro` (line ~496), `google-ai-ultra`, `github-copilot-pro`, `github-copilot-pro-plus`, `cursor-pro`, `cursor-ultra`, `openrouter-credits`, `opencode-go`, `opencode-go-plus`, `opencode-go-teams`.
- Pages: https://one.google.com/about/google-ai-plans/ (and Google's AI Pro / Ultra help pages), https://github.com/features/copilot/plans, https://cursor.com/pricing, https://openrouter.ai/pricing, https://opencode.ai/go and https://opencode.ai/docs/go/.
- Likely missing plans to check for: Cursor's middle tier, Copilot's free and business seats, Google's lower AI plan tiers, any plan renamed since mid-2026. Add individual and small-team plans; skip "contact sales" tiers.
- Plan `families[].familyKey` must exist in the family seed; grep `familyKey` in `sdk/src/ai-catalog/seed/` for valid keys.

## Steps

1. Read each page; add a quoted section per plan to `research/plan-sources.md`.
2. Update each existing plan to the page. Apply D02 to any renamed plan.
3. Add missing current plans after the provider's existing ones.
4. Update the key list and the provider set in `seed.test.ts:293-323`.

## Do not

Same as Phase 1. Do not add a new provider record; list plans from providers not in the catalogue under "Not added" in your report.

## Done when

- `cd /root/projects/876-projects/sdk && pnpm vitest run src/ai-catalog` passes.
- Every plan in the seed has a quoted section in `research/plan-sources.md`, or is listed as not checked with the reason.
