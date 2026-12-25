# Provider spend readers

## Objective

Projects reads the spend or balance that OpenAI, Anthropic, OpenRouter, DeepSeek, Vercel and GitHub report.

## Scope

`cli/src/daemon/ai-readers/`: new `openai-api.ts`, `anthropic-api.ts`, `deepseek.ts`; more in `openrouter.ts`, `vercel.ts`, `github-copilot.ts`. Read D04 and the research file.

An OpenAI or Anthropic API account is a different account from a ChatGPT or Claude subscription. The provider is the same, and the account's kind is `api`.

## Requirements

### 1. OpenAI

`GET https://api.openai.com/v1/organization/costs?start_time=<unix>&bucket_width=1d&limit=35`, from the first day of the previous month. Follow `next_page` until `has_more` is false, with the same filters.

- Add up `results[].amount.value` per bucket. The value is a JSON number: read its text from the answer before it becomes a float, or round to 12 places and say so in the report.
- `currency` becomes upper case. An empty `results` is a day with 0. A missing bucket is no value.
- With `--project <id>` in `connect`, add `project_ids`. The account's name then says that it covers one project.
- 401 is `key-refused`. 403 is `key-refused` with the note that a normal key cannot read costs.

### 2. Anthropic

`GET https://api.anthropic.com/v1/organizations/analytics/cost` with `starting_at`, `time_bucket_width=1d`, `order_by=time`, and the headers `anthropic-version`, `anthropic-beta: analytics-usage-cost-2026-08-24` and `x-api-key`. Follow `next_page`.

- `cost.amount` is text in **cents**. Divide by 100 by moving the decimal point.
- It is the cost before credits, so an account that uses granted credits shows spend that was not charged. Say so in the account's note.
- Days without cost have no row. Every past day up to `data_refreshed_at` without a row is 0.
- `data_refreshed_at` becomes `refreshedAt`. A day is final when it ended before that time by the margin that the page names; if it names none, use 24 hours.
- Before the request, `connect` says: "A personal Claude Console account cannot make this key. Without it, Projects estimates your spend."

### 3. OpenRouter

`usage_monthly` from `/api/v1/key` is the month of this key, in UTC. Send it as `spend.month`. `byok_usage_monthly` is what the person's own provider keys used and is not money paid to OpenRouter, so leave it out. The balance stays `total_credits` − `total_usage`, when the key may read it.

When several keys of one OpenRouter account are connected, the balance belongs to the account and appears once.

### 4. DeepSeek

`GET https://api.deepseek.com/user/balance`: one balance `credits` per currency from `total_balance`. No spend: it comes from captured usage. `is_available: false` makes no limit. It is shown as "No credit left".

### 5. Vercel AI Gateway

- `GET https://ai-gateway.vercel.sh/v1/report?start_date&end_date&group_by=day`. Read the page for the field of the cost. When the plan does not allow the report, remember it for a day, and use captured usage without showing an error.
- Usage paid by a Token Pass is not spend. Find out from the page whether the report includes it, and leave it out if it can be told apart. If not, use the report only for accounts without a pass.

### 6. GitHub Copilot

Send the sum of `netAmount` of the present month as `spend.month` in USD. The plan's price is not in it.

### 7. All

- Costs change slowly: read them once an hour, and after midnight UTC the last three days again. Balances follow the normal interval. Limits and costs of one account can have different times; keep a time for each.
- One failed address does not discard the other answers of the reader. The account has the reason of the failed part.
- A test per reader lists the addresses it called. Nothing else may be called with an administrator key.

## Out of scope

Google, Azure, Amazon and xAI billing.

## Verification

- Each reader with the documented answer, two pages, a day without cost, a missing day, a refused key, and a plan without the report.
- Exact amounts: Anthropic `"12345.678901"` cents is 123.45678901 USD; three OpenAI values whose float sum has an error.
- Typecheck of `cli` and `sdk`.

## Deliverables

The code, the tests, a changeset, and `plans/api-spend-in-usage-ring/reports/02-provider-spend-readers.md`.
