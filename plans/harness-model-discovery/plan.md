# Delegation accepts and discovers the models each harness offers

Project: PROJ
Issue: PROJ-100

## Current behavior

`validateHarnessModel` in `cli/src/daemon/preflight.ts` rejects any model missing from a list built
from the compiled seed, a 24 hour cache and a listing probe that only opencode, agy and
command-code have. Codex can list its models with `codex debug models`, which is never called.

## Phases

### Phase 1
Unknown models warn instead of failing, Codex models are discovered, and the cache refreshes on
a miss, a version change or a login change.

### Phase 2
Discovered models reach the server catalog per machine and account.

### Phase 3
Progressive Docs written from the merged code and published to 876 Projects.

## Proof

Full diff review, regression tests, typecheck and lint, and a launch with a model id that the
build has never seen.
