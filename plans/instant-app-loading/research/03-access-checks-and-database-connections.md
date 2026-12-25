# Access checks and database connections

## Question

Where do the seconds before a signed-in page go, now that static files and start-up are measured?

## Method

2026-12-24, 17:00 to 18:00 UTC. Cloudflare's request logs for the live Workers over the previous 12 to 24 hours, matched by time, and the code on `main` (876-projects `f0f9f2961`, 876 `5e93e470d`). First-byte times are eight requests to each sign-in page, 5 s apart, from Germany.

## Findings

### Projects asks for access one step at a time, across the Atlantic

The web app runs in us-east-1. Its account and access reads go to the Projects API in eu-central-1 (`/v1/host/...`), which asks Core in us-east-1 when it has no recent answer.

| Step | Time inside the Projects API, median | Time until the web app starts the next step, median |
| --- | --- | --- |
| Person | 8 ms | 281 ms (175 samples) |
| Memberships | 8 ms | 279 ms (175 samples) |
| Subscription | 9 ms | not separated |
| Organization members | 8 ms | not separated |
| App membership and permissions | 1,705 ms (49 samples) | not separated |
| Flags | 881 ms (50 samples) | not separated |

- About 97% of a short step is distance and connection time, not work.
- `requireApiPermission` runs the same chain for every `/api/` route. Announcements every 30 s, agent sessions and usage each took 8 to 11 s in the samples read, with 30 to 70 ms of CPU.
- The subscription was read twice in a row in one request, as this plan already says.
- People, memberships, subscriptions and member lists are already kept for 60 s in the Projects API (`platform.service.ts`). App membership, which holds the permissions, is not.

This corrects two statements in the first version of this plan: these reads did not go to Core directly, and a crossing costs about 0.28 s, not 0.1 s.

### Core and the other 876 services connect to the database for every query

- `apps/api/src/db/client.ts` and the CRM, Work, Time, Personalization, Communications and Console clients use `maxUses: 1`: each query opens, authenticates and closes its own connection to Supabase.
- Hyperdrive keeps those connections open. Setting it up for seven services on 2026-12-18 failed because the token had no permission. The token used now can read Hyperdrive settings. Only Projects has a configuration today.
- CORE-78 is closed as done, but it delivered an optional Billing pilot whose binding was never created.

### The permission check makes its reads one after another

`retrieveMyAppRuntimeMembership` in `app-access.service.ts` awaits, in order: read access for the organization, the membership, the app, the entitlement, the assignment, the permission catalog, active add-ons, modules, and entitled modules. Some are more than one query.

### Core requests stay open for 10 seconds after answering

827 of 2,132 sampled Core requests lasted 10 to 11 s, and none lasted 3 to 10 s. The caller already had its answer: one app membership call lasted 10,181 ms in Core and 1,526 ms in the Projects API that waited for it. The database pool's idle limit is 10,000 ms, which is the likely cause but is not proved.

### First byte, `/login`

| App | Minimum | Median | Maximum |
| --- | --- | --- | --- |
| Projects | 0.21 s | 1.43 s | 4.66 s |
| Console | 2.36 s | 3.64 s | 5.73 s |
| Invoice | 0.20 s | 3.36 s | 3.97 s |
| A static file in Projects | 0.04 s | 0.06 s | 0.10 s |

### Invoice answers old script addresses with the sign-in page

14 requests for files under `/_next/static/` reached Invoice's Worker in 24 hours. Each got a 307 redirect. A file from an earlier release should answer 404 without starting the app; a redirect gives the browser a page where it expects a script. Projects answered 404 to four, also from the Worker.

## Limitations

- Steps were matched by time, not by a shared request id. Two requests from one person can interleave, so the medians are sound and any single trace is not.
- No signed-in page was timed from a phone or from Jamaica.
- The effect of Hyperdrive on Core has not been measured. Phase 19 measures it.
