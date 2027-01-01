# Repairs from the reviews

Issues: PROJ-1657, PROJ-1658, PROJ-1629, PROJ-1656, PROJ-1659. Report: `reports/16-repairs-from-the-reviews.md`.

## Objective

The points that the reviews of phases 1, 2 and 6 found are repaired before the release.

## Scope

- `sdk/src/secret-shapes.ts`, `sdk/src/agent-activity.ts`
- `apps/api/src/modules/delivery`: `delivery.notice-service.ts`, `delivery.runtime-service.ts`, `delivery.managed-delegation-service.ts`, `delivery.controller.ts`, `delivery.execution-service.ts`
- `apps/api/src/modules/agent-sessions/agent-session.service.ts`

## Faults to repair

Each row is described in its Issue and in the assignment that the owner hands over. The repository is public, so the detail of a fault that is not yet repaired is not written here.

| Issue | Area |
| --- | --- |
| PROJ-1657 | The shared secret list |
| PROJ-1658 | Text of a notice about an exited worker |
| PROJ-1656 | Length of that text |
| PROJ-1629 | Free text of an agent session |
| PROJ-1659 | Rights over the parent of a session |

## Constraints

Rights never get wider. Each repair has a test that fails without it.

## Acceptance criteria

- [ ] Each fault of the table is repaired, or the report says why not, without detail that helps to misuse it.

## Verification

The changed test files, the database tests of the changed modules, and the typecheck of `sdk` and `apps/api`.
