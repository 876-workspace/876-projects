---
id: D07
status: accepted
date: 2026-11-15
---

# D07: A release unit is a Software entity; a Release is one version of one unit

## Decision

- A **release unit** is a Software entity of kind `application`, `service` or `package` that has a `ReleaseUnit` row
  (package name, repository, source path, distribution, tag prefix, release policy).
- A unit belongs to exactly one Project. A Project may own several units.
- The existing `Release` becomes **one version of one unit** (`releaseUnitId`, `version`), keeping its Issue links and
  page. Statuses become `draft | candidate | released | withdrawn` (clean cut from `planned | released | archived`).
- A launch that spans several units (a coordinated group, a marketing launch) is a **Goal** whose Issues and Releases are
  linked to it. No release-of-releases record.
- A repository move changes `repositoryId` and `sourcePath` only.

## Why

GitHub Releases, npm and app stores all version one thing at a time. Goals already group work toward a result (domain
model). Codex's ComponentRelease-inside-Release would be a second grouping model.

## Consequences

Phase 06a migrates any existing Release rows to a unit created per Project (pre-release data, no compatibility path).
