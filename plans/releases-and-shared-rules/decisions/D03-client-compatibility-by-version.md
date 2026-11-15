---
id: D03
status: accepted
date: 2026-11-15
---

# D03: Client compatibility compares package versions

## Context

`sdk/src/client-compat.ts` embeds an integer `PROJECTS_CLIENT_CONTRACT = 1` and the API serves clients at or above
`MIN_SUPPORTED_CLIENT_CONTRACT = 1`. Pinning the integer to 0 for ever would disable the outdated-client check, which
is useful.

## Decision

- Remove `PROJECTS_CLIENT_CONTRACT`, `MIN_SUPPORTED_CLIENT_CONTRACT` and the `x-projects-client-contract` and
  `x-projects-min-client-contract` headers.
- Clients send their package version in `x-projects-client-version` (`0.x.y`, from their `package.json` at build).
- The API holds `MIN_CLIENT_VERSION` (a `0.x.y`, one constant in the SDK) and answers `projects/client-outdated` when a
  client's version is lower under SemVer comparison. Clients with no version stay `unidentified` and are served.
- The constant is raised in the same change that breaks older clients. During v0 that is a minor bump.

## Why

One number already says what a client speaks: its version. A second integer is a version ladder by another name.

## Consequences

Phase 03a. MCP's outdated message keeps its wording (`guidance/mcp-tools.md`).
