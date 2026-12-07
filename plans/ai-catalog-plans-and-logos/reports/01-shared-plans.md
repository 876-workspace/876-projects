# Seed shared plans for the five plan providers

- Brief: `01-shared-plans` (`impbrf_01a24e72674a7085967cb3d404b162d8`)
- Issue: `PROJ-694`
- Execution: `agex_01a24e72882572c48fbc10c09537c64f`
- Status: Completed

## Summary

Updated the shared AI plan seed so it covers only Anthropic, OpenAI, Google, GitHub Copilot, and OpenCode:

- Removed `cursor-pro`, `cursor-ultra`, and `openrouter-credits` from `sdk/src/ai-catalog/seed/plans.ts`.
- Added the three OpenCode Go subscription plans (`opencode-go`, `opencode-go-plus`, `opencode-go-teams`) with `providerKey: 'opencode'`, verified against OpenCode's own pages (`https://opencode.ai/go` and `https://opencode.ai/docs/go/`) on `2026-12-07`. Pay-as-you-go OpenCode Zen was not added.
- Added `providers/opencode` and `providers/github-copilot` branding assets (reusing the existing `harnesses/opencode.svg` and `harnesses/github-copilot.svg` files and provenance metadata) and regenerated `sdk/src/shared/ai-branding/manifest.ts` via `node src/ai/branding/scripts/generate-manifest.mjs`.
- Updated the expected plan keys and provider set assertion in `sdk/src/ai-catalog/seed/seed.test.ts`.

## Changed files

- `sdk/src/ai-catalog/seed/plans.ts`
- `sdk/src/ai-catalog/seed/seed.test.ts`
- `src/ai/branding/assets/providers/opencode.svg`
- `src/ai/branding/assets/providers/github-copilot.svg`
- `src/ai/branding/assets/sources.json`
- `sdk/src/shared/ai-branding/manifest.ts`
- `plans/ai-catalog-plans-and-logos/reports/01-shared-plans.md`

## OpenCode prices and vendor quotes

Checked on `2026-12-07` against OpenCode's own pages:

| Plan key | Price | Source URL | Quoted vendor line |
| --- | --- | --- | --- |
| `opencode-go` | $10/month (`USD`, `monthly`, `plan`) | `https://opencode.ai/docs/go/` (also `https://opencode.ai/go`) | `Go | $10/month | Lower-cost access to the models below` (`https://opencode.ai/go`: `Go $10 per month`) |
| `opencode-go-plus` | $40/month (`USD`, `monthly`, `plan`) | `https://opencode.ai/docs/go/` (also `https://opencode.ai/go`) | `Go Plus | $40/month | Higher usage limits across the models below` (`https://opencode.ai/go`: `Go Plus $40 per month`) |
| `opencode-go-teams` | $20/member/month, 2-member minimum (`USD`, `monthly`, `seat`) | `https://opencode.ai/docs/go/` | `Go Teams | $20/member/month , 2-member minimum | Every member gets their own limits, $5/month higher than Go on every model` and `Go Teams covers every member of the workspace at $20 per member per month, with a 2-member minimum ($40/month).` |

Usage limit quotes from `https://opencode.ai/docs/go/`:

- 5-hour rolling limit: `"The 5-hour limit is 20% of your monthly allowance. The window starts when you first use your allowance and lasts five hours."`
- Weekly fixed limit: `"The weekly limit is 50% of your monthly allowance. It resets on Monday at 00:00 UTC."`
- Monthly allowance: `"The paid models you use on Go share one allowance. On Go Teams, each member has their own allowance across models."` / `"Your monthly allowance resets when a new paid period starts."`

## Verification results

| Command | Result | Status |
| --- | --- | --- |
| `npx vitest run sdk/src/ai-catalog/seed sdk/src/shared/ai-branding --maxWorkers=1` | Failed (exit 1 — root `vitest.config.ts` only includes `src/**/*.{test,spec}.{ts,tsx}`, so `sdk/` paths matched no files) | Observed |
| `pnpm --filter @876/projects exec vitest run src/ai-catalog/seed --maxWorkers=1` | Passed (2 test files, 25 tests) | Observed |
| `pnpm --filter @876/projects exec vitest run --config vitest.shared.config.ts src/shared/ai-branding --maxWorkers=1` | Passed (6 test files, 52 tests) | Observed |
| `pnpm ai-icons:audit` | Passed (exit 0; `providers/opencode` and `providers/github-copilot` bundled) | Observed |
| `node src/ai/branding/scripts/generate-manifest.mjs --check` | Passed (exit 0; manifest current, 117 assets) | Observed |
| `pnpm --filter @876/projects typecheck` | Failed with V8 heap OOM at default 2 GB limit (exit 134) | Observed |
| `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/projects typecheck` | Passed (exit 0) | Observed |
| `npx prettier --check sdk/src/ai-catalog/seed/plans.ts sdk/src/ai-catalog/seed/seed.test.ts src/ai/branding/assets/sources.json sdk/src/shared/ai-branding/manifest.ts` | Passed after formatting changed TS files with `prettier --write` | Observed |

## Known limitations

- `docs.check` returned `You may not check docs: project is outside the authorized scope` under the delegated worker credential (`projects_context` predicted no docs requirements for these paths).
- Root `vitest.config.ts` excludes `sdk/`; running the SDK suites requires `pnpm --filter @876/projects exec vitest run ...` (and `--config vitest.shared.config.ts` for `src/shared/ai-branding`).
- `pnpm --filter @876/projects typecheck` required `NODE_OPTIONS=--max-old-space-size=4096` to avoid a V8 heap OOM on the default 2 GB limit.
- `public/providers/{opencode,github-copilot}.svg` are synced at web build/dev time by `pnpm brand-assets` (`src/ai/branding/scripts/sync-public.mjs`) and were not written directly into `public/` because `public/` is outside the brief scope.
