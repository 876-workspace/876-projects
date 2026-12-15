# Place the usage ring and set when it shows

Issue: PROJ-837 · Plan: AI usage ring and sheet, Phase 3 · Worker: Codex Sol medium (else Gemini Neon high)

## Objective

Show the ring in the desktop header and the phone top bar, add a Home widget variant, hide it when it has nothing to show, and add a personal setting to turn it off.

## Facts you need

- Shell: `src/components/shell/shell.tsx`, `shell-chrome.tsx` (`ShellChromeProvider`, `useShellChrome`), phone top bar in `mobile-dock.tsx` / `phone-search.tsx`. Find where the desktop header renders its right-hand actions (global add, theme toggle) and put the ring before them.
- Access: the ring renders only when the agents feature is on and the viewer has `delivery.view` (the same check as `src/app/api/delivery/fleet/route.ts`; client side use the access data the sidebar already uses).
- Home widgets: `src/features/home/` and the insight catalog in `src/features/insights/`; add a "AI usage" widget that renders `UsageSheetBody` inline (no ring) and is optional, off by default in the default layout.
- Preferences: `src/features/preferences/preference-form.tsx` and the preference registry it reads; add a boolean personal preference `usageRing.show`, default true.

## Visibility rules

| Condition | Ring |
| --- | --- |
| No fleet access or agents feature off | Not rendered |
| Preference off | Not rendered |
| Summary has no accounts | Not rendered |
| Accounts but no fresh reading | Dashed ring with "–" |
| Otherwise | Ring with the number |

## Also

- Replace links from everyday pages (Home, My Work) to the full usage dashboard with the ring or the widget; keep `/fleet/usage` and its Fleet tab unchanged.
- Keyboard: the ring is focusable; Enter opens the popover; Escape closes it; focus returns to the ring.

## Tests

Shell render tests for each visibility row; preference toggle hides the ring; Home widget renders from a fixture. Run only touched test files. The orchestrator screenshots 390 px and 1280 px.
