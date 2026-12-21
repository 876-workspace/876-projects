# Projects API typecheck on main

Issue: PROJ-1130. Branch: `fix/projects-api-typecheck` from `main`.

## Summary

`tsc --noEmit` in `apps/api` on main (`3cc9e6e`, after `pnpm generate`) reports 267 errors, measured on powerhouse 2026-12-21. At `74c1e25d5`-era main it was 5. Merges landed without a full API typecheck because hz-main cannot run it (the OS kills tsc). Largest files: `delivery/__tests__/delivery.publication-refresh.integration.test.ts` (29), `reviews/reviews.service.test.ts` (26), `delivery/__tests__/delivery.decision-service.test.ts` (20), `guidance/guidance.service.test.ts` (18), `reviews/reviews.controller.ts` (12), `reviews/reviews.service.ts` (10), `projects/project-verification.service.ts` (8); also `agent-sessions/agent-session.service.ts`, `agent-capture`, `behaviour/daily-review.service.ts`, `code/code.verification.ts`, `issues/issue-retention.worker.ts`, `providers/hosted-package.ts`, `providers/provider-ids.test.ts`, `http/__tests__/review-11-route-access.test.ts`.

## Phases

- Phase 1: zero API typecheck errors. Brief `briefs/01-zero-api-typecheck-errors.md`.
