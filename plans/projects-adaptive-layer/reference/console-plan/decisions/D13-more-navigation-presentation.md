# OPEN: More navigation as bottom sheet or side drawer

## Context
Console's More is a bottom sheet: title, Operations and Platform groups, account row at the bottom (`screenshots/console-more-sheet-today.png`). The owner sent the X side drawer as a reference (`screenshots/reference-side-drawer-navigation.png`): account header at the top (avatar, name, handle, counts, account switch and `⋯`), large primary rows with icons, a divider, then smaller secondary rows (settings, help).

## Decision
Open. Recommended default: keep More as a bottom sheet, built on `Overlay intent="inspector"` with a full detent, and restructure its content like the drawer: account header first, primary destinations as large rows, then a divider and secondary rows (Settings, Help, appearance). Phase 4 also builds the side-drawer presentation of the same content in `/dev/adaptive`, so the owner picks by looking at both on a phone.

## Rationale
The content order is the useful part of the reference and fits either presentation. A bottom sheet keeps thumb reach and the swipe-down close the dock already teaches.

## Alternatives considered
Side drawer from the left edge: conflicts with the iOS back-swipe gesture and needs a hamburger or edge swipe the dock does not have.

## Consequences
Only the presentation of the More content changes with the owner's answer; the content component is the same.
