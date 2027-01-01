# Notices about AI accounts

## Objective

People hear about a limit, an ended sign-in, a renewal or an expiring credit in time, once, and only for accounts that matter to them.

## Scope

- The notification module that exists: find how Inbox items and push messages are made and how preferences are kept (`notification-preference.prisma`)
- A check that runs after new readings and once an hour

Read D05, D06, D07 and D17. Phase 10 comes first.

## Requirements

| Notice | When | Starts |
| --- | --- | --- |
| Nearly used up | The account in use passes 80%, or will run out before its reset at the present pace | On |
| Ready again | An account that stopped an agent of this person can work again | On |
| Sign-in needed | An account was signed out, or its sign-in ends within 3 days | On |
| Renewal | 3 days before a plan renews, with its price | On |
| Credit ends | 7 days and 1 day before credit or a trial ends, with the amount left | On |
| Low balance | Below the amount the person set; no amount, no notice | On |
| Spend limit | 80% and 100%, from Phase 19 | On |
| Reading has stopped | No good reading for 24 hours while the tool is in use | Off |

- Only the owner gets a notice. Hidden accounts give none.
- Each notice is sent once per account, kind and period: a limit once per window, a renewal once per date. The key is stored, so that two machines or a second run send nothing twice.
- Several within ten minutes become one: "3 accounts are ready again".
- The text names the account by its folder or name and never by its address: "claude2 is at 80% of its 5-hour limit. Resets at 14:00."
- It links to the account. Each kind can be turned off where the other notices are.
- An old reading never makes a notice. Neither does the first reading of a new account.
- Notices inform. They start, stop and refuse nothing.

## Out of scope

Email messages, and messages to agents.

## Verification

- Each kind at its border, twice, from two machines, after its reset, and for someone who is not the owner.
- A clock that jumps over a renewal sends one notice, not several.
- Typecheck and lint.

## Deliverables

The code, the migration, the tests, a changeset, and `reports/22-notices-about-ai-accounts.md`.
