# Projects keeps its own copy of the adaptive layer

## Context

Console's adaptive layer lives in `apps/console/src/design-system/adaptive/` in the private 876 monorepo. 876 Projects is a separate public repository (raheemja/876-projects, AGPL-3.0) that does not depend on 876 monorepo packages. On 2026-12-19 the owner was offered three ways to keep the two apps looking the same: keep copying, publish one shared design-system package, or share only tokens and themes.

## Decision

Projects keeps its own copy of the layer in `src/design-system/adaptive/`, with the same file names, exports and props as Console's. No new package is published and Projects gains no dependency on the 876 monorepo.

## Rationale

The owner chose this ("keep copying", 2026-12-19). It keeps Projects standalone and publishable on its own, and needs no package release process.

## Alternatives considered

- One shared design-system package: one place to change, but the public repository would depend on a package that must be public too.
- Shared tokens and themes only: less duplication of visual values, same packaging problem on a smaller scale.

## Consequences

Each later Console change to the layer or to tokens must be copied into Projects. D03 makes that a recorded diff rather than a rewrite.
