# Brief: projects-mobile data layer fix + format helpers

You are a delegate. Do NOT commit, do NOT run git write commands, do NOT touch any file outside the list below.
Run ONE verification command at a time. Never write logs into the repo. Never add eslint-disable / `as any`.
Rules (read only these): .claude/rules/ai-code-quality.md, .claude/rules/testing.md (test standard), .claude/rules/naming.md.
Read budget: the 4 files named below, then write.

Working dir: /root/projects/876/apps/projects-mobile (Expo/React Native, vitest env `node`, TypeScript strict).

## Files you may edit/create
- src/api/keys.ts, src/api/keys.test.ts
- src/api/hooks.ts
- src/features/format.ts (new), src/features/format.test.ts (new)
Do not touch app/**, src/components/**, src/theme/**, src/auth/**.

## Task A — filters must be part of query keys (real bug)
`useProjects(session, query)` uses `scopeKeys.projects(org)` and `useIssues` uses `scopeKeys.issues(org, query)`.
- `useProjects` ignores `query` in its key, so changing search never refetches. Add a filters parameter:
  `scopeKeys.projects(org, filters?)` -> `[...all(org), 'projects', filters ?? null]`, BUT `scopeKeys.project(org, id)` and any
  `invalidateQueries({ queryKey: scopeKeys.all(org) })` must keep working (prefix matching). Keep list keys and detail keys
  from colliding (detail key currently `[...projects(org), id]`; make detail `[...all(org), 'projects', 'detail', id]`,
  and issue detail `[...all(org), 'issues', 'detail', ref]`, comments/… follow the issue detail key).
- Update every hook that uses these keys in src/api/hooks.ts (list hooks pass their `query`; detail hooks use detail keys;
  mutation `setQueryData`/invalidations must target the right keys). Do not change hook names or signatures otherwise.
- Update keys.test.ts to pin exact key arrays, including that two different filters give different keys, org isolation,
  and that a list key never equals a detail key.

## Task B — pure display helpers in src/features/format.ts (no React, no react-native imports)
Export exactly:
```ts
export function initials(name: string | null | undefined): string          // 'Raheem McDonald'->'RM', 'acme'->'A', ''/null->'?', max 2 letters, uppercase
export function formatDueDate(unixSeconds: number | null, nowUnixSeconds: number): string | null
  // null -> null; same day -> 'Today'; +1 day -> 'Tomorrow'; -1 -> 'Yesterday'; within next 6 days -> weekday ('Friday');
  // otherwise 'Oct 3' (same year) or 'Oct 3, 2027'. Use UTC calendar days and en-US, deterministic (no Date.now()).
export function formatRelativeTime(unixSeconds: number, nowUnixSeconds: number): string
  // <60s 'now'; <60m '5m'; <24h '3h'; <7d '2d'; else 'Oct 3' (same year) / 'Oct 3, 2027'. Future/negative diffs clamp to 'now'.
export type IssueStatusTone = 'todo' | 'active' | 'done' | 'canceled'
export function statusTone(category: string | null | undefined, key: string): IssueStatusTone
  // Prefer workflow-state `category` ('unstarted'|'backlog'->todo, 'started'->active, 'completed'->done, 'canceled'->canceled);
  // when category missing infer from key substrings: 'done'|'complete'|'closed'->done, 'progress'|'started'|'review'|'doing'->active,
  // 'cancel'|'wont'->canceled, anything else -> todo. Case-insensitive.
export function humanizeKey(key: string): string  // 'in-progress'|'in_progress' -> 'In progress'; 'todo' -> 'Todo'
export type PriorityLevel = 'none' | 'low' | 'medium' | 'high' | 'urgent'
export function priorityRank(priority: string): number // urgent 4, high 3, medium 2, low 1, none/unknown 0
```
Tests (src/features/format.test.ts): ≥ 30 `it()` cases, every branch, boundaries (59s/60s, 59m/60m, 23h/24h, 6d/7d, midnight
rollovers, year boundary, null/empty/whitespace/unknown inputs). Use fixed unix constants; no real time.

## Verification (run yourself, one at a time, foreground)
pnpm --filter @876/projects-mobile typecheck
pnpm --filter @876/projects-mobile test
grep -rn "eslint-disable\|as any" src/api src/features   # must print nothing

## Report (required) -> plans/sep/29-projects-mobile-ios-design/reports/codex/2026-09-29-data-layer-and-format.md
Files changed + reason, counted number of `it()` cases added per file, exact final key shapes, verification output, anything unverified.
