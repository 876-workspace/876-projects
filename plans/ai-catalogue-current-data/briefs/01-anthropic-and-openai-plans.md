# Update the Anthropic and OpenAI plans from their live pricing pages

Issue: PROJ-700 · Plan: Current AI catalogue data, Phase 1 · Worker: Gemini Neon high

## Objective

Make the Anthropic and OpenAI plans in `sdk/src/ai-catalog/seed/plans.ts` match the vendors' live pricing pages today. Only this file, its test and the research file change.

## Where you work

The main checkout `/root/projects/876-projects`, branch `fix/ai-catalogue-current-data` (already checked out). The tree is shared: never run `git checkout`, `git switch`, `git stash`, `git reset`, `git clean` or `git commit`. Read `plans/ai-catalogue-current-data/decisions/D01-plans-written-only-from-pages-read.md` and `D02-renamed-plans-take-new-keys.md` first.

## Facts you need (checked 2026-12-07)

- Plan schema: `sdk/src/ai-catalog/seed/types.ts:169` `seedPlanSchema`. Copy the shape of the existing `claude-pro` entry (`plans.ts:76-156`): `prices[]` with `amount` as a string, `buckets[]` with `windowMinutes` (300 = five hours, 10080 = one week), `families[]` with `familyKey` and a `notes` quote.
- News reports (not yet confirmed on the vendor page; you must confirm):
  - Anthropic, 2026-10-30: Max 5x renamed **Max** ($100/month), Max 20x renamed **Ultra** ($200/month). Ultra gives 10x Pro weekly usage; verified Ultra accounts have no five-hour limit; new Ultra accounts keep a temporary limit until verified. Max keeps the five-hour limit. Some reports mention $200 of API credits on Ultra.
  - OpenAI, 2026-09-29: **ChatGPT Pro 500** ($500/month, highest usage, includes the Ultrafast speed mode). The $200 plan became **Pro 200** with 10x Plus usage. Pro plans may include monthly API credits equal to the price. Help page: https://help.openai.com/en/articles/9793128-about-chatgpt-pro-tiers
- Pages to read: https://claude.com/pricing, https://support.claude.com (search "Ultra"), https://chatgpt.com/pricing/, the OpenAI help page above. Also check for Anthropic and OpenAI plans not in the seed at all (for example a Team or Business seat tier, ChatGPT Go). Add individual and small-team plans only; skip Enterprise "contact sales" tiers.

## Steps

1. Open each page. In `plans/ai-catalogue-current-data/research/plan-sources.md` add one section per plan: URL, date read, and the exact price, limit and included-model text you read, quoted.
2. In `plans.ts`, replace `claude-max-5x` with key `claude-max`, name `Claude Max`, aliases `['Max', 'Max 5x', 'Claude Max 5x']`. Replace `claude-max-20x` with key `claude-ultra`, name `Claude Ultra`, aliases `['Ultra', 'Max 20x', 'Claude Max 20x']`. Fix their buckets: Ultra's five-hour bucket goes away or its `notes` say it applies only until the account is verified, as the page states.
3. Replace `chatgpt-pro` with `chatgpt-pro-200` (name `ChatGPT Pro 200`, aliases `['Pro', 'ChatGPT Pro', 'Pro 200']`) and add `chatgpt-pro-500` (name `ChatGPT Pro 500`, aliases `['Pro 500']`). Update `chatgpt-plus` to what the page says today.
4. Add any other current Anthropic or OpenAI plans you found in step 1.
5. Set `checkedAt` to the day you read each page, and `sourceUrl` to the page you quoted.
6. Update `sdk/src/ai-catalog/seed/seed.test.ts:293-323`: the plan count and the ordered key list.

## Do not

- Do not write a value you did not read on a page. Unknown stays `null` with a `notes` line.
- Do not touch other providers' plans; Phase 2 does that.
- Do not keep the old keys or add any compatibility mapping.

## Done when

- `cd /root/projects/876-projects/sdk && pnpm vitest run src/ai-catalog` passes.
- `research/plan-sources.md` has a quoted section for every Anthropic and OpenAI plan.
- Your report lists every plan changed or added, and any page you could not open.
