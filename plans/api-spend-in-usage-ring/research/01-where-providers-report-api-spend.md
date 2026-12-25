# Where providers report API spend

## Objective

Find the most exact source of money spent for each API provider.

## Questions

1. Is there an address for spend or balance, and which key does it need?
2. In which unit and time zone is the amount?
3. What is missing from it?

## Findings

Read on 2026-12-25. No call was made with a key.

- **OpenAI**: `GET /v1/organization/costs` with an administrator key, in daily buckets (`bucket_width=1d`), grouped by project, line item or key. `amount.value` is a number and `amount.currency` is lower case, such as `usd`. An empty `results` list is a day without cost, and a missing bucket is a gap. See the [costs reference](https://developers.openai.com/api/reference/resources/organization/subresources/audit_logs/methods/get_costs) and [example](https://developers.openai.com/cookbook/examples/completions_usage_api).
- **Anthropic**: `GET /v1/organizations/analytics/cost` with the header `anthropic-beta: analytics-usage-cost-2026-08-24`. `amount` is the cost after discounts and before credits, as decimal text **in cents**. `list_amount` is the cost at list price. The answer has `data_refreshed_at`. Days without cost have no row. The older `cost_report` is called legacy. A personal Console account cannot make an administrator key. See the [usage and cost page](https://platform.claude.com/docs/en/manage-claude/usage-cost-analytics-api).
- **OpenRouter**: `GET /api/v1/key` has `usage_daily`, `usage_weekly`, `usage_monthly`, the same for the person's own provider keys (`byok_usage_*`), `limit` and `limit_remaining`. `GET /api/v1/credits` has `total_credits` and `total_usage`. See [credits](https://openrouter.ai/docs/api/api-reference/credits/get-remaining-credits).
- **DeepSeek**: `GET https://api.deepseek.com/user/balance` returns `total_balance`, `granted_balance` and `topped_up_balance` per currency. Spend is only on its website.
- **Vercel AI Gateway**: `GET /v1/report` gives costs per day on paid Pro and Enterprise plans, and `GET /v1/credits` the balance and the total used. See [custom reporting](https://vercel.com/docs/ai-gateway/capabilities/custom-reporting).
- **GitHub Copilot**: `netAmount` in the [AI credit report](https://docs.github.com/en/rest/billing/usage) is what was charged.
- [CodexBar](https://github.com/steipete/CodexBar) and [codeburn](https://github.com/getagentseal/codeburn), both MIT, read the same addresses. codeburn keeps gateway totals out of its sum, because local sessions already hold the same requests.

## Recommendations

- Prefer the provider's figure per account and day, and never add captured usage to it.
- Convert Anthropic's cents exactly.
- Show how old the figure is.

## Limitations

How late each provider reports was not measured. DeepSeek's spend cannot be worked out from its balance when money is added in between.
