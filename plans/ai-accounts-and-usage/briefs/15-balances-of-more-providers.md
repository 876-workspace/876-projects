# Balances of more providers

## Objective

Providers with a simple address or command for what is left are added with one registry entry, one short reader and one recorded answer each.

## Scope

- New files in `cli/src/daemon/ai-readers/`, their `sources` in `sdk/src/ai-providers/`, recorded answers in `cli/src/daemon/__fixtures__/usage/`
- One helper for readers that make a single request

Read D01, D09, D14 and the tables in `research/01-providers-and-how-to-read-them.md`.

## Requirements

### 1. Helper

```ts
simpleReader({
  provider, source,
  request: (key, region) => ({ url, headers }),
  answer: zodSchema,
  convert: (answer) => ({ limits, balances, plan }),
})
```

It handles the time limit, `Retry-After`, 401 and 403, a server error, an answer that breaks the schema, and the check that the address is in `calls`. OpenRouter, DeepSeek and OpenCode Go use it too when that makes them shorter.

### 2. Readers

Build them in this order. Read each provider's own page first. Where the page does not document the address, the class is `unofficial`. Where the page contradicts this table, follow the page.

| Provider | Start | Gives | Take care |
| --- | --- | --- | --- |
| xAI API | `management-api.x.ai/v1/billing/teams/{team}/prepaid/balance` and `/usage`, with a management key and the team | Balance, spend | The balance is a ledger with the sign turned round and in cents: 10 USD bought reads as -1000. Test both signs |
| Moonshot API | `GET /v1/users/me/balance` on `api.moonshot.ai` and `api.moonshot.cn` | Balance in USD or CNY | A key belongs to one region. Never send it to the other |
| Amp | `amp usage` | Credit, share of a plan | Text made for people: parse the known lines only |
| Muse Code | `muse usage --json`, from 1.4.13 | Limits | An older version is `tool-missing` with the version to install |
| Synthetic | `GET https://api.synthetic.new/v2/quotas` | Windows | |
| Chutes | `GET https://api.chutes.ai/users/me/subscription_usage`, then `/quotas` | Windows | |
| ZenMux | `/api/v1/management/subscription/detail` and `/payg/balance` | Windows, balance | Management key |
| LLM Gateway, DevPass | `GET https://api.llmgateway.io/v1/key` | Plan credit, weekly limit | The credit of the plan is not a balance |
| Poe | `GET https://api.poe.com/usage/current_balance` | Points | `count` of `credits`. Never turn points into money |
| Ollama Cloud | `GET https://ollama.com/api/balance` | Monthly allowance, balance | Two shapes of answer |
| SiliconFlow | `GET /v1/user/info` | Balance | Two regions, two currencies |
| LiteLLM | `GET {base}/key/info` with the person's own address | Budget of the key | Only `https`, or a private address after a question. No redirects |
| Hugging Face, Fireworks, DeepInfra | See CodexBar's documents | Spend of the month or 30 days | Use `spend` from Phase 16 if it is merged. Otherwise leave them out and say so |

A provider whose page cannot be read or needs a sign-in is left out, with the reason in the report and in `enteredBecause`.

### 3. Identity

A key often says nothing about its owner. Show the name that the person gave and the last four characters of the key, which stay on the machine: the server does not get them.

## Out of scope

Providers that the research file lists under "Entered by hand", and screens.

## Verification

- Each reader with a good answer, an empty account, a refused key and a broken answer. A list of the addresses it called.
- LiteLLM: a redirect to another host gets no key.
- Typecheck of `cli` and `sdk`.

## Deliverables

The code, the tests, a changeset, and `reports/15-balances-of-more-providers.md` with a table: provider, page, date, class, and what was documented, taken from another project or assumed.
