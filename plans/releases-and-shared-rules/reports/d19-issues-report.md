# D19 deferred ideas: Issues in PROJ

Created 2026-11-15 in the Projects Community project (PROJ), attached to Goal "Versions, releases and shared rules"
(`ms_e2cf82dc807a406b8f34e41a4a83063e`). Each has the D19 trigger as its description and one acceptance criterion.

Existing PROJ Issues were listed first (newest 100 of 201, PROJ-216 down to PROJ-110). None covered an individual D19
idea, so none were skipped. PROJ-216 ("Start later release phases and split stages when their triggers are met") is an
umbrella and was left as is.

| Key | Idea | Trigger | Result |
| --- | --- | --- | --- |
| PROJ-217 | I3 Scheduled release trains | unit with `releasePolicy: train` and more than one release a week | created |
| PROJ-218 | I6 Feature-flag links | Core exposes a read-only flag state endpoint | created |
| PROJ-219 | I9 Locale staleness | unit with more than one locale in `releases.notes.locales` | created |
| PROJ-220 | I11 Fastlane store export | 876 ships a store app | created |
| PROJ-221 | I18 Provider webhooks | Vercel resumes and a deploy happens outside `eight76 deploy` | created |
| PROJ-222 | I23 Client version rollup | first raise of `MIN_CLIENT_VERSION` | created |
| PROJ-223 | I24 Support lifecycle and EOL | unit leaves v0, or npm package with outside consumers | created |
| PROJ-224 | I26 Renovate config generator | Stage 3 of the split (D16) | created |
| PROJ-225 | I40 Repository transfer | Stage 3 of the split (D16) | created |
| PROJ-226 | I38 Split-check command | Stage 3 of the split (D16) | created |
| PROJ-227 | I29 Rollout Issues per repository | more than three repositories under shared rules | created |
| PROJ-228 | I32 Reverse standards audit | security or compliance question needs it | created |
| PROJ-229 | I33 Git-canonical auto-publish, Console bridge | organization chooses `sourceMode: repository` | created |
| PROJ-230 | I35 Versioned API reference snapshots | first `0.2.0` of a published SDK | created |
| PROJ-231 | I36 Live versions on System map | Phase 08 ships and deployed page is used | created |
| PROJ-232 | I47 Client Portal releases feed | Phase 19 public feed exists and a client asks | created |
| PROJ-233 | I2 Goal release train tab | D11 used more than once | created |
| PROJ-234 | Linear `linear-release` CLI compatibility | investigation; build only if no second release model | created |

Notes: two creates returned lint warnings (PROJ-231 "contains procedure", PROJ-234 "looks like a run report"); both
are false positives and were left unchanged. No repository files other than this report were edited; nothing was
committed, pushed or deployed.
