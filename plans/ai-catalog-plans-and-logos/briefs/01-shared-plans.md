# Seed shared plans for the five plan providers

Issue: PROJ-694

## Objective

The shared AI plan seed covers Anthropic, OpenAI, Google, OpenCode and GitHub Copilot only, and OpenCode plans show a logo.

## Scope

Work only in `/root/wt/ai-catalog-plans`. You may edit:

- `sdk/src/ai-catalog/seed/plans.ts`
- `sdk/src/ai-catalog/seed/seed.test.ts`
- `src/ai/branding/**` and the generated `sdk/src/shared/ai-branding/manifest.ts` (through its generator only)

Another worker is editing `apps/api/**` in this same folder. Don't touch it.

## Requirements

Do these in order.

1. Read `plans.ts` and its `SeedPlan` shape. Delete the `cursor-pro`, `cursor-ultra` and `openrouter-credits` entries.
2. Read OpenCode's own pages (start at `https://opencode.ai/go` and `https://opencode.ai/docs/go/`). Add one entry per OpenCode Go plan the vendor lists, with `providerKey: 'opencode'`, in the same shape as the other entries: `prices`, `buckets` (only limits the vendor states, quoted in `notes`), `families`, `sourceUrl`, `checkedAt` (today, in the same format as the others). Never use a third-party page or memory. A value the vendor doesn't state is left out. Don't add pay-as-you-go OpenCode Zen as a subscription plan.
3. Add `providers/opencode` to the branding assets. Reuse `src/ai/branding/assets/harnesses/opencode.svg` and record provenance in `assets/sources.json` the same way that file does. Regenerate the manifest with the commands in `src/ai/branding/README.md`.
4. Check that `providers/github-copilot` resolves, because the Plans page asks for `providers/<providerKey>`. If it doesn't, add it from the existing GitHub Copilot harness asset the same way.
5. Update the expected plan key list in `seed.test.ts`.

## Constraints

- Don't commit, push, switch branches, stash or reset.
- Don't connect to any database.
- Keep the existing model logos: Claude models use the starburst, Gemini the Gemini star, and the Claude Code harness the pixel creature.

## Out of scope

Plan page layout and the sync scripts.

## Verification

- `npx vitest run sdk/src/ai-catalog/seed sdk/src/shared/ai-branding --maxWorkers=1`
- `pnpm ai-icons:audit`
- `pnpm --filter @876/projects typecheck`

## Deliverables

`plans/ai-catalog-plans-and-logos/reports/01-shared-plans.md` with Summary, Changed files, each OpenCode price with its URL and the quoted vendor line, Verification results and Known limitations.
