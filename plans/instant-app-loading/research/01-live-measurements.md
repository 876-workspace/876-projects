# Live measurements before the change

## Question

Where does the time go between opening an app or tapping a destination and seeing something?

## Method

2026-12-23, 04:05 to 04:12 UTC. Read-only requests from a server in Germany to the live `workers.dev` addresses, and Cloudflare's analytics and Worker logs for the same account. Times from Jamaica will differ; the gap between loaded and cold will not.

## Findings

### Time to first byte for `/login`

Twelve requests in a row, seconds:

| App | Results |
| --- | --- |
| Projects | 0.88 0.18 2.41 1.10 0.71 3.26 2.85 0.19 0.18 3.68 0.22 0.19 |
| Console | 0.73 0.72 2.66 2.77 2.39 1.78 0.18 0.19 3.24 0.77 4.03 2.69 |
| Invoice | 3.57 2.07 2.97 2.76 0.18 2.39 0.66 2.12 0.19 0.77 3.65 2.12 |

The first Projects request of the session took 4.43 s and the first Console request 6.80 s. The Projects and Console sign-in pages were static forms for a visitor with no session; Invoice answers with a redirect.

### CPU for the same requests

| App | Loaded | Cold |
| --- | --- | --- |
| Projects (25) | 7 requests, 22 to 61 ms | 18 requests, 469 to 1,871 ms |
| Console (21) | 8 requests, 22 to 52 ms | 13 requests, 185 to 1,292 ms |
| Invoice (22) | 7 requests, 19 to 46 ms | 15 requests, 597 to 940 ms |

### All traffic over 24 hours

| Worker | Requests | CPU p50 / p75 / p99 ms | Wall p50 / p75 / p99 ms |
| --- | --- | --- | --- |
| 876-projects | 1,289 | 43 / 381 / 1,655 | 1,419 / 6,166 / 22,796 |
| 876-console | 1,588 | 43 / 190 / 1,695 | 414 / 1,379 / 9,076 |
| 876-invoice | 116 | 670 / 816 / 1,799 | 943 / 1,884 / 15,087 |
| 876-projects-api | 85,405 | 39 / 89 / 1,160 | 287 / 722 / 2,745 |
| 876-api (Core) | 9,196 | 52 / 464 / 1,422 | 1,734 / 10,304 / 11,088 |
| 876-billing-api | 506 | 749 / 1,041 / 2,186 | 1,167 / 1,584 / 4,353 |
| 876-crm-api | 912 | 409 / 509 / 1,008 | 826 / 1,006 / 3,186 |

Wall time includes streaming and background work after the response, so it is not page time. Core's long wall times are unexplained.

### Where each part runs

| Part | Region |
| --- | --- |
| Projects, Console and Invoice web Workers | aws:us-east-1 |
| Projects API Worker | aws:eu-central-1 |
| Projects database (through Hyperdrive, query cache off) | Germany |
| Core, Billing, Personalization Workers and databases | us-east-1 |

### Static files

Hashed scripts and styles in all three apps answer with `cache-control: public, max-age=31536000, immutable` and Cloudflare cache hits. They are not the cause. `/offline.html` in Console and Invoice answers 307 to `/offline`, because Workers static assets drop `.html` from addresses.

### How long a Worker instance lasts

Billing's Worker logs how many requests each instance has served. In a sample of 100 requests from the same 24 hours:

- 60 were the first request of a new instance.
- One instance served 28 requests, so the loaded app can be reused and does not always run out of memory.
- Four requests within two seconds each started their own instance.

Reads sent in parallel to a quiet service therefore each pay for a cold start. One combined request pays once.

## Limitations

- The instance count is known for Billing only. Phase 1 adds the same count to the Projects web Worker, and Phase 8 to Console and Invoice.
- Whether memory also shortens an instance's life is not ruled out.
- No signed-in page was timed from outside.
- Bundle sizes for Projects and Invoice are not recorded anywhere. Console's come from `plans/console-startup/report.md` in the 876 repository.
