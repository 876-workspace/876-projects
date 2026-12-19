# Contracts are software entities

## Context

`SoftwareEntity.kind` lacks endpoints, SDKs, SDK methods, types and errors. Coverage in `apps/api/src/modules/docs/docs.coverage.ts` counts entities, so undocumented endpoints and methods are invisible.

## Decision

Add the kinds `api-endpoint`, `sdk`, `sdk-resource`, `sdk-method`, `type` and `error`. Each discovered contract is an entity whether or not a page exists, anchored to a `SoftwareBinding` (`identityKey`, `contractFingerprint`). Relations `implements`, `raises` and `uses-type` link them. Removed contracts are marked `removed`, never deleted.

## Consequences

Coverage becomes "documented contracts over discovered contracts". Moving a method to another file keeps its entity because the binding identity is the symbol, not the line.
