# Phase 12a: Settings pages for preferences

Size: M. Worker: Gemini (agy2). Index: `briefs/12-ui.md`. Depends on Phases 01 and 16 (accepted).

## Goal

Three settings surfaces are rendered from the preference definitions:
- **Settings → Agents & planning** (organization);
- a **Settings** section on the project settings page;
- **Settings → Personal → Agents** (the signed-in user).

Each shows the effective value, where it comes from and whether it is locked, and lets authorized people change or clear it. Proven by the component and route tests below.

## Context

- Settings navigation: `src/app/(app)/settings/_lib/settings-nav.ts` (groups `Personal`, `Workspace`, `Requests`, `Organization`; item shape `{ label, icon, availability, href, keywords, requires: { module, permission } }`). Rendering: `settings-nav.tsx`.
- Page pattern: `src/app/(app)/settings/delivery/page.tsx` (`requireAppAccess`, `requireProjectsContext`, `projects` client from `@/lib/clients/projects`, `ProjectsPageHeader`, `ProjectsNotice`).
- Mutation pattern: `src/app/api/modules/[module]/route.ts`. It calls `requireApiPermission('settings.edit')`, which returns `{ orgId, userId }`, then calls the SDK with `{ actorUserId: access.userId }` and redirects. `requireApiPermission` lives in `src/lib/auth/api-permission.ts`; check whether a variant without a permission exists for personal settings (`requireApiAccess` or similar). If not, use `requireProjectsContext()` and the session user.
- Project settings page: `src/app/(app)/projects/[projectId]/settings/page.tsx` (51 lines).
- SDK `preferences` resource (01c): `list(org, { projectId, teamIds, userId, keys })`, `set(org, key, body)`, `clear(org, key, query)`, `definitions(org)`. **It does not yet send actor headers.** In this brief, add an options argument `{ actorUserId?: string; actorPermissions?: string[] }` to `set` and `clear` that sends `x-actor-user-id` and `x-actor-permissions` (comma-joined), following `sdk/src/resources/modules.ts`. The API (01c) authorizes `user` scope by `x-actor-user-id` and other scopes by `settings.edit` in `x-actor-permissions`. The web route has already verified `settings.edit` with `requireApiPermission`, so it attests `actorPermissions: ['settings.edit']` on organization and project writes and sends no permissions on personal writes.
- Definition fields (`GET /preferences/definitions`): `key, description, scopes, group, label, enforced, agentVisible, agentLabel, requiresFeature, default, jsonSchema`. Resolved values: `{ key, value, source, sourceScopeId, lockedBy, revision, enforced }`.
- Form controls by schema (decide from `jsonSchema`):
  - `enum` → a select;
  - `boolean` → a switch;
  - `integer` or `number` → a number input with min and max;
  - string → a text input;
  - arrays of model selectors, `usage.budget`, `liveView.include` and brief-size limits → a JSON textarea validated server-side (an acceptable first version).

  Existing design-system primitives live in `src/design-system/`. Reuse them; check `src/app/(app)/settings/modules/page.tsx` for a form example.

## Scope

You may change only:

- `sdk/src/resources/preferences.ts` (actor options)
- `src/features/preferences/` (new: `preference-form.tsx`, `preference-row.tsx`, `source-label.ts`, tests)
- `src/app/(app)/settings/agents/page.tsx` (new)
- `src/app/(app)/settings/personal-agents/page.tsx` (new)
- `src/app/(app)/projects/[projectId]/settings/page.tsx` (one section)
- `src/app/api/preferences/[key]/route.ts` (new: POST set and clear)
- `src/app/(app)/settings/_lib/settings-nav.ts` (two items)

## Steps

1. **SDK options** as described in Context.
2. **`source-label.ts`**: `sourceLabel(p: ResolvedPreference): string` returns exactly:
   - `Default` for `default`;
   - `Organization` for `organization`;
   - `Team` for `team`;
   - `This project` for `project`;
   - `You` for `user`;
   - `Your plan` for `edition`.

   It appends ` · locked` when `lockedBy` is set.
3. **`PreferenceForm`** (server component plus a small client part for the submit). Props: `{ definitions, values, scope: { type: 'organization' | 'project' | 'user'; id: string; projectId?: string }, canEdit: boolean, returnTo: string }`.
   - Group by `group`, with group headings `Planning`, `Writing`, `Delegation`, `Usage` and `Live view`.
   - Show only definitions whose `scopes` include `scope.type`.
   - Each row shows the label, description, control (disabled when `!canEdit` or `lockedBy` is set), the source label, and a "Reset" button when the value's source equals the current scope.
   - Submit posts a form to `/api/preferences/<key>` with `scopeType`, `scopeId`, `value` (JSON-encoded), `expectedRevision` (the current revision when the source equals the current scope, else `0`), `projectId`, `action` (`set` or `clear`) and `returnTo`.
4. **Route** `src/app/api/preferences/[key]/route.ts` (POST):
   - for `scopeType === 'user'`: get the session user with the module-access helper, require `scopeId === userId`, and call the SDK with `{ actorUserId: userId }`;
   - otherwise `requireApiPermission('settings.edit')` and `{ actorUserId, actorPermissions: ['settings.edit'] }`.
   - `action === 'clear'` calls `clear`.
   - On an API error, redirect to `returnTo?error=<encoded message>`; on success, redirect to `returnTo`.
   - The page shows `?error` with `ProjectsNotice`.
5. **Pages**:
   - `/settings/agents`: title `Agents & planning`, description `How agents plan, write, delegate and use AI in this organization. Your own instructions and repository instructions always come first.` Organization scope; `canEdit` = the access has `settings.edit`.
   - `/settings/personal-agents`: title `Your agent settings`, description `Personal choices within what your organization allows.` User scope.
   - Project settings: a section `Agents & planning` with project scope; `canEdit` = `settings.edit`.
   - These titles and descriptions are user-facing; copy them exactly.
6. **Nav**: in `Personal`, add `{ label: 'Agents', icon: 'preferences', availability: 'available', href: '/settings/personal-agents', keywords: ['ai', 'models', 'features', 'usage'], requires: { module: 'projects', permission: 'projects.view' } }`. In `Organization`, add `{ label: 'Agents & planning', icon: <the icon used by 'Modules'>, availability: 'available', href: '/settings/agents', keywords: ['ai', 'plans', 'briefs', 'models', 'budget'], requires: { module: 'projects', permission: 'settings.view' } }`. Check that `settings.view` exists in the permission catalog (it does: `settings` actions `view`, `edit`).

## Tests to write

1. `sourceLabel`: every source, and the locked suffix.
2. `PreferenceForm`:
   - renders only definitions for the scope;
   - shows controls by schema type;
   - disables locked rows;
   - "Reset" appears only for values set at this scope.
3. Route: a personal write for another user id is refused (403, with no SDK call); an organization write without `settings.edit` is refused; a success passes the right actor options (mock the SDK).
4. SDK: `set` with options sends both headers.

## Done when

- `pnpm exec vitest run src/features/preferences src/app/api/preferences` passes (from the repository root). Observed.
- `pnpm --filter @876/projects exec vitest run src/resources` passes. Observed.
- Web types: not checked on this host. Re-read the props and nullability.

## Report

`plans/preferences-and-planning-records/reports/12a-settings-ui-report.md`.
