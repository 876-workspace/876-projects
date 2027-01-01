# Identity, terms and the present code

## Objective

Check the claims of two earlier proposals against the code on `main` at `7f5148f6c`, the installed tools and the providers' terms, on 2027-01-01.

## Questions

1. Who is signed in, and how can it be read without opening a token file?
2. What do the terms say?
3. What exists already, and why are the visible figures wrong?

## Findings

### Who is signed in

Run on a machine with the tools signed in. Only the names of the fields were printed.

| Tool, version | Command | Fields |
| --- | --- | --- |
| Claude Code 2.1.358 | `claude auth status --json` with `CLAUDE_CONFIG_DIR` | `loggedIn`, `email`, `orgId`, `orgName`, `subscriptionType`, `planTier`, `loginExpiresAt`, `authMethod`. Signed out: only `loggedIn: false` and folders |
| Codex 0.169.0 | app server `account/read` | `account.email`, `planType`, `workspaceName`, and `userId`. From the generated types; the machine was signed out |
| Grok 1.0.122 | `_x.ai/auth/info` on `grok agent stdio` | `email`, `firstName`, `teamId`, `principalType`, `principalId`, `organizationName` |
| Grok 1.0.122 | `_x.ai/billing` | `creditUsagePercent`, `currentPeriod`, `prepaidBalance.val`, `billingPeriodEnd`, `subscription_tier` |
| Antigravity 1.6.7 | `agy usage --json` | Model groups with `remaining_fraction` and `reset_time`. No email: the daemon finds it in the tool's own log |

### Terms

| Provider | What was read | Meaning here |
| --- | --- | --- |
| Google Antigravity | [Terms](https://antigravity.google/terms), item 6; staff on 2026-12-30 | Running the unmodified tool from another program is permitted. Using its tokens elsewhere and sharing between people is not. Older forum answers that said otherwise came before the change |
| Anthropic | [Legal page](https://code.claude.com/docs/en/legal-and-compliance) | Developers may not collect or store Claude.ai credentials or session tokens, or offer that sign-in. Running the person's own Claude Code is ordinary use. Anthropic has no statement about `/usage` from a script |
| Vercel | [Token Pass](https://vercel.com/docs/ai-gateway/token-pass) | A pass belongs to a team. All keys of a team share it |
| xAI | Could not be opened | Open |

### What exists already

Accounts (`Account`), folders on machines (`AccountInstance`), plans (`AiPlan`), subscriptions with price and renewal (`Subscription`, `SubscriptionHistory`), limits with history, one reader per account at a time (`AccountCollectionLease`), masked names with consent, about 300 provider logos with a generator, and a plan catalog checked on 2026-12-07 and 2026-12-08. The earlier proposals describe several of these as new.

### Why the figures are wrong

| Seen | Cause | How sure |
| --- | --- | --- |
| An account with a raw hash as its name | `accounts.ts`, `resolveAccountEntryRef`: the saved `providerAccountId` wins over the sign-in of the folder. A folder that is now signed in to another account reports under two references. `delivery.quota-windows.ts` then uses `account?.label ?? accountRef` | Ran: the hash is the reference of the account that is signed in now |
| The 5-hour limit resets in a year | `quota.ts`, `parseAbsoluteReset`: a date without a year that has just passed moves to the next year | Ran: a reading four minutes after the reset was stored with 2028 |
| Token Pass is named after DeepSeek | The label was typed by hand, and `providerKey` is `openai`, because the tool is Codex | Read in the configuration |
| The 5-hour window looks open while the month is used up | `gatewayUsageCard` judges each row alone | Read |
| OpenCode used up for 23 days | A provider error without a reset time never ends. `usageLimitStatus` says `old`, and the sheet still shows it | Read |
| `$0.0000` | `formatUsdAmount` uses four decimals below one dollar, and a test expects it | Read |
| An install points to an account that does not exist | `syncAccountsToApi` counts it as skipped and says nothing | Read, and present in a configuration |
| Antigravity at 0% | A real reading: the free accounts were not used this week | Ran |

## Recommendations

Repair the identity first. Every later phase depends on readings that belong to the right account.

## Limitations

Codex `account/read` was not seen with a signed-in account. Whether one Claude account with two organizations shares its limits was not tested.
