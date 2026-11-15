---
id: D19
status: accepted
date: 2026-11-15
---

# D19: Which feature-review ideas are built, and where

## Context

The owner asked for a product review to make the plan feature-rich without clutter. Gemini 4 Hydrogen (xhigh) wrote
50 ideas, a Linear comparison and an open-source table (`reports/90-feature-review-report.md`). Linear's Releases
(April 2026) was checked against its own docs: a pipeline per product and environment with path filters, continuous or
scheduled pipelines (stages, freeze, carry-over of open Issues), Issues attached from commit references, "Done does not
mean delivered", notes generated from a release's Issues with a per-pipeline template and a Changelog tab, and the
open-source `linear/linear-release` CLI and `linear/linear-release-action`.

## Rule used

Adopt when the idea closes a loop the plan already opens (it would otherwise be a known gap), reuses existing records,
and is off or invisible until it applies. Defer when it pays off only after the first production release, after the
split, or needs an integration we do not have yet. Each deferral names what brings it back.

## Adopted

| Idea | What | Where |
| --- | --- | --- |
| I14 | One-command rollback to the previous release's artifact | 06b, 06c, 07, 08 |
| I1 + I34 | Readiness summary (pending entries, Issues, verification, findings, docs gaps, standards check, note approvals); each item advisory unless the organization makes it blocking | 06d, 08 |
| I41 | Missing-changeset notice at `docs_check` / `session_end`; `change_entry_create` MCP tool | 06c |
| I7 + I8 | One notes validator: changeset lint (Issue keys, paths, boilerplate) and claim guard ("shipped" without a production deployment, leaks in public text) | 10 |
| I21 | One living adoption Issue per consumer Project and producer unit; updated on new releases; closed when the consumer releases with that version | 06d |
| I22 + I2 | Transitive impact of a unit (direct and transitive consumers, production versions); "Create coordinated Goal" (D11) with producer-first order | 06d, 06c, 08 |
| I15 | Smoke check after deploy recorded as a Verification on the Deployment | 07 |
| I50 + I37 | **Released is not Done** (Linear's lesson): derived "Waiting for release / Shipped in Invoice 0.4.0" on Issues, Triage and the docs Why/What changed panels; optional automation that moves Issues to a chosen state on production deploy (off by default) | 06d, 08 |
| I4 + I43 | `release prepare --commit` (commits itself), `--at <sha>` (cut behind `main`), `release hotfix <unit> --from <tag>`, and a "hotfix not on main" badge | 07, 08 |
| I5 | Link a Decision (or a waiver note) when approving a release; shows in notes context and in `decision_impact_get` | 06d, 10 |
| I12 | Project update draft context includes releases and production deployments since the last update | 10 |
| I13 | Capability-grouped notes context for `0.1.0` | 10 |
| I17 | Migration files detected at prepare; shown before deploy | 07, 08 |
| I19 | Compare two releases or environments: entries, breaking, migrations, bill-of-materials diff | 06d, 06c, 08 |
| I20 | Deploy freeze preference (`off` default, `warn`, `block`) shown in CLI, MCP and the deployed page | 06d, 07, 08 |
| I25 | Upgrade notes and breaking entries attached to `brief_context` of adoption Issues | 10 |
| I28 | `guidance diff --all` and `--propose-upstream` (local edit becomes a draft revision); diff view on the Shared rules page | 14b, 15 |
| I29 (part) | `guidance sync --channel canary` for one pilot repository | 15 |
| I30 | Size and token estimate per rule and per repository | 14a, 14b |
| I31 | Broken relative links reported by `guidance check` | 15 |
| I39 (part) | `release prepare`/`publish` refuse `link:`/`file:` dependencies outside the repository | 07 |
| I42 | `guidance_resolve` adds one release-state line when relevant (candidate waiting, freeze, adoption due) | 06c |
| I44 (part) | Typed `Release.artifact` and a "copy verify command" (sha256); SBOM and Sigstore wait for CI | 06a, 08 |
| I46 | "Shipped" tab: what reached production in a date range, user-visible items only, exportable | 06d, 08 |
| I10 (part) + I48 | What's-new JSON route and SDK helper for in-app feeds; opt-in public changelog page with RSS/Atom/JSON Feed | 19 |
| I49 (part) | Webhook events `release.published`, `release.breaking_published`, `deployment.succeeded`, `deployment.failed`, `deployment.rolled_back` | 19 |
| I45 + I16 | Delivery report (deployment frequency, lead time, change failure rate, time to restore) and "introduced in release" on bugs | 18 |
| I27 | Import-boundary audit (deep imports, undeclared edges) inside the split-readiness report | 17 |
| Linear | Per-unit notes template (`ReleaseUnit.notesTemplate`) and a Changelog tab per unit | 06a, 08, 10 |
| Linear | `release prepare` links Issues referenced by commit messages in the release range (existing magic-word parser) | 07 |

## Later phases, each with its trigger

Every deferred idea has a written brief (`briefs/L00-later-phases.md` and `L01`–`L19`) so it can start as soon as its
trigger is true, without new planning.

| Idea | Trigger (brief) |
| --- | --- |
| I3 scheduled trains (cron, freeze, carry-over) | A unit with `releasePolicy: train` and more than one release a week |
| I6 feature-flag links | Core exposes a read-only flag state endpoint to Projects |
| I9 locale staleness | A unit with more than one locale in `releases.notes.locales` |
| I11 Fastlane store export | 876 ships a store app |
| I18 provider webhooks | Vercel resumes and a deploy happens outside `eight76 deploy` |
| I23 client version rollup | The first raise of `MIN_CLIENT_VERSION` |
| I24 support lifecycle and EOL | A unit leaves v0 or a package is published to npm with outside consumers |
| I26 Renovate config generator, I40 repository transfer, I38 split-check command | Stage 3 of the split (D16) |
| I29 rollout Issues per repository | More than three repositories under shared rules |
| I32 reverse standards audit | A security or compliance question that needs it |
| I33 Git-canonical auto-publish and Console bridge | An organization chooses `sourceMode: repository` |
| I35 versioned API reference snapshots | The first `0.2.0` of a published SDK |
| I36 live versions on the System map | After Phase 08 ships and the deployed page is used |
| I47 Client Portal releases feed | Phase 19 public feed exists and a client asks |
| I2 Goal "release train" tab | D11 used more than once |
| Linear `linear-release` CLI compatibility (report releases to 876 through the Linear compatibility layer) | Investigation Issue; build only if the protocol fits without a second release model |

## Rejected

None outright. Everything that conflicts with the surface rule (876 is not CI, a registry, a host or a flag engine)
was already shaped by the reviewer as "read, wrap or recommend".
