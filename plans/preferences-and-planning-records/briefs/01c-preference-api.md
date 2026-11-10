# Phase 1c: Preference API (permissions, revisions, locks, audit, agent preferences)

Size: M. Worker: **Claude Code Sonnet subagent, medium effort** (authorization code). Parent: `briefs/01-preference-registry.md`, sections "Writes, revisions, audit and permissions" and "Reads". Depends on 01a and 01b (accepted).

## Goal

The preferences API enforces who may change which setting, rejects stale and lock-violating writes, audits every change, announces changes to running agents, serves the catalog, and adds agent-visible settings to `guidance_resolve`. Proven by the API service tests below.

## Context

- `apps/api/src/modules/preferences/`: `preferences.routes.ts` (four routes, `requireInternalKey`), `preferences.controller.ts`, `preferences.service.ts` (`list`, `retrieve`, `set`, `clear`, private `resolveContext`), `preferences.repository.ts` (`listValues`, `upsertValue`, `removeValue`, `leadTeamId`, `teamInTenant`, `projectInTenant`), `preferences.service.test.ts` (mocks the repository; includes `it('ships an empty catalog')`, which must be replaced), `index.ts`.
- `apps/api/src/http/session-auth.ts`: `requireInternalKeyOrSession(requirement)` and `getSessionUserId(res)`. Pattern for the acting user: `getSessionUserId(res) ?? req.header('x-actor-user-id')` (`apps/api/src/modules/module-state/module-state.routes.ts`, lines 36–50). On the session path, the guard writes Core's permissions into `x-actor-permissions` (comma-separated); internal callers attest it.
- `apps/api/src/modules/guidance/guidance.repository.ts`: private `bumpVersion(tx, organizationId, at)` and `versionKey`.
- `apps/api/src/modules/guidance/guidance.service.ts`: `resolve(organizationId, input)` (lines ~119–199). `projectId` is computed at line ~150.
- SDK after 01a/01b: scope `user`, `expectedRevision`, `resolvedPreferenceSchema` with `revision` and `enforced`, `preferenceAuditSchema`, `PREFERENCE_CATALOG`, `resolvePreference(def, rows, { organizationId, projectId, teamIds, userId })`.
- `sdk/src/resources/preferences.ts`: `createPreferencesResource(runtime)` with `list`, `retrieve`, `set`, `clear`.
- `apps/api/src/http/errors.ts`: registry. Add the four Phase 01 codes from `plans/preferences-and-planning-records/guidance/errors.md`, with exact messages and statuses.

## Decisions that apply

- D02: "`user` (scopeId = userId; only that user reads and writes it)". "Broader locks win." "`PreferenceValue` gains `revision`, an audit table, and optimistic concurrency."
- D03: "A preference write advances the org `GuidanceVersion`."
- Principle 3 (plan §5): "Preferences are not permissions." Reading a setting never grants anything.

## Scope

You may change only: `apps/api/src/modules/preferences/**`, `apps/api/src/modules/guidance/guidance.repository.ts` (add one export), `apps/api/src/modules/guidance/guidance.service.ts` (`resolve` only), `apps/api/src/modules/guidance/*.test.ts` (only to add the `preferences` expectation or mock), `apps/api/src/http/errors.ts`, `sdk/src/resources/preferences.ts`, and its test if one exists.

## Security boundaries

- Actor: `userId = getSessionUserId(res) ?? req.header('x-actor-user-id')?.trim() ?? null`, `permissions = (req.header('x-actor-permissions') ?? '').split(',').map((p) => p.trim()).filter(Boolean)`.
- **Write `user` scope:** allowed only when `actor.userId !== null && actor.userId === input.scopeId`. Otherwise `projects/preference-forbidden`.
- **Write other scopes:** allowed when `actor.userId === null` (a service caller, for example Console) **or** `permissions.includes('settings.edit')`. Otherwise `projects/preference-forbidden`.
- **Read with `userId` in the query:** allowed when `actor.userId === null` or `actor.userId === query.userId`. Otherwise `projects/preference-forbidden`. Never return another user's personal rows.
- `locked: true` only on `organization` or `team` scope; otherwise `projects/preference-scope-invalid`.
- Write paths never trust a `scopeId` that is not in the tenant (existing checks stay). For `user`, the scope id is the actor's own id, so no tenant lookup is needed.

