# Enforcement modes and scope

## Context

`DOCS_GATES` (`off`, `contracts`, `all`) in `sdk/src/docs-rules.ts` mixes what must be documented with how strictly. `resolveEffectiveDocsGate` defaults to `off` when nothing is set.

## Decision

Two settings. Enforcement: `advisory` (gaps reported), `required` (affected contracts drafted and validated before the Issue closes), `strict` (also checked on the pull request). Scope: `contracts` or `all`. Organizations set floors; projects may only tighten. The default for 876 projects is `required` with scope `contracts`. Organizations may allow `disabled` per project.

## Consequences

The resolver replaces `resolveEffectiveDocsGate` and never falls back silently; an unset policy resolves to the organization default.
