# Owner UI review fixes for the adaptive Console

Work in `/root/wt/adaptive-console-fixes` (branch `fix/adaptive-console-ui-review`, on top of all nine adaptive phases). Edit files only; do not commit, push or start servers. The owner is viewing the app live at https://console-dev.87six.dev (dev server on another machine); the orchestrator syncs your edits there.

Screenshots from the owner (iPhone PWA and Chrome devtools 440×956): `/tmp/claude-0/s/961933070846/scratchpad/uiimg/` — 57af67dc (Users list, iPhone dark), 2b50f268 (Orgs list), d04c03ad (Org record), ce8ffc43 (desktop Home), 7e8ff232 and 2d961262 (User record in Chrome at phone width).

## Defects to fix (all in `apps/console`)

1. **Filter and Display are rendered twice on list pages on phones.** One plain pill row (`Filter` `Display`) and a second icon row (funnel `Filter`, sliders `Display`). Keep one row: the adaptive one from the resource-list phase. Delete the older one outright (no flags, no compat).
2. **List pages have no left/right page padding on phones.** Rows and avatars touch the screen edge (Users, Orgs). Lists must use the page inset tokens (`--console-page-pad-*`) like the title does. Row separators may stay full-bleed if that is the existing phone list pattern, but content must be inset.
3. **The bottom tab bar sits too high on iPhone.** Lower it so it sits just above the home indicator (safe-area bottom), as in native iOS tab bars. Check the dock offset tokens in `tokens.css`/`phone.css`/`adaptive.css` and the shell. Content must still scroll clear of it.
4. **Other duplicated controls on pages.** Look for the same pattern on every page the phases touched: an older control and a new adaptive one both mounted (headers, action buttons, toolbars, the floating `+`/`…` buttons, a side "‹" handle shown at the right edge of every phone screen which looks like a leftover drawer/widget-rail handle that should not show on phones). Remove the older one each time.
5. **Desktop Home shows two sidebars / a double slider.** On the expanded size class, only one sidebar must render. Find what mounts the second one (old shell + new shell, or the widget rail) and fix.
6. **The PWA on iPhone and Chrome at phone width look different.** On Chrome devtools phone width the page is a narrow column with a large empty area and a stray grey circle floating mid-page (the User record), and the layout "collapses". Root cause is likely size/input detection differing (server guess, `876_env_size` cookie, `data-size`/`data-input` on `<html>`, `pointer: coarse` vs fine) so different code paths render. Make the compact layout depend on width (size class) consistently, so Chrome at 440px and the iPhone PWA render the same layout; touch-only differences (control heights) are fine. Also find and remove the stray grey circle.

## Rules

- Read `apps/console/AGENTS.md` / CLAUDE.md first. pnpm only. Use existing tokens and components; no new design language.
- Pre-launch: delete superseded code, no adapters.
- Run scoped checks only: `cd apps/console && npx tsc --noEmit -p .` and the vitest files next to what you changed.
- Final message: list each defect with its cause, the files changed, and the checks you ran with results. Say plainly if anything is not fixed.