## Steps

1. **Errors.** Add `projects/preference-revision-conflict` (409), `projects/preference-forbidden` (403), `projects/preference-locked` (409) and `projects/preference-profile-unknown` (404) with the exact messages in `guidance/errors.md`. Place them after `projects/preference-value-invalid`.

2. **Guidance version.** In `guidance.repository.ts`, export:

```ts
/** Advance the organization's guidance version (preference writes reuse the signal). */
export async function bumpGuidanceVersion(organizationId: string) {
  const at = BigInt(Math.floor(Date.now() / 1000))
  await prisma.$transaction((tx) => bumpVersion(tx, organizationId, at))
}
```

3. **Repository.** Replace `upsertValue` and `removeValue` with transactional versions that also write `PreferenceAudit` rows (id `prefaud_${randomUUID()}`):
   - `upsertValue(input & { expectedRevision?: number; actorUserId: string | null; actorAppId: string | null })` returns `{ conflict: true; revision: number } | { conflict: false; value: PreferenceValue }`. Inside `prisma.$transaction`, read the existing row by the unique key.
     - If `expectedRevision` is given and (row exists ? `row.revision` : `0`) ≠ `expectedRevision`, return `{ conflict: true, revision: row?.revision ?? 0 }`.
     - Otherwise create with `revision: 1` or update with `revision: { increment: 1 }`.
     - Insert an audit row `{ action: 'set', previousValue: row?.value ?? null, value, locked, revision: <new revision>, actorUserId, actorAppId, createdAt: now }`.
   - `removeValue(input & { expectedRevision?: number; actorUserId; actorAppId })` returns `{ conflict: true; revision } | { conflict: false; cleared: boolean }`. Same conflict rule; when no row exists, return `{ conflict: false, cleared: false }` without auditing. Otherwise delete and insert an audit row `{ action: 'clear', previousValue: row.value, value: null, locked: row.locked, revision: row.revision }`.
   - `toValue` includes `revision`.
   - `listValues(organizationId, keys?, scope?)` gains an optional third parameter `{ excludeUserIdsOtherThan?: string | null }`. When given, it filters out `user` rows whose `scopeId` differs. With `null`, it drops all user rows.

4. **Service.** Change the signatures to take an `actor: { userId: string | null; permissions: readonly string[]; appId: string | null }`:
   - `list(organizationId, context, actor, definitions?)`: read check (security rule above). Pass `userId` into the resolver context. Fetch rows with `listValues(org, keys, { excludeUserIdsOtherThan: context.userId ?? null })`. If `context.keys` is given, resolve only those keys; return `projects/preference-unknown` if any key is unknown.
   - `retrieve(organizationId, key, context, actor, definitions?)`: same read rules.
   - `set(organizationId, key, input, actor, definitions?)`, in this order:
     1. Existing checks: definition, scope allowed, organization scopeId equals org, team/project in tenant.
     2. The security rule.
     3. Locked only on organization/team.
     4. Schema parse.
     5. Lock check (below).
     6. `upsertValue`.
     7. Map a conflict to `projects/preference-revision-conflict` with `{ revision }`.
     8. `bumpGuidanceVersion(organizationId)`.
     9. Return the value.
   - `clear(organizationId, key, input, actor, definitions?)`: definition check, then the security rule, then `removeValue`, conflict mapping and `bumpGuidanceVersion` when cleared.
   - **Lock check** (`assertNotLocked`). Load rows for the key with `listValues(org, [key], { excludeUserIdsOtherThan: null })`. Collect the ancestors of the target scope:
     - `team` → the organization row;
     - `project` → the organization row and the project's lead team row (`leadTeamId`);
     - `user` → the organization row, plus, when `input.projectId` is given (a new optional field read from the request body by the controller, not part of the stored row), the lead team and project rows.

     If any ancestor row is `locked`, return `projects/preference-locked` with `{ lockedBy: <its scopeType> }`. Organization writes never hit a lock.

   - New `definitions()`: returns `preferenceDefinitions.map(d => ({ key, description, scopes, group, label, enforced, agentVisible, agentLabel: d.agentLabel ?? null, requiresFeature: d.requiresFeature ?? null, default: d.default, jsonSchema: z.toJSONSchema(d.schema) }))`. If `z.toJSONSchema` throws for a schema with `refine`, wrap it in `try` and return `null` for that key's `jsonSchema`. Record it in your report.
   - New `agentPreferences(organizationId, projectId: string | undefined)`: resolves only `agentVisible` definitions with `{ organizationId, projectId, teamIds: [lead team] }` and no `userId`. Rows come from `listValues(org, keys, { excludeUserIdsOtherThan: null })`. It never throws: on any error, return `[]`.

