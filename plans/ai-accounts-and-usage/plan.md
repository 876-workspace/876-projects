# AI accounts and usage

Project: PROJ
Issue: PROJ-1756
Goal: AI accounts and usage

## Summary

A person sees every AI subscription, balance and credit they have, what is left of each, which email stands behind each tool folder, and which one works now. Adding a provider with a simple address is one registry entry, one short reader and one recorded answer. Anything that cannot be read can be added by hand. Nothing is collected before the person chose what may be.

The first two phases repair faults that people see today: readings under the wrong account, a nameless account, Token Pass under the name of a model, and resets a year away.

## What exists

Checked on 2027-01-01 at `7f5148f6c`. Details are in `research/02-identity-terms-and-present-code.md`.

| Part | State | This plan |
| --- | --- | --- |
| Accounts, folders on machines, plans, subscriptions with price and renewal, history of limits | Exists | Used. New tables only for spend, balances, sign-ins and stopped readers |
| Readers for Claude, Codex, Antigravity, Grok, Vercel, OpenRouter | One function with a branch for each | One reader each, one contract (Phases 3 to 7) |
| Provider facts | In six lists | One registry (Phase 8) |
| Plan catalog, checked 2026-12-07 | Exists | Extended, with the age of each check |
| Provider logos, about 300 | Exist | Four to add |
| Consent | Two switches that nobody is asked about | Four levels and a page (Phase 9) |
| Email | Masked before it leaves the machine, and off | Full for the owner only (Phase 10) |
| Ring | Fullest limit of all accounts | Follows the account in use (Phase 20) |
| Three plans of 2026-12-25 | Never started | Taken in here ([D22](decisions/D22-place-of-the-three-earlier-plans.md)) |

## Corrections to the two proposals this plan came from

| Proposal said | Found | Result |
| --- | --- | --- |
| Stop all reading and launching of Antigravity | Google changed its terms on 1 December 2026 and now names both as permitted. Staff confirmed it on 30 December | It stays ([D02](decisions/D02-antigravity-stays-readable-and-launchable.md)) |
| The repository is frozen, and the catalog of Console is the base | `876-projects` is the source and has its own catalog | Work happens here |
| Read API keys on the server | Keys would leave the person's machine | They stay there ([D03](decisions/D03-keys-stay-on-the-persons-machine.md)) |
| Claude usage from the status line only | `claude -p /usage` works without a model turn and is in use | It stays the source |
| Cookies, or a copied sign-in, for Devin, Kiro and the Console balance | Against the rules here and often against terms | Entered by hand |
| Name Token Pass by a rule | The name was typed by hand, and the provider came from the tool | Phase 2 |

## Decisions

