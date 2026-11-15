# Later phases (index)

Each later phase starts when its trigger is true (D19). The orchestrator checks the triggers at the end of every main
phase and when the user asks. All text is in `guidance/later.md`. Shared rules: `00-shared-rules.md`.

| Brief | What | Trigger | Worker |
| --- | --- | --- | --- |
| [L01](L01-scheduled-trains.md) | Scheduled release trains: cadence, auto-draft, stages, freeze, carry-over | A unit uses `releasePolicy: train` and releases more than once a week | Codex Sol high |
| [L02](L02-flag-links.md) | Feature-flag links on change entries and notes | Core exposes read-only flag state to Projects | Codex Sol high |
| [L03](L03-locale-staleness.md) | Translation staleness per locale | A unit has more than one locale | Argon high |
| [L04](L04-store-export.md) | Fastlane store-notes export | 876 ships a store app | Argon high |
| [L05](L05-provider-webhooks.md) | Vercel, Netlify and GitHub deployment webhooks | Vercel resumes and deploys happen outside `eight76 deploy` | Codex Sol high |
| [L06](L06-client-version-rollup.md) | Which client versions call the API | First raise of `MIN_CLIENT_VERSION` | Codex Sol high |
| [L07](L07-support-lifecycle.md) | Supported, deprecated and end-of-life versions | A unit leaves v0, or a package is on npm with outside consumers | Codex Sol high |
| [L08](L08-renovate.md) | Renovate config generator and adoption-PR linking | Split Stage 3 begins | Argon high |
| [L09](L09-repository-transfer.md) | Move units to another repository with history continuity | Split Stage 3 begins | Codex Sol high |
| [L10](L10-split-check.md) | Split readiness as a repeatable check | Split Stage 2 begins | Argon high |
| [L11](L11-rule-rollout.md) | Rollout Issues per repository for a shared-rule revision | More than three repositories under shared rules | Codex Sol high |
| [L12](L12-standards-audit.md) | Releases built under a rule revision | A compliance or security question needs it | Argon high |
| [L13](L13-git-canonical-rules.md) | Git-canonical rules auto-publish; Console bridge | An organization chooses `sourceMode: repository` | Codex Sol high |
| [L14](L14-versioned-reference.md) | API and SDK reference per released version, with breaking diff | First `0.2.0` of a published SDK | Codex Sol high + agy Sonnet |
| [L15](L15-system-map-versions.md) | Live versions on the System map | Phase 08 shipped and the deployed page is in use | agy Sonnet |
| [L16](L16-portal-releases.md) | Client Portal releases feed (Cloud) | Phase 19 shipped and a client asks | Argon high |
| [L17](L17-goal-release-train.md) | Goal tab showing a coordinated change in order | D11 used more than once | agy Sonnet |
| [L18](L18-linear-release-compat.md) | Investigate accepting Linear's release CLI | Any time; investigation only | Argon high |
| [L19](L19-ui-without-domains.md) | `@876/ui` without domain SDK imports (D18) | Before split Stage 2 | Codex Sol high |
