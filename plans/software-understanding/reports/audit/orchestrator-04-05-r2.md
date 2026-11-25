# Orchestrator findings on the Phases 4 and 5 second fix round (25 November)

Read: session-auth.ts, delivery.worker-authorization.ts, delivery.controller.ts, the Phase 3 migration fold, delivery.repository.ts added code. Item 8 (actor header) holds: `role: 'service'` is set only in http/internal-auth.ts:197 behind `projects.platform.manage`.

## Should fix
1. `delivery.repository.ts` `isPlanCompleted` returns true when ANY Run of the Plan is completed. A Plan can have several Runs (`Run.planId` is not unique, delivery.prisma:70). After Run 1 completes, a retry Run 2 of the same Plan is refused `422 plan/completed` on `createPhaseBrief`, `updateBrief`, `addBriefNote`, `resolveBriefNote`, `deleteBrief` for phase-only Briefs, which defeats D06 (retries are attempts on the same Brief). Use the Plan's own status only (or: completed only when no Run of the Plan is open). Test: Plan with completed Run 1 and open Run 2 still allows a note and an edit on its phase Brief.

## Third round (orchestrator read of B1)
2. `20261125040000_delegation_token_brief_scope/migration.sql` adds `brief_id` and `phase_id` to `projects_delegation_tokens` as plain TEXT: no composite tenant foreign keys and no index, against plan section 5 conventions. Add `(tenant_id, brief_id)` and `(tenant_id, phase_id)` foreign keys (ON DELETE SET NULL or RESTRICT, say which) and check `pnpm check:database` lists no new baseline entry.
3. Confirm an unattached plain worker with no `briefId`/`phaseId` in its grant can still do what it could before Phase 5 on a Brief in its own Run (or that no launcher creates such a worker): `delivery.worker-authorization.ts:818` now allows only Briefs with an attempt in its Run.
