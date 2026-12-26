# Browser journeys in Projects

Issue: PROJ-1198 · Report: `plans/instant-app-loading/reports/16-browser-journeys-in-projects.md`

## Objective

Automated tests prove that the installed app opens, moves, goes offline and updates as designed, with the service worker switched on.

## Scope

Repository `876-workspace/876-projects`.

- `tests/ui/projects/loading/` (new): config, fixtures, specs
- A CI job beside the existing browser specs, if CI runs them

## Requirements

### 1. Setup

- A production build with local identity, a seeded organization, and `NEXT_PUBLIC_PWA_TEST=1`. Use the fixtures of the existing adaptive specs.
- `serviceWorkers: 'allow'`. Projects: phone in Chromium, phone in WebKit, desktop in Chromium. Dark colour scheme by default.
- Delay and failure come from a small proxy in front of the app, or from the API stub. `page.route` does not see requests made by a service worker or the server.
- No fixed waits. Assert on states. To catch a flash, record what is painted: collect screenshots or a `MutationObserver` log during the first second.

### 2. Journeys

| Journey | Expect |
| --- | --- |
| First visit, dark, server delayed 3 s after the first bytes | frame skeleton with a dark background; no white frame recorded |
| Second visit, server delayed 5 s | stored shell with the Issues skeleton for `/issues`, then the page |
| Address with a `#` and with a query | same address after the change; `shell=off` never left in it |
| Tap Issues, server delayed 3 s | item active and skeleton shown within 200 ms |
| Tap a page that is ready | no skeleton recorded |
| Tap Issues, then Projects at once | Projects shows; no Issues skeleton left |
| Tap Issues, then Back | the first page returns with its form text and scroll position |
| Command menu, Back and Forward | same behaviour as taps |
| Server fails for one section of Home | the other sections work |
| Open offline | shell, message, Try again; the page loads by itself after reconnecting |
| Lose the connection while typing | banner; text kept; no reload |
| Ended session on a second visit | sign-in page, one time, with no loop |
| Switch organization | no name, count or record from the first one is shown at any moment |
| Sign out, open again | themed background, then sign-in; no frame |
| New version waiting | message shown; no reload until accepted; exactly one after |
| Build with `APP_SHELL=off` | the worker stops answering on the next visit |

### 3. Stored data

One test signs in, visits ten pages, and then reads every cache, the worker's source, local storage and session storage. It fails when any holds the fixture's name, email, organization, project or issue title, or a token. Keep an explicit list of allowed storage keys, with a reason for each; the app already stores some, such as the last usage reading.

### 4. Limits

A test reads the timings from Phase 1 for a second visit and a tap, and fails above twice the targets: 600 ms for the stored shell and 300 ms for the skeleton. Machines in CI are slower than phones; the exact targets are checked on real devices.

## Constraints

- No real account, no live address, no secret in the repository.
- Traces, video and screenshots hold fixture data only.

## Verification

- The whole new suite, three times in a row. If you have no browser, say so and leave every row marked "not run"; the orchestrator will run it.

## Acceptance criteria

- [ ] Every journey has a test in Chromium and WebKit, or a written reason.
- [ ] The stored data test covers caches, the worker and storage.
