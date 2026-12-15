# AI usage ring and sheet

Project: PROJ
Issue: PROJ-837
Goal: Home, My Work and agenda

Owner, 2026-12-14: replace the large usage dashboard on everyday pages with a small usage ring, after the Claude mobile app. A ring in the header shows the most-used limit as a percentage. Tapping it opens a usage sheet. Projects has to do this for several providers at once (Anthropic, OpenAI, Google and others), not one. The full Fleet usage page stays for people who want detail. The owner accepted the plan as proposed on 2026-12-14; the next orchestrator reviews and may edit it before launching workers.

## Reference

The owner's screenshots of the Claude iOS app are in `research/reference/`:

- `01-ring-in-session-header.png`: a yellow ring reading 85 sits in the session header, right of the title.
- `02-usage-sheet-half.png`: tapping the ring opens a bottom sheet at half height: a one-sentence forecast ("On track. You should reach Wednesday's reset with room to spare."), then Current session 85% used with "Resets at 6:00 PM", then Weekly limits, All models 12% used, "Resets Wed 3:00 AM".
- `03-usage-sheet-full.png`: the sheet at full height adds Usage by product, Limit resets and Context window.

They show the interaction and layout to learn from. Projects uses its own tokens, icons and wording (D06).

## Summary

The data already exists. Fleet accounts carry `windows: UsageLimitReading[]` with `usedPercent`, `resetsAt`, `windowKind`, `scopeModel`, `provenance` and `observedAt` (`sdk/src/usage-ledger.ts:78`). `src/features/fleet/usage-model.ts` already turns them into `LimitRow`s (`accountLimits`, line 145) with tones (`usedTone`: neutral below 70, amber 70 to 90, red above 90), and `sdk/src/fleet-readiness.ts:87` `forecastExhaustAt` predicts when a limit runs out at its current pace. The fleet status reaches the web app through `GET /api/delivery/fleet` (`src/app/api/delivery/fleet/route.ts`), refreshed every 60 s (`FLEET_REFRESH_MS`, `src/features/fleet/fleet-data.ts`).

What is missing is a compact summary of those readings across providers and a small, everywhere-visible control. The plan adds:

1. A pure summary function in the SDK and a small `GET /api/usage/summary` route, so the ring does not download the whole fleet status.
2. A `UsageRing` button and a `UsageSheet` (bottom sheet on phones, popover on desktop).
3. Placement in the desktop header and the phone top bar, a Home widget variant, visibility rules and a personal setting to hide it.
4. Documentation.

### Multi-provider design

```
Header:   [ ... page title ... ]          ( 85 )  <- ring, colour of the worst limit
                                              ^ small provider mark of that limit, bottom-right

Sheet:
  ┌──────────────────────────────────────────────┐
  │  Usage                              ⟳   ⓘ   │
  │                                              │
  │  Codex runs out in about 25 min at this      │  <- headline: the worst forecast,
  │  pace. Claude and Gemini are on track.       │     or "All accounts on track."
  │                                              │
  │  [Claude ▸] [Codex ▸] [Gemini ▸]  All        │  <- provider chips; ring of each
  │                                              │
  │  ◉ Codex · ChatGPT Plus · codex              │  <- account header: logo, plan, label
  │  5-hour            ███████████████░░  92%    │
  │  Resets 6:00 PM · runs out 4:32 PM           │
  │  Weekly            ████░░░░░░░░░░░░░  28%    │
  │  Resets Wed 3:00 AM                          │
  │                                              │
  │  ◉ Claude · Claude Pro · claude2             │
  │  5-hour            ████████████░░░░░  85%    │
  │  Weekly            ██░░░░░░░░░░░░░░░  12%    │
  │  Opus weekly       ░░░░░░░░░░░░░░░░░   3%    │  <- model-scoped limits under the account
  │                                              │
  │  ◉ Gemini · Google AI Pro · agy3             │
  │  Daily             Limit reached             │
  │  Resets in 5 days                            │
  │                                              │
  │  Read 2 min ago                 All usage ›  │  <- freshness; link to /fleet/usage
  └──────────────────────────────────────────────┘
```

- **Ring.** One ring, showing the highest `usedPercent` among the organization's fresh account-wide limits the viewer may see (D01, D02). The colour follows `usedTone`. With no fresh reading the ring is dashed grey and shows a dash, and its label says why. A small provider mark at the bottom-right says which provider the number belongs to.
- **Headline.** One sentence from the worst forecast: "Codex runs out in about 25 min at this pace." or "On track. Claude should reach Wednesday's reset with room to spare." With several providers, it names the worst and summarises the rest ("Claude and Gemini are on track.").
- **Provider chips.** One chip per provider with its own small ring, ordered most-used first. Tapping a chip filters the sheet; All is the default.
- **Account blocks.** Ordered by their worst limit. Account-wide limits come first: the five-hour window is titled "Current session" on Anthropic accounts, matching their wording, and "5-hour" elsewhere; then weekly; then model-scoped limits indented beneath. Each bar has a reset line and, when `forecastExhaustAt` returns a time before the reset, "runs out <time>".
- **Unreadable accounts.** Shown last as one line: "agy · Signed out" or "claude3 · No reading yet", with the reason from `limitProvenanceLabel` and `UsageUnreadableReason`.
- **Refresh** refetches the summary from the server; it never asks machines to read again (D04). **ⓘ** opens a short note on where readings come from and how often.
- **Context window** is not shown (D03).

## Phases

| Phase | Name | Issue | Brief |
| --- | --- | --- | --- |
| Phase 1 | Usage summary model and route | PROJ-837 | `briefs/01-usage-summary-model-and-route.md` |
| Phase 2 | Usage ring and sheet components | PROJ-837 | `briefs/02-usage-ring-and-sheet.md` |
| Phase 3 | Ring placement and visibility | PROJ-837 | `briefs/03-ring-placement-and-visibility.md` |
| Phase 4 | Usage ring documentation | PROJ-837 | `briefs/04-usage-ring-documentation.md` |

Phases run in order. Phase 2 can start against fixtures once Phase 1's types are merged. One implementation worker per phase (Codex Sol medium, else Gemini Neon high, else Claude Sonnet); Phase 4 goes to a documentation model. Work happens on branch `feat/ai-usage-ring` from `main`; the orchestrator reviews each phase's full diff, commits, and opens one PR. This plan lives on branch `plan/ai-usage-widget` until it is imported and merged with the feature.

## Decisions

- D01 The ring shows the single most-used limit
- D02 The ring covers the organization's fleet accounts
- D03 No context window in the sheet
- D04 Refresh rereads the server, not the machines
- D05 Provider marks come from the AI catalogue
- D06 The Claude app is a reference, not a template

## Verification

- Scoped tests per phase: `sdk/src/usage-summary.test.ts`, `src/features/usage/*.test.tsx`, `src/app/api/usage/summary/route.test.ts`.
- `pnpm typecheck` once at the end.
- The orchestrator opens the app at 390 px and 1280 px with fixture accounts at 40%, 85% and 100% and one signed-out account, and screenshots the ring and both sheet heights.

## Out of scope

- Changing how readings are collected on machines.
- Removing or redesigning the Fleet usage page (`src/features/fleet/usage-page.tsx`); Phase 3 only stops linking to it from everyday pages.
- Cost and token analytics (PROJ-705 research).
