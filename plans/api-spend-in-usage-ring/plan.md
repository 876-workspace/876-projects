# API spend in the usage ring

Project: PROJ
Issue: PROJ-1347
Goal: API spend in the usage ring

## Summary

People who pay API prices see this month's spend, their balance and their own monthly limit in the usage ring, beside subscriptions. The amount comes from the provider where it offers one. Where it does not, Projects uses the cash estimate of the usage it captured, and says so.

## What it builds on

| From | Used for |
| --- | --- |
| "AI usage and cost accounting", Phases 6 and 8 | Cash per account and day, and how a request was paid |
| "One usage report format", all code phases | Account reports, readers, exact amounts |
| "More subscriptions in the usage ring", Phases 1 and 4 | `accounts connect`, and which accounts count |

## What each provider offers

Read on 2026-12-25. The research file has the links.

| Provider | Spend | Balance | Key it needs |
| --- | --- | --- | --- |
| OpenAI | Per day | No | Administrator key of the organization |
| Anthropic | Per day, in cents | No | Administrator key. A personal Console account cannot make one |
| OpenRouter | Day, week and month of the key | Yes | The normal key. An organization's credits need a management key |
| DeepSeek | No | Yes | The normal key |
| Vercel AI Gateway | Per day, on paid Pro and Enterprise plans | Yes | The normal key |
| GitHub Copilot | Charged amount of the month | No | Token with the billing permission |
| Others | Estimate from captured usage | No | None |

## Decisions

- [Reported spend replaces estimated spend](decisions/D01-reported-spend-replaces-estimated-spend.md)
- [What the ring shows for an API account](decisions/D02-what-the-ring-shows-for-an-api-account.md)
- [A spend limit belongs to an account and only warns](decisions/D03-a-spend-limit-belongs-to-an-account-and-only-warns.md)
- [Administrator keys](decisions/D04-administrator-keys.md)

## Phases

| Phase | Name | Issues | Brief |
| --- | --- | --- | --- |
| 1 | Spend in the report and in storage | PROJ-1348 | briefs/01-spend-in-the-report-and-in-storage.md |
| 2 | Provider spend readers | PROJ-1349 | briefs/02-provider-spend-readers.md |
| 3 | Spend limit of an account | PROJ-1350 | briefs/03-spend-limit-of-an-account.md |
| 4 | API accounts in the ring and sheet | PROJ-1351 | briefs/04-api-accounts-in-the-ring-and-sheet.md |
| 5 | Guide for tracking API spend | PROJ-1352 | briefs/05-guide-for-tracking-api-spend.md |

Each phase needs the one before it. Claude Duet writes Phases 1 to 4. The orchestrator writes Phase 5.

## Risks

- **Administrator keys can do more than read costs.** They stay on one machine, and the guide shows the narrowest key that a provider allows.
- **Providers report late.** Today's spend is often incomplete. The screen shows the time of the figure.
- **No API account is available for a test here** apart from Vercel. The others are tested on the providers' documented answers.
- **Money is private.** Every new field passes the rule about who sees money.

## Verification

- Each phase runs the test files its Brief names and the typecheck of the packages it touches.
- After the release: compare one Vercel account with its dashboard, and one estimated account with its captured usage.
