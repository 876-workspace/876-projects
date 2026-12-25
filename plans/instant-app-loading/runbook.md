# Runbook

## Status

Listed in the order the phases run.

| Phase | Issue | Branch | Worker | Status |
| --- | --- | --- | --- | --- |
| 1 | PROJ-1191 | feature/instant-app-loading-01-measurements-in-projects | Claude Duet | Merged |
| 19 | CORE-193 | feature/instant-app-loading-19-database-connections-in-876-services | Claude Duet | Merged |
| 20 | CORE-194 | feature/instant-app-loading-20-app-permission-check-in-core | Claude Duet | Merged |
| 3 | PROJ-1193 | feature/instant-app-loading-03-start-up-reads-in-projects | Claude Duet | Merged |
| 2 | PROJ-1192 | feature/instant-app-loading-02-streamed-frame-in-projects | Claude Duet | Merged |
| 4 | PROJ-1194 | feature/instant-app-loading-04-navigation-feedback-in-projects | Claude Duet | Ready |
| 5 | PROJ-1195 | feature/instant-app-loading-05-offline-shell-in-projects | Claude Duet | Ready |
| 6 | PROJ-1196 | feature/instant-app-loading-06-home-sections-in-projects | Claude Duet | Ready |
| 7 | PROJ-1197 | feature/instant-app-loading-07-worker-start-in-projects | Claude Duet | Ready |
| 8 | UI-9 | feature/instant-app-loading-08-shared-loading-parts | Claude Duet | Ready |
| 9 | CON-233 | feature/instant-app-loading-09-console-frame-and-navigation | Claude Duet | Ready |
| 10 | CON-234 | feature/instant-app-loading-10-console-offline-shell | Claude Duet | Ready |
| 11 | INV-675 | feature/instant-app-loading-11-invoice-frame-and-navigation | Claude Duet | Ready |
| 12 | INV-676 | feature/instant-app-loading-12-invoice-offline-shell | Claude Duet | Ready |
| 13 | INV-677 | feature/instant-app-loading-13-invoice-home-sections | Claude Duet | Ready |
| 14 | CON-235 | feature/instant-app-loading-14-console-worker-start | Claude Duet | Ready |
| 15 | INV-678 | feature/instant-app-loading-15-invoice-billing-crm-worker-start | Claude Duet | Ready |
| 16 | PROJ-1198 | feature/instant-app-loading-16-browser-journeys-in-projects | Claude Duet | Ready |
| 17 | INV-679 | feature/instant-app-loading-17-browser-journeys-in-console-and-invoice | Claude Duet | Ready |
| 18 | PROJ-1199 | feature/instant-app-loading-18-loading-and-offline-guide | Claude Duet | Ready |
| None | PROJ-1200 | None | Orchestrator | Waiting for Phases 7, 14 and 15 |
| None | PROJ-1201 | None | Orchestrator | Waiting for Phase 3 |

Initiative: Instant loading and offline app shell. Goals: one each in PROJ, UI, CON, INV and CORE.

## Time frame

The owner expects about a week. `main` will have moved a long way by then, so `briefs/00-shared-rules.md` has Duet merge it before every phase and check each Brief's starting facts.

## Orchestrator, per phase

1. Read the full diff. Pay most attention to access checks in Phases 2, 9 and 11, and to what is stored in Phases 5, 10 and 12.
2. Run the Brief's commands on powerhouse, in a fresh clone. Take screenshots at 390 px and 1280 px, dark and light.
3. Merge into the integration branch in phase order. Import the report, move the Issue, and import the plan again.
4. Run what Duet could not: Worker builds, browser suites, `wrangler check startup`.

## Measurements

| When | What |
| --- | --- |
| Before the release | Phase 1's script against the three live apps, 40 requests each, at two times of day. It works without the new header, but cannot tell cold from loaded |
| After the release | The same again, and a day of field timings |
| PROJ-1200 | One commit, three ways: Workers; Workers with a request every minute from the `876-scheduler` Worker for a day; `next start` on powerhouse on a private port, measured from the same place. A burst of parallel requests as well as single ones, because each parallel request can start its own instance |
| PROJ-1201 | After Phase 3: time from the web Worker to the Projects API and back, times the number of rounds left |

## Release

1. Ask the other orchestrators who the release owner is for each repository. Hand off if it is not this session.
2. Server time (Phases 1, 19, 20, 3). Create the Hyperdrive configurations and put their ids in `wrangler.jsonc`. Deploy Core, watch it for an hour, then the other services and Console. Then the Projects API, then the Projects web app. Measure again and write the figures in `research/01-live-measurements.md`.
3. Projects interface (Phases 2, 4 to 7, 16). Do `verification/01-phone-checks.md` for Projects, and watch it for a day.
4. Console and Invoice (Phases 8 to 15, 17): Billing and CRM first, then Console and Invoice, with their phone checks.
5. If the stored shell misbehaves, build with `APP_SHELL=off` and deploy the web app again. Devices drop it on their next visit.

People with the app open keep the old worker until they accept the update or close the app.

## Owner

- Phone checks on a real iPhone. No machine here can do them.
- The two open Decisions, with the figures from PROJ-1200 and PROJ-1201.
