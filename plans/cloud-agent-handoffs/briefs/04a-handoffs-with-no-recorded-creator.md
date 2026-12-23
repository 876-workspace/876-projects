# Handoffs with no recorded creator in the Mine filter

Report: `plans/cloud-agent-handoffs/reports/04a-handoffs-with-no-recorded-creator.md`

## Objective

With Mine selected on the Agents page, a handoff with no recorded creator is shown, and the repository's instructions name the right repository.

## Scope

- `src/features/agents/handoffs/handoff-status.ts`
- `src/features/agents/handoffs/handoff-status.test.ts`
- `src/features/agents/agents-page.handoffs.test.tsx`
- `AGENTS.md`, lines 3 to 5 only

## Requirements

### 1. Filter

A handoff made with a service key has `createdByUserId: null`. `filterHandoffs` ends with:

```ts
(filters.createdByUserId === null ||
  handoff.createdByUserId === filters.createdByUserId)
```

`groupSessionsByUser` in `src/features/agents/fleet/group-by-user.ts` gives a session with no recorded user to the viewer (`session.userId ?? viewer.id`). Do the same here:

| Filter `createdByUserId` | Handoff `createdByUserId` | Shown |
| --- | --- | --- |
| `null` (everyone) | anything | yes |
| `user_1` | `user_1` | yes |
| `user_1` | `null` | yes |
| `user_1` | `user_2` | no |

Correct the comment on `HandoffFilters.createdByUserId` to match.

### 2. Tests

- `handoff-status.test.ts`: one case for each row of the table.
- `agents-page.handoffs.test.tsx`: with Mine selected, a handoff with no creator is on the page and one made by another user is not. Correct any existing case that expects the old behaviour.

### 3. Repository name

The first paragraph of `AGENTS.md` names `raheemja/876-projects` as the source of truth and calls `876-workspace/876-projects` retired. It is the other way round since 2026-12-19. Replace the first three sentences with exactly:

```text
This standalone repository, `876-workspace/876-projects` on GitHub, is the only source of truth
for **876 Projects**. Open every branch and pull request here. `raheemja/876-projects` is an old
copy: never push or open pull requests there.
```

Leave the rest of the paragraph as it is.

## Constraints

- Change nothing else. Do not commit, push or switch branch.

## Out of scope

The API, the SDK, the cards and the failing Docs tests, which are fixed on another branch.

## Verification

```bash
pnpm exec vitest run --config vitest.config.ts src/features/agents
pnpm exec tsc --noEmit
pnpm exec eslint src/features/agents
```

If the typecheck reports missing generated types, build or generate them as the repository's scripts do, and say so.

## Deliverables

The changes, the tests and the report with the exact result of each command.
