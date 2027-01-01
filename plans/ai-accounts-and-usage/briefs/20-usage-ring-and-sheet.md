# Usage ring and sheet

## Objective

The ring answers "can I go on?", and the sheet shows at a glance what is in use, what is ready, what is out until when, and what money is left.

## Scope

- `sdk/src/usage-summary.ts` and the route that returns it
- `sdk/src/preferences/catalog.ts`: two preferences
- `src/features/usage/`; the account card in `src/features/fleet/`; `cli/src/daemon/usage-command.ts`; `mcp/src/usage-tools.ts`

Read D06, D07, D10, D14, D16, D20, `.agents/rules/frontend/index.md` and its row for UI design. Phases 2, 6 and 16 come first.

## UI specification

### Ring

Size, place, line and logo stay as they are. The number follows D07. New is a dot at the top right, 6 pixels, in the warning colour, when another account in the ring is used up, signed out or not read for an hour. It has no number.

| Situation | Ring |
| --- | --- |
| An account is pinned, in use or can work | Its fullest share, as D07 orders them |
| No account has a share, but there is spend | The amount without an arc: "$42", "$1.2k", in the neutral colour |
| No account counts | An empty ring, and the sheet says why |

### Sheet

```text
Usage                                            [refresh] [about]

claude2 reaches its 5-hour limit in about 40 minutes.

In use
  [logo] claude2              Claude Pro
         5-hour  [=======>   ]  70%   resets 12:40
         Weekly  [====>      ]  41%   resets Thu

Ready
  [logo] claude               Claude Pro           33%
  [logo] Grok 2               SuperGrok            75%

Out
  [logo] claude3              Claude Pro     until 12:33
  [logo] Token Pass           No credit      until 19 Jan

Needs you
  [logo] claude5              Signed out               >

Money
  [logo] DeepSeek             Balance              $4.10
  [logo] OpenAI API           December        $31.50 of $50

Tools
  [logo] OpenCode             No published limit

2 other accounts · 1 hidden                  All accounts
Read 2 minutes ago
```

- An account is in one group only, the first that fits: Needs you, In use, Ready, Out, Money, Tools. Empty groups are not drawn. "In use" opens in full, up to two accounts; a third becomes a row.
- "In use" means that a running agent of this person is bound to the account (`ExecutionRuntimeBinding`). Load it with at most one more query, and only for this person's agents.
- A row says one thing at its end: a share, a time, an amount or a state. It opens in place to all limits, as today.
- Below the plan name, the owner sees the masked address when two accounts of a provider have no different name. Never in the picture for others.
- "Other accounts" are those placed in the list. They open in place.
- With one account the sheet is as today: one card.
- Spend cards: "$31.50 of your $50.00 limit", "December, so far", the last seven days as small columns with a text, the balance, and "Reported by OpenAI, 2 hours ago" or "Estimated from work in Projects".

### Sentence at the top

One sentence, the most useful that fits: the account in use runs out before its reset; the account in use is used up and another one of the same kind is ready; all are used up and when the first opens; a credit ends within three days; otherwise "Everything has room." Name the account and not only its product.

### Placement

The account's menu: "Pin to the ring", "In the ring", "In the list", "Hidden". It is also on the account page. The change shows at once and is undone with a message when saving fails. Once, for people who had the old ring: "Your ring now follows the account you use. You can choose which accounts count." It can be closed.

### States and sizes

Loading, old, offline, failed refresh and no rights stay as Phase 6 left them. On a phone the menu opens in the action sheet. Fifteen accounts at 390 pixels need no sideways scrolling, and no name is cut before its end says "…".

### Accessibility

The ring's label says account, rule, limit and the dot's reason: "claude2, in use, 5-hour limit 70% used. One account is signed out." Groups are headings. Tone is never the only sign.

## Requirements

- Preferences of the person: `usage.ring.accounts`, a record from reference to `ring`, `list` or `hidden`, at most 200, only differences stored; and `usage.ring.pinned`, one reference or null. Entries of removed accounts are dropped when saved. A reference the person may not see is refused.
- The server applies them in the summary. Each account has `placement` and `group`. Components only format.
- The browser makes no additional request, and the stored summary of D06 holds no full address.
- The choice changes nothing in Fleet, launch advice, notices or what agents see.
- `eight76 usage` uses the same groups and the same words. `usage.summary` for agents begins with the accounts that are ready.
- Money appears only for people who may see it (`canSeeMoney`). Others see the account without its amounts.

## Out of scope

The page of all accounts, notices, and the machines section of PROJ-944.

## Verification

- Summary tests: each rule of D07 in order; an agent that ends; a pinned account that is used up; each group; defaults for own, shared and unowned accounts; restricted money; two currencies.
- One component test: a failed save restores the choice.
- Existing ring and sheet tests. Change an expectation only where this Brief changes the behaviour, and list each.
- Pictures at 390 and 1280 pixels, light and dark: one account, fifteen, all out, one signed out, only spend, nothing.
- Typecheck and lint.

## Deliverables

The code, the tests, a changeset, and `reports/20-usage-ring-and-sheet.md`.
