# What the ring shows

## Context

The ring shows the fullest limit of all accounts. With several subscriptions one is always used up, so the ring says 100 while the others have room.

## Decision

Each person places each account: "In the ring", "In the list" or "Hidden". Own accounts start in the ring, shared ones in the list. Of the accounts in the ring, the first rule that fits decides:

1. The pinned account, when the person pinned one.
2. The accounts that a running agent of the person uses now: the fullest of them.
3. The accounts that can work now: the fullest of them.
4. All are used up: 100, and the label names the first reset.

- A small dot says that another account in the ring is used up, signed out or cannot be read. It never changes the number.
- The label names the account, its limit and the rule: "claude2, in use, 5-hour limit 70% used".
- Everywhere the word is "used", and the bar fills with use. "Left" appears only for money.

## Rationale

The number answers "can I go on with what I am doing?". The dot answers "is there something to look at?".

## Alternatives considered

- **Fullest of all**, as today: always red.
- **The account with the most room**: hides that the one in use is about to stop.

## Consequences

It replaces the rule "The ring shows the single most-used limit" of December 2026. The choice changes nothing for launches.
