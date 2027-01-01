# Providers and how to read them

## Objective

Find, for each AI provider that people pay or get credit from, what it sells and the safest way to read what is left.

## Questions

1. What does it sell: subscription, prepaid balance, pay per use, or cloud credit?
2. Is there an address or command for what is left, and is it documented?
3. Which providers must be entered by hand?

## Sources

Read on 2027-01-01 unless another date is given: provider pages linked below, the research of 2026-12-25 in the branches of the three earlier plans, and the source and documents of [CodexBar](https://github.com/steipete/CodexBar) at `4fe80b9` (MIT, 120 providers). "Page" means that the provider's own page was read. "Third party" means that it comes from CodexBar or an article and must be checked on the provider's page on the day the reader is written.

## Findings

### Works today

| Provider | Sells | Source | Class |
| --- | --- | --- | --- |
| Claude | Free, Pro, Max, Ultra, Team | `claude -p /usage`; `claude auth status --json` for who is signed in | tool |
| Codex and ChatGPT | Free, Go, Plus, Pro, Business, extra credits | app server `account/rateLimits/read`, `account/read` | tool, official |
| Google Antigravity | Free, AI Pro, AI Ultra | `agy usage --json` ([staff, 2026-12-30](https://discuss.ai.google.dev/t/218380)) | official |
| Grok | SuperGrok and the X subscription | `grok agent stdio`, `_x.ai/billing`, `_x.ai/auth/info` | tool |
| Vercel Token Pass, $5 and $20 | Monthly allowance per team; $5 also has a 5-hour window of 20% | [`GET /v1/credits`](https://vercel.com/docs/ai-gateway/token-pass) | official |
| OpenRouter | Prepaid credit, free daily requests | [`/api/v1/key`, `/api/v1/credits`](https://openrouter.ai/docs/api/reference/limits) | official |

### Subscriptions to add

| Provider | Plans | Source | Class | Checked |
| --- | --- | --- | --- | --- |
| OpenCode Go | $10, Plus $40, Teams $20 a member | [`/inference/go/v1/usage`](https://opencode.ai/docs/go/) | official | Page |
| MiniMax M Plan | Go, Explore, Build, Scale; $22 to $200 by third parties | [`token_plan/remains_percent`](https://platform.minimax.io/docs/m-plan/usage-rules.md) | official | Page |
| GitHub Copilot, paid by a person | Free, Pro $10, Pro+ $39, Max $100 | [`ai_credit/usage`](https://docs.github.com/en/rest/billing/usage) | official | Page 2026-12-25 |
| Z.ai GLM Coding Plan | Lite, Pro, Max; 2,000, 12,000 and 28,000 credits in 5 hours; half price off-peak | `api.z.ai/api/monitor/usage/quota/limit` | unofficial | [Plan page](https://docs.z.ai/devpack/overview) |
| Kimi Code | Part of the Kimi membership; 5-hour window and a shared monthly total, no weekly limit | `api.kimi.com/coding/v1/usages` | unofficial | [Plan page](https://www.kimi.com/code/docs/en/kimi-code/membership.html) |
| Command Code | 5-hour, weekly, monthly | The address its own tool uses | unofficial | Third party |
| Amp | Credit and subscription | `amp usage` | tool | Third party |
| Muse Code (Meta) | Subscription | `muse usage --json`, version 1.4.13 or later | tool | Third party |
| Synthetic, Chutes, ZenMux, DevPass | Subscription windows | One address each with the person's key | official by their documents | Third party |

### Balances and spend of API accounts

| Provider | Balance | Spend | Key |
| --- | --- | --- | --- |
| Anthropic Console | No address. A [request](https://github.com/anthropics/claude-code/issues/47574) for one is open | [Usage and cost analytics](https://platform.claude.com/docs/en/manage-claude/usage-cost-analytics-api) | Administrator key; not for a personal Console account |
| OpenAI API | No documented address | Costs per day | Administrator key |
| xAI API | [Management API](https://docs.x.ai/docs/management-api) | The same | Management key and team |
| DeepSeek | [`/user/balance`](https://api-docs.deepseek.com/api/get-user-balance) | No | Normal key |
| Moonshot | `/v1/users/me/balance` | No | Normal key |
| Vercel AI Gateway | `/v1/credits` | `/v1/report` on paid plans | Normal key |
| Poe, Ollama Cloud, LiteLLM, SiliconFlow | One address each | Partly | Normal key. Third party |
| Hugging Face, Fireworks, DeepInfra | No | Month or 30 days | Normal key. Third party |

### Cloud credits

- **Microsoft Azure.** Azure sells no coding plan; Microsoft's coding plan is GitHub Copilot. A billing profile of a Microsoft Customer Agreement has [`credits/balanceSummary`](https://learn.microsoft.com/en-us/rest/api/consumption/credits/get) with the current and the estimated balance, and a list of credit lots with their end dates. Not confirmed for Microsoft for Startups.
- **Google Cloud.** No address for the remaining credit was found. The [billing export to BigQuery](https://docs.cloud.google.com/billing/docs/how-to/export-data-bigquery-tables/standard-usage) shows credit that was used, per line.
- **Gemini API.** No address for the prepaid balance was found.
- **AWS.** Cost Explorer shows credit that was used. It costs money per request. Left for later.

### Entered by hand

| Provider | Why |
| --- | --- |
| Devin, Pro $20, Max $200, Teams | The [consumption API](https://docs.devin.ai/api-reference/v3/consumption/organizations-consumption-daily.md) answers 403 on every plan but Enterprise |
| Kiro, Warp, Kilo, Factory Droid | Only another program's session or an undocumented address was found. Third party |
| Nous Portal (Hermes) | Needs the sign-in token of Hermes, which D01 forbids. Use a command of Hermes if one exists |
| Alibaba plans, Windsurf, Perplexity, Mistral subscription | Browser session only. Third party |
| NVIDIA | NVIDIA [removed the credit system](https://forums.developer.nvidia.com/t/request-more-4-000-credits-option-on-build-nvidia-com/344567) and does not publish the limits. It is listed as a provider without a balance |

### Not to add

- **OpenCode Black.** A [price tracker](https://www.usagepricing.com/blueprint/opencode) says that it stopped renewing in September 2026 and its pages went in October. No statement of OpenCode was found.
- **ClinePass.** An article says that it ends on 15 January 2027.
- **Cursor** as a provider of its own. It is now Grok Build. Our catalog already has its plans under that name, with the key `cursor`.

## Recommendations

Repair what is wrong today, then the report format, then identity and permissions, then more readers in the order of these tables. CodexBar may serve as a reference with its licence named. It must not be run as a whole, because many of its ways read cookies.

## Limitations

- Prices from third parties must be read on the provider's page before they enter the catalog.
- xAI's consumer terms could not be opened by a script (403). A person must read them before the release: see `runbook.md`.
- No new address was called with a key.
