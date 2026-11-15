---
id: D01
status: accepted
date: 2026-11-15
---

# D01: Everything is v0

## Context

The user: "everything, manifest, provision etc all must be version 0, no v1, v2, no backward compatibility." The
repositories use "version" for four different things (plan §4).

## Decision

- **Software versions** (packages, apps, services, CLI, MCP) are SemVer `0.MINOR.PATCH` with optional prerelease. No
  first-party unit reaches `1.0.0` without its own recorded Decision.
- **Contract versions** (manifest formats, provisioning formats, schema versions, policy formats)
  are `0` or absent. Each contract has one shape. Changing it is a clean cut: migrate stored data forward, change the
  code, delete the old reader. No `if (version < n)`, no dual readers, no aliases.
- **Revision counters** (a record's edit count, the guidance publication counter, a layout's `version: 1`, an event's
  `lifecycleVersion`) are not versions and stay.
- **History** is never rewritten: Prisma migration folders, existing tags such as `portfolio-split-2026-10-20` and
  `backup/live-view-v2-combined`, and published artifacts.
- The HTTP route prefix `/v1/` is the API route version and stays (D02).
- Names follow the same rule: no `V1`/`V2` suffix in types, tools, files, flags or docs.

## Why

The platform is pre-release. Version ladders and dual readers are compatibility code with no users to protect.

## Consequences

Phases 03 and 04 remove every finding in plan §9. `.agents/rules/unversioned-defaults.md` is rewritten from
`guidance/rule-versions.md` in both repositories.
