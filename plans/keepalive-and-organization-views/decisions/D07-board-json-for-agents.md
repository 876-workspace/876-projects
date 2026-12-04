# Board JSON is for agents

## Context
`eight76 fleet board --json` returns machines, orchestrators, observed processes and requests, with full 64-character account hashes, config paths and lease ids. It has no owner, no claims and no time of generation. People use the live view, not the board.

## Decision
The board JSON gains `generatedAt`, `ownerUserId` and `ownerName` on every orchestrator and request, and a top-level `claims[]` (`issueIdentifier`, `executionId`, `ownerName`, `claimedAt`, `expiresAt`). Account references are shortened to 12 characters, and `leaseId`, `attemptNumber` and config paths are dropped. Each machine gets `freeMemoryMb`, `slotsFree` and `acceptingWork`. The text form stays short for terminals.

## Consequences
Agents decide where to launch and what is taken from one call.
