# Pinned supported Rex versions

## Context

Rex reports `api: revision 31 (supports 0 to 31)` in version 1.0.1 (2026-12-03). The API changes between releases.

## Decision

`runtimes/rex-config.ts` holds a supported API revision range, starting at 31 to 31. A version guard modelled on `createT3VersionGuard` (`t3-probe.ts`) refuses an unsupported server with a clear message and the process runtime keeps working. Rex is never bundled or installed by Projects; licence and redistribution terms are recorded in Phase 1.
