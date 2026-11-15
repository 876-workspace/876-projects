# Text for later phases and split stages

Workers copy these exactly. Error codes follow `mcp-tools.md` conventions.

## L01 scheduled trains
- Unit header: "Next train {date time}" · "{n} changes waiting". Freeze: "Train frozen: changes go to the {date} train".
- Notification: "{unit} train cut: draft {version} with {n} changes is ready to review."
- `release_units_list` field description `nextTrainAt`: "When the next scheduled release of this unit is cut."

## L02 flag links
- Badge: "Behind flag {key} ({on|off|partly on})".
- Warning `notes/behind-flag`: "'{summary}' is behind flag {key}, which is not on for everyone. Say who gets it, or leave it out of public notes."
- `change_entry_create.featureFlags`: "Flag keys that hide this change until switched on."

## L03 locales
- Badge: "Out of date". Error `projects/release-notes-stale-locale`: "{locale} was translated from an earlier version of the {primary} text. Update it before approving."

## L04 store export
- CLI help: `eight76 release export-notes <unit> [--version] --format fastlane|json --out <dir>   Write approved store text for Fastlane or as JSON`.
- Output: "Wrote store notes for {n} locales to {dir}." Refusal: "Store text for {unit} {version} is not approved."

## L05 webhooks
- Settings label: "Deployment webhooks". Help: "Point Vercel, Netlify or GitHub at this URL so deployments made outside eight76 are recorded."
- Activity line for unmatched: "{provider} deployed commit {sha7}, which is not a release of any unit."

## L06 client versions
- Card title: "Active clients (14 days)". Row: "{client} {version} · {count} requests".
- `release_status` line: "{n} requests in 14 days came from versions below {proposed}."

## L07 lifecycle
- Badges: "Maintenance", "Deprecated", "End of life". Consumer warning: "{consumer} runs {package} {version}, which is {deprecated|end of life}: {notice}".
- CLI: `eight76 release deprecate <unit> <version> --notice <text> [--npm]`.

## L08 Renovate
- CLI help: `eight76 release renovate-config [--repo <path>]   Write renovate.json grouping 876 packages by producer`.
- Output: "Wrote renovate.json with {n} groups. Renovate opens adoption pull requests; 876 links them to adoption Issues."

## L09 transfer
- CLI help: `eight76 release transfer-repo <unit...> --to-repo <id|url> --path <path> [--commit-map <file>]`.
- Output: "Moved {units} to {repository}:{path}. History, releases and consumers are unchanged. Next: run eight76 guidance sync in the new checkout."

## L10 split check
- Card title: "Split readiness". States: "Ready to move", "{n} blockers". Blocker lines: "deep import {from} → {to}", "undeclared dependency {package}", "local path dependency {spec}", "test imports {other unit}".

## L11 rule rollout
- Issue title: "Sync shared rule {slug} to revision {n}". Description first line: "Run `eight76 guidance sync` in this repository and commit the result."
- Progress: "{k} of {n} repositories on revision {r}".

## L12 audit
- Tab: "Releases". Row: "{unit} {version} built with revision {r}{, behind by {k}}".

## L13 Git-canonical
- CLI help: `eight76 guidance publish-from-repo [--path .agents]   Publish rules from this canonical repository to 876`.
- Output: "Published {n} rules from {repository}@{sha7}; {m} unchanged."

## L14 versioned reference
- Selector label: "Version". Default option: "{version} (in production)". Other: "main (unreleased)".
- Diff heading: "Changes since {version}". Breaking marker: "Breaking".

## L15 System map
- Toggle: "Show live versions". Node badge: "prod {version}". Edge flag: "{consumer} is {k} behind".

## L16 portal
- Tab: "Releases". Empty: "No releases to show yet." Pill: "Shipped in {unit} {version}".

## L17 Goal
- Tab: "Release order". Row: "Step {n}: {unit} · {stage}". Flag: "Deployed before its producer {producer}".

## S0 per-product AGENTS.md

Template for `apps/<product>/AGENTS.md` (the orchestrator fills `<…>` from the Phase 17 report before launch):

```
# <Product> agent routing

You are working on <Product> only. The root AGENTS.md still applies.

- Code: apps/<product>, packages/<product-package>. Shared packages it uses: <list>. Do not edit shared packages
  from a <Product> task; open an Issue in the owning Project (see docs/packages.md).
- Rules to read first: <three to six rule paths from .agents/rules that this product's work matches>.
- Releases: add a changeset for <product-unit> and for any package you change (.agents/rules/releases.md).
- A sparse checkout of this product: scripts/sparse/<product>.txt.
```
