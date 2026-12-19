# Propose writes drafts, manage publishes

## Context

Workers hold `documentation.propose` by default (`WORKER_CAPABILITIES` in `sdk/src/agent-authority.ts`). Since PROJ-329, documentation Briefs write with it. Implementation Briefs cannot write docs at all: `documentationBriefWriteCapability` (`mcp/src/authorization.ts`) and the `POST /projects/:projectId/docs/units` rule (`apps/api/src/modules/delivery/delivery.worker-authorization.ts`) both require `briefKind === 'documentation'`. When a propose-only worker writes, the batch publishes at once unless approval is on.

## Decision

Any worker with `documentation.propose` writes docs for its project. Writes made with `documentation.propose` alone stay Run drafts (`state: 'draft'`, `runId` set) and are promoted by `reconcilePostMerge` after merge. `documentation.manage` publishes directly.

## Consequences

Unmerged work is never published by a worker. The orchestrator or post-merge reconcile publishes.
