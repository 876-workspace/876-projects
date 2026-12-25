# GLM, Kimi and GitHub Copilot

## Objective

GLM Coding Plan, Kimi Code and personal GitHub Copilot accounts show what is left. Unofficial sources are marked, and fail in a clear way.

## Scope

New readers `zai.ts`, `kimi.ts` and `github-copilot.ts` in `cli/src/daemon/ai-readers/`, with example answers in `cli/src/daemon/__fixtures__/usage/`. The mark "Unofficial" in the usage sheet and Fleet usage.

## Requirements

### 1. GLM Coding Plan, unofficial

`GET https://api.z.ai/api/monitor/usage/quota/limit`; for the region China, `https://open.bigmodel.cn` with the same path. Projects that read it send the key as `Authorization: Bearer <key>`; some send it without `Bearer`. Try `Bearer` first, and once without it when the answer says that sign-in failed.

The answer has `success`, `code` and `data` with `level` and a list `limits`:

| Entry | Limit |
| --- | --- |
| `type` `TOKENS_LIMIT` or `CREDIT_LIMIT`, `unit` 3, `number` 5 | `five_hour`, 300 minutes |
| The same types, `unit` 6, `number` 1 | `weekly`, 10080 minutes |
| `TIME_LIMIT` | `web_search`, `covers` feature |
| Any other pair of `unit` and `number` | Left out and named in the log |

- `percentage` is the used share. `nextResetTime` is in milliseconds. A reset in the past or 0 is left out.
- When both types describe one window, `CREDIT_LIMIT` wins.
- Send credits as `count` of `credits` only when the answer has both the used and the total number. Otherwise send the percentage.
- Errors come with HTTP 200 and `success: false`. Code 1001 is `key-refused`.
- `level` gives the plan: Lite, Pro or Max.

[tokscale](https://github.com/junhoyeo/tokscale/blob/main/crates/tokscale-cli/src/commands/usage/zai.rs) reads this address and has examples in its tests.

### 2. Kimi Code, unofficial

`GET https://api.kimi.com/coding/v1/usages`, international `https://api.kimi.ai/coding/v1/usages`, with `Authorization: Bearer <Kimi Code key>`.

Two shapes exist: counts in `usage` and `limits[]` with `limit`, `remaining`, `resetTime` and a `window` with its `duration`; and shares in `usages`, with a monthly total. Read [CodexBar's description](https://github.com/steipete/CodexBar/blob/main/docs/kimi.md) and [tokscale's reader](https://github.com/junhoyeo/tokscale/blob/main/crates/tokscale-cli/src/commands/usage/kimi.rs) for the fields.

- Windows come from the duration in the answer. Do not expect a weekly limit: Moonshot removed it for some plans.
- When both shapes describe one window, use the share.
- Only the person's Kimi Code key is used. The files of the Kimi command line tool are not opened.

### 3. GitHub Copilot

`GET https://api.github.com/users/{username}/settings/billing/ai_credit/usage` for the present month, with the headers that GitHub documents. It returns `usageItems` with `grossQuantity`, `discountQuantity`, `netQuantity`, `netAmount` and `unitType`.

- Limit `monthly`, `count` of `credits`: `used` is the sum of `grossQuantity` of the Copilot items. The total comes from the plan's `ai_credits` entry in the catalog. Without a known plan the total is null, and the ring does not count this account.
- Its period is the calendar month in UTC. Check on GitHub's page whether credits reset on the first day of the month or on the billing day, and follow the page.
- `netAmount` is money that was charged. Do not store it here; the plan "API spend in the usage ring" uses it.
- The person makes a token of the kind "fine-grained", with only the permission that GitHub's page names for this address. Name it in the text of `connect`. Do not use the token of `gh`, which can do far more.
- 403 and 404 are `no-plan` with the note: "A Copilot seat that your organization pays for cannot be read here."
- The internal address `copilot_internal/user` is not used.

### 4. Command Code, unofficial

The host is `https://api.commandcode.ai`, with the person's `user_…` key as `Authorization: Bearer <key>`. Its own command line tool uses `/alpha/billing/credits` and `/alpha/billing/subscriptions`. The fields are in CodexBar's [CommandCodeUsageFetcher.swift](https://github.com/steipete/CodexBar/blob/main/Sources/CodexBarCore/Providers/CommandCode/CommandCodeUsageFetcher.swift); [its description](https://github.com/steipete/CodexBar/blob/main/docs/command-code.md) explains them.

- Limits: `five_hour` and `weekly` as reported, and `monthly` as money in USD from the plan's allowance and what was used.
- Purchased credits that remain are a balance.
- Nobody here has a Command Code plan. Test it on answers made from that source, and say so in the report.
- The key comes from `accounts connect command-code`, or from the tool's own file under the rule in Phase 6.

### 5. Mark

An account whose reader is not official shows "Unofficial source" with the explanation: "This provider does not document how to read usage. The figure can stop working." The mark is data in the registry and travels with the account, not with each report.

## Constraints

As in Phase 2. An unofficial reader that gets three answers in a row that it does not understand waits a day before the next try.

## Out of scope

Cursor, Alibaba, and organization seats.

## Verification

- Each reader with a good answer of each known shape, a spent limit, a refused key, an unknown window, and a different document altogether.
- GLM: both ways to send the key; both types in one answer.
- Copilot: known and unknown plan, no items, several models.
- The waiting rule. Typecheck of `cli`, `sdk` and the web app.

## Deliverables

The code, the tests, a changeset, and `plans/more-usage-ring-subscriptions/reports/03-glm-kimi-and-github-copilot.md`. State for each reader which part of the answer was documented, taken from another project, or assumed.
