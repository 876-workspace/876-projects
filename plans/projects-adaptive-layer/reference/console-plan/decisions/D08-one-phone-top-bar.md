# One phone top bar with fixed slots

## Context
Three independent fixed elements (`.ds-back`, `.ds-capsule`, `.ds-titlebar`) share the top row. The row is reserved by a `:has()` rule even when only a lone `+` is shown, so the title sits under an empty-looking band (`screenshots/console-users-phone-today.png`). 876 Projects added a usage ring at a hard-coded offset beside the capsule (PROJ-869).

## Decision
One `PhoneTopBar` owns the row, laid out by a grid, not by separate fixed offsets:

```
[ back ]  [ title capsule: title / subtitle ]  [ actions capsule: status │ overflow  primary ]
```

- Slots: `back` (link), `title` and `subtitle`, `status` (a small node: ring, count, spinner), `actions` (from `PageAction` descriptors).
- Seven named configurations from the screen survey (`research/phone-top-bar-survey.md`, all 271 routes): `root-list` (8 routes), `root-page` (7), `pushed-list` (58), `pushed-page` (38), `record` (122), `form` (32), `none` (6, redirects). Pages pick a configuration; they never position chrome.
- Exactly one back button, owned by the bar, always to the route's parent. Today 85 routes have no back, and org sub-pages stack two fixed backs and two action capsules on each other. The innermost page's declaration wins.
- The row and all its measurements are layout tokens: bar top, height (48), gutter (12–16), gap (8), capsule padding (4), button size (40), title gap below the row.
- The row is reserved only when it shows something before scroll.

## Rationale
Matches the Claude app reference (`screenshots/claude-top-bar-status-ring.png`); a redesign changes tokens, not pages.

## Alternatives considered
Keep separate fixed pieces and tune offsets: the source of today's misalignment.

## Consequences
`FloatingActions`, `.ds-back` and `.ds-titlebar` are replaced. 876 Projects can copy the component to fix PROJ-869.
