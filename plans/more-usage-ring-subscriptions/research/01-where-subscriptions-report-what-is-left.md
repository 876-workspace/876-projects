# Where subscriptions report what is left

## Objective

Find a safe and accurate source for each main coding subscription.

## Questions

1. Which provider documents an address for the remaining usage?
2. What does it need, and what does it answer?
3. Which subscriptions can only be read in ways that this product should not use?

## Findings

Read on 2026-12-25. "Answered" means that the address was called without a key and refused the request, so it exists. No call was made with a key.

| Subscription | Address | Documented | Answered |
| --- | --- | --- | --- |
| OpenCode Go | `GET https://opencode.ai/inference/go/v1/usage` | Yes | 401 |
| MiniMax M Plan | `GET https://api.minimax.io/backend/account/token_plan/remains_percent` | Yes | Not called |
| GitHub Copilot | `GET https://api.github.com/users/{username}/settings/billing/ai_credit/usage` | Yes | Not called |
| Vercel Token Pass | `GET https://ai-gateway.vercel.sh/v1/credits` | Yes | 401 |
| GLM Coding Plan | `GET https://api.z.ai/api/monitor/usage/quota/limit` | No | "Authentication parameter not received" |
| Kimi Code | `GET https://api.kimi.com/coding/v1/usages` | No | 401 |

What the plans include, from the providers' pages:

- **Vercel Token Pass**: 5 USD a month with a fixed five-hour window of 20% of the month. **Plus**: 20 USD, without a five-hour window. There is no 10 USD tier. See [Token Pass billing](https://vercel.com/docs/ai-gateway/token-pass/billing).
- **OpenCode Go**: 10 USD, Go Plus 40 USD, Go Teams 20 USD per member. Five hours are 20% of the month, a week is 50% and resets on Monday at 00:00 UTC. All paid models share one allowance. See [Go](https://opencode.ai/docs/go/).
- **GLM Coding Plan**: five-hour and weekly credits: Lite 2,000 and 10,000, Pro 12,000 and 60,000, Max 28,000 and 140,000. See the [overview](https://docs.z.ai/devpack/overview).
- **MiniMax M Plan**: Go, Explore and Build have five-hour and weekly limits. Scale has only a weekly one. See the [usage rules](https://platform.minimax.io/docs/m-plan/usage-rules.md).
- **Kimi Code**: a five-hour window and a monthly total. The weekly limit was removed for older plans. See [membership](https://www.kimi.com/code/docs/en/kimi-code/membership.html).

[CodexBar](https://github.com/steipete/CodexBar) and [tokscale](https://github.com/junhoyeo/tokscale), both MIT licensed, read the two undocumented addresses. Their code and documents describe the answers.

## Recommendations

Use documented addresses first. Mark GLM and Kimi as unofficial. Do not read cookies.

## Limitations

No answer was seen with a real key, except for Vercel. The first real answer of each provider can differ from its page.
