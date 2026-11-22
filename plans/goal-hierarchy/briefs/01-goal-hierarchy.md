# Add parent Goals with rolled-up progress

Read plans/goal-hierarchy/plan.md and implement it fully in this repository.

Start points: apps/api/prisma/schema/work-structure.prisma (model Goal),
apps/api/src/modules/work-structure/ (goal-details.*, work-structure.service/schemas/serializers),
sdk/src/goal-details.ts and sdk/src/types.ts, mcp/src goal handlers,
src/features/projects/goal-detail.tsx.

Rules: pnpm only. Write the Prisma migration file but do not apply it to any database.
Do not commit, push or deploy. Add tests for parent validation and rollup.
Run only scoped tests and the api typecheck. Write your report to
plans/goal-hierarchy/reports/01-goal-hierarchy-report.md: changed files, checks run with
results, anything left open.
