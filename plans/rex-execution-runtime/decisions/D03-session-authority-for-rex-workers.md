# Session authority for Rex workers

## Context

`RUNTIME_AUTHORITIES` is `projects`, `external`, `observed`. In `engine.ts`, `external` carries the T3 meaning: another runtime owns the work. `ownedByOtherProcess` (`engine.ts:1003`) compares the bound pid when authority is `projects`.

## Decision

Workers the daemon launches through Rex bind with provider `rex` and authority `projects`: Projects decides cancel and finalize. Blocks only observed (Phase 3) bind with authority `observed`. `external` is not used for Rex.

## Consequences

If Rex does not expose the harness pid (Phase 1 answers this), the wrapper writes the pid to the exit-file directory so `ownedByOtherProcess` keeps working.
