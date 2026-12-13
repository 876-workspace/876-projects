# Issues list sorted by close time

Plan: Home recently completed feed of closed issues across the organization, Phase 3. Independent of Phase 1.

## Objective

The Issues list can be sorted by close time, newest first, so the Home card's See all opens completed issues in the order the card shows them.

## Scope

Edit `apps/api/src/modules/issues/issues.schemas.ts` (`issueOrderSchema`), `issues.repository.ts` (`getOrderBy` and the list query), the SDK issue list types if they enumerate orders, the Issues list page under `src/app/(app)/issues/(list)/` and its sort control, their tests and the report file.

## Requirements

1. Add `completed` to `issueOrderSchema`: order by `completedAt` desc, nulls last, then id desc. Cursor pagination keeps working with this order.
2. Expose "Closed" as a sort option on the Issues list where the other orders are offered, and accept it from the URL.
3. Give Phase 2 a stable URL for "completed states, sorted by close time". Write it in the report.

## Constraints

Reuse the `(tenantId, completedAt)` index from Phase 1 when present; do not add another index.

## Verification

Repository or service tests for the new order and its cursor, and the Issues list sort test. Run only the issues module tests and the Issues list tests.

## Out of scope

Other sort options, the Home card.

## Deliverables

The code above and `plans/home-recently-completed-feed/reports/03-issues-list-sorted-by-close-time.md`.
