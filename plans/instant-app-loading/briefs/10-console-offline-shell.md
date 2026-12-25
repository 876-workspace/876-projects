# Offline app shell in Console

Issue: CON-234 · Report: `plans/instant-app-loading/reports/10-console-offline-shell.md`

## Objective

Opening Console on a device that has visited before shows its themed frame and the right skeleton at once, with nothing about any operator, person or organization stored. Follow D01, D02, D03, D09 and D13.

## Scope

Repository `876-workspace/876`.

- `apps/console/src/app-shell/config.tsx` (new)
- `apps/console/package.json` build scripts, `.gitignore`, `public/_headers`, `public/pwa/connection.txt` (new)
- `apps/console/src/app/layout.tsx`, the signed-in frame, `use-account-sign-out.ts`, the sign-in and access-denied pages
- Delete `public/offline.html` and Console's use of `build-serwist.mjs`

## Check first

- `build:sw` in `apps/console/package.json` still runs `build-serwist.mjs` with `SERWIST_SKIP_WAITING=false`, and `scripts/build-workers.mjs` calls `build:next`, which includes it.
- The proxy passes a return address on for signed-out visitors.

## Requirements

- Write the config with Console's frame skeleton, colours and Phase 9 route list. Paths come from the folders under `src/app/(app)`.
- Never answer `/login`, `/access-denied`, `/access-unavailable`, `/callback`, `/auth`, `/api`, `/monitoring`, `/dev` or `/design`.
- The frame skeleton shows neutral bars for navigation, because items depend on permissions. Page titles in the skeleton are the plain section names.
- The saved Look affects colours. If it is applied by an inline script from local storage, include that script. If it comes only from the server, the shell uses the default and the frame then changes: note it.
- The phone dock in the stored page has Console's logo and its fixed icons and labels, as links, by the rules in Phase 5. An item that depends on a permission is a neutral shape.
- Set the flag in the signed-in frame. Remove it at sign-out, on the sign-in page and on both access pages.
- Keep the update message and its wait for unsaved forms. `updateMode="prompt"` and `onlineMode="notify"` stay.
- The offline text: "You're offline" and "Reconnect to open 876 Console."
- `APP_SHELL=off` works through Console's Worker build.
- Moving from the old worker: the new one deletes the old caches when it takes over.

## Constraints

- A console session that needs a second sign-in step or has ended must behave as today.
- No Look, name, role or permission is written to storage by this phase.

## Tests

- The request table for Console's paths, including every excluded one.
- The flag is removed on each of the four pages and at sign-out.
- The shell holds no text from a signed-in fixture.
- Old Serwist caches are deleted when the new worker takes over.

## Verification

- Console tests for the changed files and its typecheck
- Two runs of the shell build give the same bytes; the size is in the report

## Acceptance criteria

- [ ] An eligible launch is answered from the device.
- [ ] Sign-in, callbacks and access pages never meet the shell.
- [ ] `offline.html` and the Serwist build are gone from Console.
