# Implementation Plan: Projects Mobile — iOS-native redesign + RN structure

Run ID: 29-projects-mobile-ios-design
Branch: feature/projects-mobile
Status: IN_PROGRESS (merged main; stack rerun for Expo Go on-device test; Projects issues pending MCP reconnect)

## Objectives

- Make `.-mobile` look and behave like a native iOS app (Apple HIG, iOS 26 conventions: large titles,
  inset grouped lists, native search, native tab bar, form sheets, SF Symbols, system colours, Dynamic Type).
- Give it a conventional React Native structure (routes thin; theme, ui primitives, feature modules, api, auth).
- Fix Expo Go blockers found on device: `crypto` global missing in Hermes (done: use `AuthRequest.state`).

## Scope

.-mobile only (+ enterprise native-authorize origin fix already made).

## Decisions

- Claude owns theme, ui primitives, layouts and every screen (design work).
- Codex gpt-6-sol medium owns technical, non-UI files: `src/api/keys.ts`, `src/api/hooks.ts` (+tests) and
  `src/features/format.ts` (+tests). Disjoint from Claude's files.
- Native tabs (`expo-router/unstable-native-tabs`), native stack large titles + `headerSearchBarOptions`,
  `presentation: 'formSheet'` for create/edit, `expo-symbols` for in-screen icons, `PlatformColor` semantic colours.
- No green buttons; system blue for primary actions. No prose subheadings.

## Briefs

| Tool                   | Brief                                                                                   |
| ---------------------- | --------------------------------------------------------------------------------------- |
| codex gpt-6-sol medium | data layer + format helpers (brief retired during the 2026-10-27 delivery-docs cleanup) |

## Reports

| Tool  | Report                                                        |
| ----- | ------------------------------------------------------------- |
| codex | ./reports/codex/2026-09-29-data-layer-and-format.md (pending) |

## Checklist

- [x] crypto fix (AuthRequest.state), typecheck + tests green
- [x] Codex: query keys include filters; format helpers + tests (75 tests; Codex wrote NO report — judged by diff)
- [x] theme + ui primitives
- [x] layouts: native tabs, stack, session gate
- [x] screens: sign-in, home, projects, project detail, issues, issue detail, new/edit, notifications, account
- [x] expo-symbols/expo-haptics installed; Metro bundle 200 (1504 modules). Enterprise api-key/invalid RESOLVED by merging main (new scoped-key system); Expo Go on-device check pending
- [ ] Projects (MCP) issues created — reconnect the 876-projects MCP (`/mcp`), then file ./projects-issues.md

## Verification

pnpm --filter @876/projects-mobile typecheck | test ; npx expo export --platform ios ; on-device check in Expo Go

## Handoff

Metro (:8081) via cloudflared quick tunnel, Enterprise :3001, Core :4000 running; see START_MOBILE_EXPO.txt.

## Merge with main (2026-09-29)

Branch was 1029 behind main. Merged; conflicts only in the Projects SDK (`credential` vs `internalKey`/`accessToken`) resolved via `credential-headers.ts`; projects-api guard defers to scoped internal auth; Enterprise route import moved to `lib/clients`. Backup ref: `backup/projects-mobile-pre-merge`.
Issue 5 in projects-issues.md (Enterprise key) is resolved by the merge, not by minting a key.
