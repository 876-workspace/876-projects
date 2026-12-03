# Fleet page design and logos

Issue: PROJ-295. Decisions: D05.
Repository: /root/wt/delegation-service (branch feat/delegation-service-defaults). Edit only there. Do not commit.
Read `AGENTS.md`, `.agents/rules/frontend/index.md` and its matching rows first.
Write your report to `plans/keepalive-and-organization-views/reports/` and finish with the execution report.

## Objective
The owner, 2026-12-03, on the phone Fleet page: "the design is ugly, could be better. Add logos too. Also the wrong Antigravity logo is being used." Each account card is compact, has its harness and provider logo, and reads well on a phone.

## Current code
- Page: `src/features/fleet/usage-page.tsx` (541 lines). Accounts are grouped under a bare provider heading ("anthropic"). Each card: alias name ("claude2"), freshness pill, "Out of quota" pill, "On hz-main, foxy-boxy", a "Collector" pill plus "Read by foxy-boxy", then one block per window with a sparkline, a bar, "29% left" and "Resets in 2h47m · read 5m ago". Empty windows print "No changes recorded", "No percent", "No reset known".
- Logos: `src/ai/branding/react/ai-brand-icon.tsx`; SVGs in `src/ai/branding/assets/{harnesses,providers,models}`; sources in `assets/sources.json`.
- `harnesses/antigravity.svg` is the monochrome lobe-icons glyph (lobe-icons 1.95.1). It is not the Antigravity product mark the owner expects.

## Target shape
1. Correct Antigravity logo: take Google Antigravity's official product icon (coloured) from its official site or press kit, or the lobe-icons coloured variant (`antigravity-color.svg`) if it matches the official one. Set `monochrome: false`, the source URL and `verifiedAt` in `sources.json`. Check every other harness and provider logo the page shows against its official mark the same way, and list what you checked in the report.
2. Provider section headings: provider logo plus proper name ("Anthropic", "OpenAI", "Google"), not lowercase ids.
3. Account card:
   - Header row: harness logo (24 px), account name (masked display name when Phase 3 provides it, otherwise the alias), plan label in muted text. One status chip on the right: "Out of quota" (red), "Stale 1d" (amber) or nothing when fresh. The freshness time moves into the footer.
   - Windows as compact rows: label ("5-hour", "Weekly"), a slim bar coloured by remaining share (over 50% neutral, 20–50% amber, under 20% red), "29% left" right-aligned, and a second line "Resets in 2h 47m". Sparkline only on wide screens.
   - A window with no data is one muted line: "5-hour · no reading yet". Never "No percent", "No changes recorded" or "No reset known".
   - Footer, muted, one line: "hz-main, foxy-boxy · read by foxy-boxy 5m ago". Drop the "Collector" pill.
   - Disabled or lapsed accounts collapse into a "Paused accounts" group at the end of their provider.
4. Phone first: at 390 px wide a card shows no more than about half its current height, and nothing sits under the bottom navigation or the floating add button (add bottom padding).
5. Follow the app's existing tokens, components and dark mode. No new UI library.

## Tests and checks
- Update `src/features/fleet/fleet-board-pages.test.tsx` and add cases: the empty window line, the status chip choice, the paused group.
- `ai-brand-icon.test.tsx` still passes.
- Screenshots with Playwright at 390×844 and 1280×800, light and dark, saved under `plans/keepalive-and-organization-views/reports/`.

## Out of scope
Reading account names (Phase 3); keep-alive status display (later).

## Already changed by the orchestrator
Phone dock height (owner, 2026-12-03: the bottom bar floats higher than before). `--console-dock-bottom` in `src/design-system/theme/tokens.css` was `safe-area + 12px` (about 46 px on an iPhone home-screen view); it is now `max(12px, safe-area - 12px)` (about 22 px). Check it on the 390×844 screenshots with a 34 px bottom inset, and confirm the dock, search button and add button line up and page content still clears them.