5. **Controller and routes.**
   - Every route uses `requireInternalKeyOrSession({})` instead of `requireInternalKey`.
   - Add `GET /preferences/definitions`, registered **before** `GET /preferences/:key`.
   - The controller builds the actor as in "Security boundaries". `actor.appId` = `res.locals.projectsAuth?.role === 'service' ? 'service' : null` (the existing locals do not carry the app id; do not invent one).
   - `contextQuery` gains `userId` (optional string) and `keys` (comma-separated, like `teamIds`).
   - The set body accepts an extra optional `projectId` used only for the lock check: parse it with `z.object({ projectId: z.string().min(1).optional() }).parse(req.body)` before passing the rest to `preferenceWriteInputSchema`. Strip `projectId` before that `strict` parse.
   - The clear query accepts `expectedRevision` (number) in addition to scope.
   - Remove the `authorizeProjectsScope(req, 'projects.platform.manage')` calls; the security rule replaces them.

6. **Guidance resolve.** In `guidance.service.ts` `resolve()`, after `result.version = …`, add `result.preferences = await agentPreferences(organizationId, projectId)`. Import it from `../preferences/index.js` (export it there).

7. **SDK resource.** In `sdk/src/resources/preferences.ts`:
   - `list` accepts `{ projectId?, teamIds?, userId?, keys? }`. Arrays are sent comma-joined.
   - `set` body passes `expectedRevision` and optional `projectId`.
   - `clear` passes `expectedRevision`.
   - Add `definitions(organizationId)` → `GET …/preferences/definitions`.
   - Follow the file's existing request and parse style exactly.

## Tests to write

Update `preferences.service.test.ts`. The repository mock must model `revision`, conflicts and audit calls.

- Replace "ships an empty catalog" with "ships the catalog": `preferenceDefinitions.length === 22`.
- A user may set their own `writing.style`, but not another user's (`projects/preference-forbidden`).
- A session user without `settings.edit` cannot set organization scope. With it they can, and a service actor (userId null) can.
- `expectedRevision: 0` on a new row succeeds, and `expectedRevision: 1` against a row at revision 2 returns `projects/preference-revision-conflict`.
- A project write when the organization row is locked returns `projects/preference-locked` with `lockedBy: 'organization'`.
- `locked: true` on project scope returns `projects/preference-scope-invalid`.
- Every successful set and clear calls `bumpGuidanceVersion` once (mock it) and writes one audit row.
- A read with `userId` of another user is forbidden, and a read without `userId` never returns user rows.
- `agentPreferences` returns only agent-visible keys and `[]` when the repository throws.
- `definitions()` returns 22 entries, each with a `jsonSchema` (object or null).
- In the existing guidance service test file, assert that `resolve` returns a `preferences` array (mock `agentPreferences`).

## Done when

- `pnpm --filter @876/projects-api exec vitest run src/modules/preferences src/modules/guidance` passes. Observed.
- `pnpm --filter @876/projects exec vitest run src/resources` passes. Observed.
- API types: not checked on this host. Re-read the changes for BigInt/number and `await`.
- Only files in Scope changed.

## Not in this brief

MCP (01d). UI (Phase 12). Delegation enforcement (Phase 06).

## Report

`plans/preferences-and-planning-records/reports/01c-preference-api-report.md`. Fill `worker` with `harness: claude-code`, `account: claude2`, `model: sonnet`, `effort: medium`.
