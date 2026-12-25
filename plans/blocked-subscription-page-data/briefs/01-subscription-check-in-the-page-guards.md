# Subscription check in the page guards

Issue: PROJ-1355 · Report: `plans/blocked-subscription-page-data/reports/01-subscription-check-in-the-page-guards.md`

## Objective

A page never returns an organization's data when the signed-in frame would refuse that organization.

## Current code

`src/app/(app)/_components/signed-in-frame.tsx` checks the subscription:

```ts
if (accessStatus === 'blocked') redirect('/no-access')
if (accessStatus !== 'active' && accessStatus !== 'trialing') {
  if (role === 'super-admin' || role === 'admin') redirect('/onboarding')
  redirect('/no-access')
}
```

`requireProjectsContext` in `src/lib/auth/require-projects-context.ts` does not. `requireAppPermission` and `requireAppAccess` call it, so they don't check either.

## Requirements

- [ ] The rule above lives in one place, and both the frame and `requireProjectsContext` use it. Don't copy it.
- [ ] `requireProjectsContext` behaves like this:

| `accessStatus` | `role` | Result |
| --- | --- | --- |
| `active`, `trialing` | Any | Returns the context |
| `blocked` | Any | `/no-access` |
| `none` | `admin`, `super-admin` | `/onboarding` |
| `none` | Any other | `/no-access` |

- [ ] The checks for signed-out, no organization and unavailable stay as they are and run first.
- [ ] No redirect loop. `/onboarding`, `/no-access`, `/unavailable`, `/register`, `/auth/complete` and `/w/[key]` must not end up behind the new check. Name how each reads its context in the report.
- [ ] List every caller of `getProjectsContextResult` and `getCrmContext` under `src` that reads or returns organization data without checking `accessStatus`, including `src/lib/metadata/record-titles.ts`, `src/lib/personalization/list-view.ts`, `src/lib/auth/api-permission.ts`, `src/lib/auth/app-access.ts` and `src/features/*/data/action-client.ts`. Repair those that can send data to a refused organization. A title reader returns its generic title; it does not redirect. Write the whole list in the report, with what you did for each.
- [ ] No new network read: `accessStatus` is already in the context.

## Tests

- In `src/lib/auth/require-projects-context.test.ts`: the four rows of the table through `requireAppAccess`, with a check that `resolveAccessContext` is not called when the organization is refused. See the cases fail first.
- The mock context there has no `accessStatus`. Add `accessStatus: 'active'` and a role to mocks that need them. Never weaken an assertion.
- One case for each other caller you repair.

## Constraints

- Follow `AGENTS.md`. Change nothing the requirements don't name. Change no screen.
- Don't commit, push, switch branches or start other agents. Leave the changes in the worktree.
- Port 5432 on this machine is a live database. Never connect to it.
- If a requirement can't be met as written, stop that part and say why in the report.

## Verification

- `pnpm exec vitest run --config vitest.config.ts src/lib/auth "src/app/(app)/layout.test.tsx" src/lib/metadata src/app-host`, plus the tests of each file you changed
- `NODE_OPTIONS=--max-old-space-size=4096 pnpm exec tsc --noEmit`

## Deliverables

The uncommitted change, and the report with the list of callers and one row per check: the command and the result you saw.
