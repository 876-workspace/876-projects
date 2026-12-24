# Offline app shell in Invoice

Issue: INV-676 · Report: `plans/instant-app-loading/reports/12-invoice-offline-shell.md`

## Objective

Opening Invoice on a device that has visited before shows its themed frame and the right skeleton at once, with no customer, financial or organization data stored. An update never interrupts unsaved work. Follow D01, D02, D03, D09 and D13.

## Scope

Repository `876-workspace/876`.

- `apps/invoice/src/app-shell/config.tsx` (new)
- Delete `apps/invoice/src/app/sw.ts`, `sw.test.ts` and `public/offline.html`
- `apps/invoice/package.json` build scripts, `.gitignore`, `public/_headers`, `public/pwa/connection.txt` (new)
- `apps/invoice/src/app/layout.tsx`, `src/components/providers/pwa-provider.tsx`, sign-out handlers, sign-in page

## Check first

- `ServiceWorkerRegistration` is mounted with no options, so it reloads the page when a new worker takes over and when the connection returns.
- `sw.ts` has push and notification handlers. On 2026-12-23 nothing in the repository subscribed to push (`grep -rn "pushManager\|PushSubscription" apps packages` was empty).
- `isPublicFormPath` names the public form addresses.

## Requirements

- Write the config with Invoice's frame skeleton, colours and Phase 11 route list.
- Never answer `/forms`, `/share`, `/login`, `/sign-up`, `/forgot-password`, `/reset-password`, `/callback`, `/auth`, `/onboarding`, `/unavailable`, `/no-access`, `/api`, `/dev` or `/monitoring`. Test each one.
- Public form visitors never get a worker installed. Keep that rule from `PwaProvider`.
- Delete the push handlers if nothing subscribes. If something does by then, move them into the shared worker as an optional part, and note it.
- Drop the worker's own copies of static files. They are already kept by the browser with a one-year `immutable` rule.
- Mount registration with `updateMode="prompt"` and `onlineMode="notify"`. Replace `PwaProvider`'s own update handling with the shared one, so there is one update message. It waits for unsaved forms: find how Invoice marks a form with unsaved changes, and connect it. If it has no marker, add `data-dirty` in the shared form wrapper.
- Add the offline banner Console uses, from the shared package, if Invoice has none. A payment or invoice form submitted offline must fail with its existing message and keep its input. Never queue it.
- The phone dock in the stored page has Invoice's logo and its fixed icons and labels, as links, by the rules in Phase 5. An item that depends on a permission is a neutral shape.
- Set the flag in the signed-in frame; remove it at sign-out and on the sign-in page.
- `public/_headers` for `/sw.js`: the same rules as Console. Today Invoice's has none.
- The offline text: "You're offline" and "Reconnect to open 876 Invoice."

## Constraints

- No branding, name, customer, amount or currency in the shell or in storage.
- No financial request is ever repeated by a worker.

## Tests

- The request table, with every excluded path and a POST to an invoice route.
- An unsaved invoice form with a waiting update: no reload until the person agrees.
- Coming back online: no reload.
- The shell holds no text from a signed-in fixture, including a brand name and an amount.
- Caches from the old worker are deleted.

## Verification

- Invoice tests for the changed files and its typecheck
- Two runs of the shell build give the same bytes; the size is in the report

## Acceptance criteria

- [ ] An eligible launch is answered from the device.
- [ ] Public forms, shared documents and sign-in never meet the shell.
- [ ] No update or reconnection reloads a page by itself.
