# Goals can be deleted

Project: PROJ
Issue: PROJ-102

## Current behavior

DELETE /goals/:id, the service, the SDK method and the web route exist. Delete is a soft delete
that detaches child Goals. It does not check for Issues. MCP has no goal.delete and the Goal page
has no Delete action.

## Phases

### Phase 1
The API guards Goals that still have Issues, and the SDK and MCP expose a confirmed delete.

### Phase 2
The Goal page has a Delete action with a confirmation.

### Phase 3
Progressive Docs written from the merged code and published to 876 Projects.

## Proof

Full diff review, regression tests, typecheck and lint, then deleting a throwaway Goal after deploy.
