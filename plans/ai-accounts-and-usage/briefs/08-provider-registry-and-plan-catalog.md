# Provider registry and plan catalog

## Objective

Everything the product knows about a provider is in one place, each provider has a logo or initials, and plans say how old their check is.

## Scope

- New folder `sdk/src/ai-providers/`: `types.ts`, `index.ts`, one file per provider
- `sdk/src/shared/ai-branding/identity.ts` (`AI_PROVIDERS`), `sdk/src/ai-catalog/seed/providers.ts`, `plans.ts`, `organizations.ts`
- `cli/src/daemon/accounts.ts` (`defaultProviderForHarness`), `sdk/src/usage-summary.ts` (`HARNESS_PRODUCT`), `delivery.account-plan.ts` (`PLAN_KEY_BY_PROVIDER_LABEL`)
- `src/ai/branding/assets/`, with its own scripts

Read D01, D19, D21 and `research/01-providers-and-how-to-read-them.md`.

## Target design

### 1. Entry

```ts
export type AiProviderEntry = {
  /** Who sells the access: `anthropic`, `vercel`, `opencode`, `zai`. */
  key: string
  name: string
  /** Other names that people and tools use, lower case. */
  aliases: string[]
  iconKey: string | null
  products: {
    key: string                      // 'claude', 'console-api'
    name: string                     // 'Claude', 'Anthropic Console'
    kind: 'subscription' | 'api' | 'gateway' | 'cloud' | 'tool'
  }[]
  sources: {
    key: string                      // the reader's name
    product: string
    gives: ('limits' | 'balance' | 'spend' | 'identity')[]
    class: 'official' | 'tool' | 'unofficial'
    /** Every address or command it may use, and nothing else. */
    calls: string[]
    documentation: string | null
    checkedAt: string                // date on which a person read the page
  }[]
  connect: {
    keyName: string
    keyPage: string
    /** What else this key can do, in one sentence. */
    keyWarning: string | null
    regions: string[]
  } | null
  /** What the terms say about one person with several accounts. */
  manyAccounts: 'allowed' | 'forbidden' | 'not-stated'
  terms: { url: string; readAt: string; note: string | null } | null
  pages: { site: string; pricing: string | null; status: string | null }
  /** Why it cannot be read, when `sources` is empty. */
  enteredBecause: string | null
}
```

`resolveAiProvider(text)` finds an entry by key, name or alias. Two entries never share an alias.

### 2. Providers

One entry for each provider in the research file, also for those that are entered by hand: Anthropic, OpenAI, Google (Antigravity, Gemini API, Google Cloud), xAI (Grok, Grok Build, xAI API), Vercel, OpenRouter, OpenCode, MiniMax, GitHub, Z.ai, Moonshot, DeepSeek, Command Code, Amp, Meta (Muse Code), Synthetic, Chutes, ZenMux, LLM Gateway (DevPass), Poe, Ollama, LiteLLM, SiliconFlow, Hugging Face, Fireworks, DeepInfra, Microsoft (Azure), Devin, Kiro, Warp, Kilo, Factory, Nous Research, Alibaba, Mistral, NVIDIA, Groq, Cerebras, Together, Amazon (Bedrock).

- Grok Build is a product of `xai` with the alias `cursor`. The catalog has its plans under `providerKey: 'cursor'`: move them to `xai`, and stored accounts and subscriptions with them, by migration. First check that no key of two plans collides.
- OpenCode has two products: the tool, and OpenCode Go.
- A reader that a later phase builds gets its `sources` entry in that phase. Leave `sources` empty here and say `enteredBecause: null` with no source for those.
- Existing readers get their entries now.

### 3. Lists that go

Build `AI_PROVIDERS`, the seed of the providers, the names of products and the provider of a tool from the registry, or remove them. Afterwards `git grep` finds no second list of provider names.

### 4. Logos

About 300 provider and 30 tool logos exist. Missing on 2027-01-01: Factory, Synthetic, and `kimi` and `google-cloud` under these names (look first for `kimi-code`, `moonshot` and `google-vertex`). Use `pnpm ai-icons:sync`, with its rules about sources. When the right to use a mark is not clear, use initials. Never load a logo from another site at run time.

### 5. Plans

Add to the catalog, in the form of `opencode-go`, with price, limits, `sourceUrl` and `checkedAt`:

| Provider | Plans | Limits |
| --- | --- | --- |
| `vercel` | Token Pass, Token Pass Plus | `five_hour` money at 20% of the month, `monthly` money. Plus has only `monthly` |
| `xai` | SuperGrok and the plans of the X subscription that include Grok | `weekly` percentage |
| `zai` | GLM Coding Plan Lite, Pro, Max | `five_hour` and `weekly` credits |
| `moonshot` | Kimi memberships with Kimi Code | `five_hour` and `monthly` percentage |
| `minimax` | M Plan Go, Explore, Build, Scale | `five_hour` and `weekly` percentage; Scale only `weekly` |
| `google` | The free Antigravity plan | `weekly` only |
| `devin` | Free, Pro, Max, Teams | As the page says |

- Take names and prices from the provider's page on the day. When it cannot be read, leave the prices empty and say so. Nothing from memory or from an article.
- Check the plans that exist against their pages and correct them. Record each page and date in the report.
- Extend `PLAN_KEY_BY_PROVIDER_LABEL`, or replace it by the aliases of the plans.
- An Antigravity account with only a weekly limit and the free models is on the free plan, also when a person once saved "Pro". This closes PROJ-1370.

### 6. Age of a check

A plan whose `checkedAt` is more than 45 days ago says "Prices checked on 7 December" where its price is shown. A script `pnpm ai-plans:audit` lists old plans and entries of the registry whose terms were read more than 90 days ago. It does not fail a build.

## Tests to write

- Aliases are unique, every `iconKey` exists, and every `providerKey` of a plan is in the registry.
- `cursor`, `Claude`, `anthropic` and an unknown name.
- The migration of plans from `cursor`, with a subscription that uses one.

## Out of scope

New readers and the connect command.

## Verification

The tests, the seed and branding tests, `pnpm ai-icons:audit`, and the typecheck of every package.

## Deliverables

The code, the migration, the logos, the tests, a changeset, and `reports/08-provider-registry-and-plan-catalog.md` with a table of every plan, its page and the date.
