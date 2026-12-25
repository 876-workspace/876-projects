# Accounts that the ring counts

## Objective

Each person decides which accounts their ring counts, and a long list of accounts stays easy to read.

## Scope

- `sdk/src/preferences/catalog.ts`: a new preference
- `sdk/src/usage-summary.ts`, and the API that returns the summary
- `src/features/usage/`: `usage-sheet-body.tsx`, `usage-account-row.tsx`, `usage-account-card.tsx`, `usage-ring.tsx`, `usage-visibility.ts`

Read D03 and `.agents/rules/frontend/index.md` first.

## UI specification

### Overview

The sheet keeps its layout. Each account gets a menu with three choices, and the list gets two groups.

### Layout

| Group | Holds |
| --- | --- |
| In your ring | Accounts that count, the fullest first, as today |
| Other accounts | "In the list", closed by default when there are more than three, with a line such as "4 accounts, all ready" |

Hidden accounts are not in the sheet. At its end: "2 hidden", which opens them for changing the choice.

### Interactions

- The account's menu: "In the ring", "In the list", "Hidden". The change shows at once and is undone with a message when saving fails.
- The same choice is on the account's card in Fleet usage.
- When an account in the list is used up, its group's line says so: "1 used up". The ring does not change.

### States

| State | Shown |
| --- | --- |
| No account in the ring | An empty ring. The sheet says "No account counts in your ring" and offers the list |
| One account in the ring | As today |
| An account in the ring without a reading | It is named; the ring uses the others |
| Existing person after this change | Once, at the top of the sheet: "Your ring now counts your own accounts. Shared accounts are below." It can be closed |

### Responsive

On a phone the menu opens in the existing action sheet.

### Accessibility

The ring's label names the account and limit it shows, and how many accounts it counts. The menu can be used with the keyboard, and the change is announced.

## Requirements

- Preference `usage.ring.accounts`, scope person: a record from account reference to `ring`, `list` or `hidden`. At most 200 entries. Only differences from the default are stored, and entries of removed accounts are dropped when it is saved.
- The defaults follow D03. An account that nobody owns counts as shared.
- The server applies the choice in the summary, so that the ring, the sheet and other screens agree. Each account in the answer has `placement`.
- The choice does not change Fleet pages, launch advice, notices or what agents see.
- A choice for an account that the person may not see is refused.
- The page makes no additional request when it loads.

## Out of scope

Sorting by hand, and several rings.

## Verification

- Tests of the summary: defaults for owned, shared and unowned accounts; each choice; none in the ring; a hidden account that is used up.
- API: a foreign private account; more than 200 entries.
- One component test: a failed save restores the choice.
- Existing ring and sheet tests. Screenshots at 390 and 1440 pixels, light and dark, if you can run the app.
- Typecheck and lint.

## Deliverables

The code, the tests, a changeset, and `plans/more-usage-ring-subscriptions/reports/04-accounts-that-the-ring-counts.md`.
