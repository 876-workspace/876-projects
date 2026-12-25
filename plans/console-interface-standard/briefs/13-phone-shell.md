# Phone shell, list rows and usage ring

Issue: PROJ-863 · Plan: Console interface standard in Projects, Phase 13 · Report: `reports/13-phone-shell.md`

Also delivers PROJ-862 (phone list rows) and PROJ-869 (usage ring).

## Objective

On a phone, Projects has one top bar, one dock and one row style, the same as Console.

## Check first

- PROJ-869: the usage ring has a fixed offset (`--console-topbar-float-reserve`) beside the actions capsule, not inside it, and the row pushes the title down.
- Phases 6 to 10 give each list a `phoneRow`. List any that are missing.

## Requirements

Requires Phases 2 and 10.

1. **Top bar.** Back, the title capsule after scrolling, and one actions capsule. The usage ring and the running timer are items inside the capsule. Then remove `--console-topbar-float-reserve` and the title offset it causes.
2. **Create.** One way to create on each page: the plus in the capsule. Remove the separate floating button (`--projects-mobile-fab-*`, `data-has-fab`) and its padding.
3. **Dock and More.** Console's dock and grouped More sheet, with Projects destinations. Keep the safe-area rules for the installed app. Test at 390×844 with a home indicator and at 360×740 without one.
4. **Rows.** Each list uses `PhoneRecordList`: mark, title in up to two lines, one muted line, one trailing value. No status badge when the view already says the status, no repeated project key, no cards.
5. **Scroll loading and return.** Going back restores rows and position for ten minutes. Signing out or changing organization clears them.
6. **Actions.** Long press and swipe open the row's actions. Destructive ones confirm.
7. **Record pages.** Full-screen with the hero, tab bar and quick actions of the record layer.

## Out of scope

Desktop layout, service worker, push messages, navigation timing.

## Verification

- `tests/ui/projects/adaptive/shell.spec.ts`, `lists.spec.ts`, `pwa.spec.ts`
- Nothing scrolls sideways at 360px on any list or record page. Check every main route with a script and list the results
- The dock comes back after rotating the screen and after the keyboard closes
- Touch targets are at least 44px
- Screenshots of the ten most used pages, light and dark
