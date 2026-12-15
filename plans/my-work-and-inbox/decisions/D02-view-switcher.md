# View switcher on phone and desktop

## Context

The Inbox and Issues pages already use the page title as a view dropdown (`ViewHeading`, `src/design-system/data/view-heading.tsx`). Six segments do not fit on a phone.

## Decision

- Phone: the large title is the switcher (`Today ˅`, `Inbox ˅`, `Issues ˅`, `Activity ˅`). The choice is stored with `resolveListView` under the key `my-work.view`.
- Desktop: tabs under the toolbar.
- Each view has its own URL: `/my-work`, `/my-work/inbox`, `/my-work/issues`, `/my-work/activity`.
- The bottom-bar My Work icon shows a count of Inbox items that need action (Phase 9).

## Consequences

Views can be linked to and shared. The More menu loses its Inbox entry.
