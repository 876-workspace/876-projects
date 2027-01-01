# AI accounts page

## Objective

A person finds any of their AI accounts by folder, email or provider, and sees everything that is known about it in one place.

## Scope

- `src/app/(app)/fleet/usage` and `src/features/fleet/usage-page.tsx`, `account-card.tsx`; a new page for one account
- The accounts routes: search, export, delete

Read D04, D05, D06, D10, `.agents/rules/app-layout.md` and `ui-design.md`. Phases 10 and 20 come first.

## UI specification

### List

"AI accounts" replaces "Fleet usage" in the menu. The old address leads to it. Three views:

| View | Rows |
| --- | --- |
| Accounts | Logo, name, email, plan, folders ("claude2 on 2 machines"), state, fullest limit, renewal |
| Spend and credit | Accounts with money: this month, limit, balance, credit and its end. One total per currency for spend only |
| Providers | Every provider of the registry: what it sells, what Projects can read, class of the source, "Connect" or "Add by hand", or the reason it cannot be read |

Filters: provider, state, owner when there are several, and machine. Use the list, filters and phone rows that other pages use. Search looks at folder names, account names, provider, plan and the owner's own addresses; the server compares those, so that a full address does not reach another person.

### One account

1. Name, provider, plan and state, with what to do when something is wrong.
2. Limits with their resets, and the history that exists today.
3. Who: email with "Show", organization, when the sign-in ends.
4. Where: folders and machines, "In use by" with links to the running agents, and the history of sign-ins.
5. Money: price, renewal, spend, balance, credit, for those who may see it.
6. Reading: source with its class, last good read, last problem with the next step, and "Read now" within the waiting times.
7. Settings: name, placement in the ring, who may see it, permission level, keep-alive, spend limit.
8. "Export data" and "Delete account".

### Export and delete

- Export gives the owner one JSON file: account, limits, history, sign-ins, subscriptions, spend. Amounts as decimal text, times in UTC. It is written to the audit log that exists, without the content.
- Delete removes the account, its limits, history, sign-ins, address and key file at the next contact with the machine. Executions keep their tokens and amounts with "Deleted account". It asks for the name. An account whose folder is still there would come back: say so, and offer "Stop reading it" as the other choice.
- Accounts without a folder that are older than 30 days are listed under "Not in use", with "Delete" for each and for all.

## Requirements

- Rights are checked at the API: the owner sees and does everything; a shared account shows its limits only; administrators can remove an account of someone who left, without seeing its address.
- The list loads in one request with at most six queries, for 100 accounts.
- Times in the time zone of the person who looks.

## Out of scope

What a subscription is worth (Phase 23).

## Verification

- API: owner, member, administrator, other tenant; search by an address of someone else finds nothing; export; delete with a running agent.
- Count the queries with 100 accounts.
- Pictures of the three views and one account: with data, empty, one problem, and fifteen folders.
- Typecheck and lint.

## Deliverables

The code, the tests, a changeset, and `reports/21-ai-accounts-page.md`.
