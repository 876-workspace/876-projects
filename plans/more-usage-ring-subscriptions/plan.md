# More subscriptions in the usage ring

Project: PROJ
Issue: PROJ-1338
Goal: More AI subscriptions in the usage ring

## Summary

Anyone in an organization can connect the AI subscriptions they pay for and see what is left of each in their usage ring. This plan adds OpenCode Go, GLM Coding Plan, Kimi Code, MiniMax M Plan, GitHub Copilot and Command Code to the five that work today. It also finds supported tools by itself, so that most people do not have to connect anything by hand, and lets each person choose which accounts their ring counts. It is made for every user and not for the accounts of one organization: people have other tools, trials and promotions, and these change often.

It builds on the plan "One usage report format": each new subscription is one reader, one plan entry and one recorded answer.

## Support after this plan

| Subscription | State | Source of the figures |
| --- | --- | --- |
| Claude | Works today | Claude Code's own usage command |
| Codex, all ChatGPT plans | Works today | Codex's own rate limits |
| Google Antigravity | Works today | `agy` usage |
| Grok | Works today | Grok's own billing answer |
| Vercel Token Pass | Works today | `GET /v1/credits` |
| Vercel Token Pass Plus | Plan entry added | The same address. It has no five-hour window |
| OpenCode Go, Go Plus and Go Teams | Added | [Documented address](https://opencode.ai/docs/go/) |
| MiniMax M Plan | Added | [Documented address](https://platform.minimax.io/docs/m-plan/usage-rules.md) |
| GitHub Copilot, bought by a person | Added | [Documented billing report](https://docs.github.com/en/rest/billing/usage) |
| GLM Coding Plan | Added, marked unofficial | An address that Z.ai does not document |
| Kimi Code | Added, marked unofficial | An address that Moonshot does not document |
| Command Code | Added, marked unofficial | The address that its own command line tool uses |
| OpenRouter key limits | Works today | [Documented address](https://openrouter.ai/docs/api/reference/limits) |

Not added, because the figures can only be read with browser cookies or another program's saved session: Cursor, Alibaba Coding Plan, Windsurf, Kiro and Amp. Copilot seats that an organization pays for need an administrator's key and are left out too.

## Decisions

- [Sources that a reader may use](decisions/D01-sources-that-a-reader-may-use.md)
- [Keys stay on the person's machine](decisions/D02-keys-stay-on-the-persons-machine.md)
- [Accounts that the ring counts](decisions/D03-accounts-that-the-ring-counts.md)
- [Plans that sell usage in their own units](decisions/D04-plans-that-sell-usage-in-their-own-units.md)

## Phases

| Phase | Name | Issues | Brief |
| --- | --- | --- | --- |
| 1 | Connect an account, and missing plans | PROJ-1339, PROJ-1340, PROJ-1374 | briefs/01-connect-an-account-and-missing-plans.md |
| 2 | OpenCode Go and MiniMax | PROJ-1341, PROJ-1343 | briefs/02-opencode-go-and-minimax.md |
| 3 | GLM, Kimi and GitHub Copilot | PROJ-1342, PROJ-1343, PROJ-1344, PROJ-1373 | briefs/03-glm-kimi-and-github-copilot.md |
| 4 | Accounts that the ring counts | PROJ-1345 | briefs/04-accounts-that-the-ring-counts.md |
| 5 | Guide for connecting subscriptions | PROJ-1346 | briefs/05-guide-for-connecting-subscriptions.md |
| 6 | Automatic detection of AI tools | PROJ-1375 | briefs/06-automatic-detection-of-ai-tools.md |

Phase 1 needs the whole plan "One usage report format". Phases 2, 3, 4 and 6 need Phase 1. Claude Duet writes Phases 1, 6, 2, 3 and 4, in this order. Phase 6 was added later, so its number does not show its place. The orchestrator writes Phase 5.

## Risks

- **Two sources are not documented.** GLM and Kimi can change without notice. Their readers show "Unexpected answer" and never a guess.
- **Most plans cannot be tested here.** The orchestrator checks OpenCode Go and Token Pass with real accounts. The others are tested on recorded or documented answers, and the guide says so.
- **More accounts make the ring red more often.** Phase 4 lets each person choose.

## Verification

- Each phase runs the test files its Brief names and the typecheck of the packages it touches.
- After the release: connect one OpenCode Go account, and compare its three limits with the OpenCode Console.