Sources and terms:
- [Sources that a reader may use](decisions/D01-sources-that-a-reader-may-use.md)
- [Antigravity stays readable and launchable](decisions/D02-antigravity-stays-readable-and-launchable.md)
- [Keys stay on the person's machine](decisions/D03-keys-stay-on-the-persons-machine.md)
- [Administrator keys](decisions/D18-administrator-keys.md)
- [Choice of account is not made to get around a limit](decisions/D21-choice-of-account-is-not-made-to-get-around-a-limit.md)

Accounts and privacy:
- [The sign-in decides which account it is](decisions/D04-the-sign-in-decides-which-account-it-is.md)
- [Four permission levels](decisions/D05-four-permission-levels.md)
- [Who sees an email address](decisions/D06-who-sees-an-email-address.md)
- [Provider, tool, plan and account are separate](decisions/D13-provider-tool-plan-and-account-are-separate.md)
- [The provider registry is data](decisions/D19-provider-registry-is-data.md)
- [Tools without a subscription are not accounts](decisions/D20-tools-without-a-subscription-are-not-accounts.md)

Readings:
- [Usage readings travel in the heartbeat](decisions/D08-usage-readings-travel-in-the-heartbeat.md)
- [Shape of a limit](decisions/D09-shape-of-a-limit.md)
- [Reports carry facts and not conclusions](decisions/D10-reports-carry-facts-and-not-conclusions.md)
- [Expected limits come from the plan catalog](decisions/D11-expected-limits-come-from-the-plan-catalog.md)
- [Reasons for a failed read](decisions/D12-reasons-for-a-failed-read.md)
- [Plans that sell usage in their own units](decisions/D14-plans-that-sell-usage-in-their-own-units.md)

Ring and money:
- [What the ring shows](decisions/D07-what-the-ring-shows.md)
- [Reported spend replaces estimated spend](decisions/D15-reported-spend-replaces-estimated-spend.md)
- [What the ring shows for an API account](decisions/D16-what-the-ring-shows-for-an-api-account.md)
- [A spend limit belongs to an account and only warns](decisions/D17-a-spend-limit-belongs-to-an-account-and-only-warns.md)

Work:
- [Place of the three earlier plans](decisions/D22-place-of-the-three-earlier-plans.md)

## Phases

| Phase | Name | Issues | Brief | Size | Needs |
| --- | --- | --- | --- | --- | --- |
| 1 | Accounts after a change of sign-in | PROJ-1757, PROJ-1758, PROJ-1759 | briefs/01-accounts-after-a-change-of-sign-in.md | Medium | |
| 2 | Token Pass, tools and unknown accounts in the usage sheet | PROJ-1760, PROJ-1761, PROJ-1762, PROJ-1763, PROJ-1764 | briefs/02-token-pass-tools-and-unknown-accounts-in-the-sheet.md | Medium | |
| 3 | Report contract | PROJ-1331, PROJ-1526, PROJ-1765 | briefs/03-report-contract.md | Medium | |
| 4 | Storage and heartbeat | PROJ-1332, PROJ-1333 | briefs/04-storage-and-heartbeat.md | Large | 3 |
| 5 | Provider readers | PROJ-1334 | briefs/05-provider-readers.md | Large | 1, 4 |
| 6 | Screens, launches and agents | PROJ-1480, PROJ-1747, PROJ-1518 | briefs/06-screens-launches-and-agents.md | Large | 2, 5 |
| 7 | Command output | PROJ-1336, PROJ-1471 | briefs/07-command-output.md | Small | 6 |
| 8 | Provider registry and plan catalog | PROJ-1766, PROJ-1767, PROJ-1768, PROJ-1340, PROJ-1370 | briefs/08-provider-registry-and-plan-catalog.md | Large | |
| 9 | Permission levels and the page of what is read | PROJ-1769, PROJ-1770 | briefs/09-permission-levels-and-what-is-read.md | Large | 1, 8 |
| 10 | Account identity and sign-in history | PROJ-1771, PROJ-1772, PROJ-1773, PROJ-1774 | briefs/10-account-identity-and-sign-in-history.md | Large | 5, 9 |
| 11 | Connected and manual accounts | PROJ-1339, PROJ-1374, PROJ-1775, PROJ-1776 | briefs/11-connected-and-manual-accounts.md | Large | 5, 8, 9 |
| 12 | Automatic detection of AI tools | PROJ-1375 | briefs/12-automatic-detection-of-ai-tools.md | Medium | 10, 11 |
| 13 | OpenCode Go and MiniMax | PROJ-1341, PROJ-1343 | briefs/13-opencode-go-and-minimax.md | Small | 11 |
| 14 | GLM, Kimi, GitHub Copilot and Command Code | PROJ-1342, PROJ-1344, PROJ-1373 | briefs/14-glm-kimi-copilot-and-command-code.md | Medium | 11 |
| 15 | Balances of more providers | PROJ-1777 | briefs/15-balances-of-more-providers.md | Large | 11 |
| 16 | Spend in the report and in storage | PROJ-1348 | briefs/16-spend-in-the-report-and-in-storage.md | Medium | 6 |
| 17 | Provider spend readers | PROJ-1349 | briefs/17-provider-spend-readers.md | Medium | 11, 16 |
| 18 | Azure and Google Cloud credit | PROJ-1778, PROJ-1779 | briefs/18-azure-and-google-cloud-credit.md | Medium | 11, 16 |
| 19 | Spend limit of an account | PROJ-1350 | briefs/19-spend-limit-of-an-account.md | Small | 16 |
| 20 | Usage ring and sheet | PROJ-1780, PROJ-1345, PROJ-1351 | briefs/20-usage-ring-and-sheet.md | Large | 6, 10, 16 |
| 21 | AI accounts page | PROJ-1781, PROJ-1782 | briefs/21-ai-accounts-page.md | Large | 10, 11, 20 |
| 22 | Notices about AI accounts | PROJ-1783 | briefs/22-notices-about-ai-accounts.md | Medium | 10, 19, 20 |
| 23 | Worth of a subscription | PROJ-1784 | briefs/23-worth-of-a-subscription.md | Medium | 21 |
| 24 | Health and control of the readers | PROJ-1785, PROJ-1786 | briefs/24-health-and-control-of-the-readers.md | Medium | 5, 8 |
| 25 | Guides for AI accounts | PROJ-1337, PROJ-1346, PROJ-1352 | briefs/25-guides-for-ai-accounts.md | Small | Release |

PROJ-1343 covers Kimi as well, so it closes after Phase 14. Claude Duet writes Phases 1 to 24. The orchestrator writes Phase 25.

## Later

| Work | Issue | Why not now |
| --- | --- | --- |
| State of a provider beside its accounts | PROJ-1787 | Useful after the readers are steady |
| Devin on the Enterprise plan | PROJ-1788 | Nobody here can test it |
| Copilot seats paid by an organization | PROJ-1789 | Needs an administrator's key |
| Amazon Web Services credit | PROJ-1790 | Each read costs money |
| Machines in the usage sheet | PROJ-944 | Belongs to the work on the fleet |
| Accuracy check against each provider, conflicts between readers | PROJ-1048, PROJ-1051 | Stay in their Goal and use the new contract |

## Risks

- **Readings move to another shape in Phases 4 to 6.** Phase 6 compares the output before and after. Phase 4 keeps the old address working until Phase 5 removes it.
- **References change in Phase 10.** One transaction moves everything, and sending it twice changes nothing. A backup comes first.
- **Two plans draw the same screens.** `console-look-changes` changes lists and the sidebar. This plan changes only what stands in the usage screens.
- **Many providers cannot be tested here.** Each reader says which part of its answer was documented, taken from another project or assumed. The switch of Phase 24 stops one that is wrong.
- **Terms change.** Each entry has the date on which its terms were read.
- **xAI's consumer terms were not read.** A person reads them before the release.
- **Launches already prefer an account with room.** That is fine for one person today. It needs its own decision before other organizations use it ([D21](decisions/D21-choice-of-account-is-not-made-to-get-around-a-limit.md)).

## Verification

- Each phase runs the checks of its Brief.
- Before the release, on the integration branch: the full typecheck, lint, the web and API tests and the delivery database tests.
- After the release, on each machine: every folder shows the address that the tool itself reports; no raw reference on any screen; a folder that is signed in to another account moves within ten minutes; the ring follows a running agent; a second person sees no address and no amount.
- One real account is compared with the provider's own page for each of: Claude, Codex, Grok, Token Pass and, if there is one, OpenCode Go.
