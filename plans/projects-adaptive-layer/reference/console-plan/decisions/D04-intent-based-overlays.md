# Overlays declare intent, not presentation

## Context
Each page picks `Sheet`, `BottomSheet`, `Dialog` or `DropdownMenu` and its own phone behaviour; `FilterPanel` branches on `useIsMobile`.

## Decision
One `<Overlay intent>` component. A single table in `adaptive/overlay/presentation.ts` maps intent and size class to presentation:

| Intent | compact | medium | expanded |
| --- | --- | --- | --- |
| `menu` | popover | popover | popover |
| `confirm` | dialog | dialog | dialog |
| `quick-edit` | dialog (above keyboard) | dialog | dialog |
| `form` | full-screen sheet | dialog | dialog |
| `inspector` | bottom sheet with detents | bottom sheet | docked panel |
| `picker` | bottom sheet | popover | popover |

Menus stay anchored popovers on phones, as in the Claude app. A per-call override exists only for documented exceptions.

## Rationale
Overlay size matches task size (popover < dialog < sheet). Pages cannot drift into their own combinations.

## Alternatives considered
`presentation={{ compact, expanded }}` per call: the page still chooses per breakpoint.

## Consequences
Every overlay meets one behaviour contract (back closes it, focus return, keyboard, scroll lock, reduced motion), tested once.
