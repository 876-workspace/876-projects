---
title: WorkOS identity sync runbook
summary: Keeping WorkOS credentials and the Core 876 database aligned across deletes, membership mutations, webhooks, and drift recovery.
layer: operations
kind: runbook
sources:
  - apps/api/src/services/identity-sync.ts
  - apps/api/src/modules/workos-webhooks/workos-webhooks.service.ts
  - apps/api/src/modules/workos-webhooks/workos-webhooks.routes.ts
replaces:
  - /root/projects/876/docs/workos-sync.md
---

# WorkOS identity sync runbook

**Owner:** Core Identity (`apps/api`).

WorkOS is the **credential store** (existence, authentication, verification state); Core PostgreSQL is the **platform record** (roles, permissions, features, memberships, and profile references). Every WorkOS user, organization, and organization membership should correspond 1:1 with a local row linked by `users.workos_user_id`, `organizations.workos_organization_id`, and `memberships.workos_membership_id`.

## Trigger / Deploy

Synchronization runs continuously through two paths:

1. **Outbound lifecycle helpers (`apps/api/src/services/identity-sync.ts`):** Every Core route that creates, updates roles on, tombstones, or purges users, organizations, or memberships calls the shared sync helpers rather than calling provider delete APIs directly.
   - **Creates (`ensureProviderMembership`):** Provider call first, then local write. Passes `roleSlug: 'admin'` for `super_admin` and omits the role (`null`) for other org roles so WorkOS applies the environment's default role. On conflict, adopts an existing WorkOS membership so retries converge.
   - **Role updates (`updateProviderMembershipRole`):** Updates WorkOS **before** committing the local change so a demotion cannot leave an elevated WorkOS role behind. Maps `super_admin` to WorkOS `admin` and all other org roles to WorkOS `member`.
   - **Deletes (`DELETE /users/:id`, `/purge`, `/organizations/:id`, `/memberships/:id`):** Removes local access first, then deprovisions the WorkOS record. Treats WorkOS HTTP `404` as idempotent success (`ALREADY_GONE_STATUS = 404`). Deleting a local user deletes the WorkOS user because WorkOS has no disabled-account state and surviving credentials could still authenticate.
   - **Registration non-compensation:** Registration creates the WorkOS user first and intentionally leaves it in place if local writes fail so retries can self-heal via re-adoption after password proof; business registration does compensate the WorkOS organization.
   - **Tombstone refusal:** Soft-deleted users cannot resurrect on sign-in (`403 auth/account-deleted`, matching on WorkOS ID or email).
2. **Inbound WorkOS webhooks (`apps/api/src/modules/workos-webhooks/workos-webhooks.service.ts`):** Dispatches:
   - `user.updated` -> `users.syncUserFromWorkos` (`firstName`, `lastName`, `email` only)
   - `organization.updated` -> `organizations.syncOrganizationFromWorkos` (`name` only)
   - `organization_membership.created` / `organization_membership.updated` -> `memberships.upsertMembershipFromWorkos` (skips and logs `workos_webhooks.membership_unresolved` if local org/user linkage is absent)
   - `organization_membership.deleted` -> `memberships.removeMembershipByWorkosId`

{% callout type="caution" title="WorkOS is never the profile image authority" %}
`users.avatar_file_id` and `organizations.logo_file_id` (876 Storage references) are the sole authority for avatars and logos. WorkOS `profile_picture_url` is deliberately ignored on sign-in, adoption, and `user.updated` webhooks. Never repair image mismatches from WorkOS.
{% /callout %}

## Health & Dependencies

| Dependency | Failure impact | Observable signal |
| --- | --- | --- |
| WorkOS Management API | Outbound membership creates, role updates, or user/org deletions fail and roll back local transaction (except registration user creation). | Structured logs under logger `identity-sync` (`identity_sync.*`). |
| WorkOS Webhooks endpoint | Remote WorkOS dashboard edits stop reflecting in Core until re-delivered. | Structured logs under logger `workos-webhooks` (`workos_webhooks.membership_unresolved`, `workos_webhooks.unhandled`). |
| Core PostgreSQL | Local commit after a succeeded WorkOS write leaves temporary provider/local drift. | User can sign in via WorkOS but appears missing in Console or has no memberships/roles. |

## Roll back & Recovery

{% callout type="warning" title="Legacy Python reconciliation script removed" %}
The legacy `apps/api/scripts/reconcile_workos.py` tool no longer exists after the Express/TypeScript migration. Until a TypeScript reconciliation script is added under `apps/api/scripts/`, inspect and repair drift carefully by matching `workos_user_id`, `workos_organization_id` (and WorkOS `external_id` / slug), and `workos_membership_id`.
{% /callout %}

{% steps variant="numbered" %}
{% step title="Identify the drift class" scope="operator" %}
Compare the affected record across WorkOS and Core PostgreSQL:

- **Linkable:** Both records exist and match by email or `external_id`, but the local `workos_*_id` column is null.
- **In WorkOS, missing in Core:** Either an abandoned registration orphan or a user/org that should be adopted.
- **In Core, missing in WorkOS:** The person cannot sign in; determine whether to tombstone/delete the local row or re-invite them.
- **Not created by 876:** A WorkOS organization with neither `external_id` nor `metadata.slug` (such as WorkOS's default test org) is informational and must not be deleted.
{% /step %}

{% step title="Relink before adopting or deleting" scope="operator" %}
Always repair missing `workos_user_id` and `workos_organization_id` links first so membership lookups resolve cleanly before evaluating any orphan deletions.
{% /step %}

{% step title="Verify webhook delivery and tombstone safety" scope="operator" %}
Confirm WorkOS webhook deliveries are succeeding and verify that deleted accounts remain tombstoned rather than recreated on sign-in.
{% /step %}
{% /steps %}

## Known failures

| Symptom | Cause | Mitigation |
| --- | --- | --- |
| User authenticates via WorkOS but has no roles or is missing from Console | WorkOS user exists with no matching local `users` row or unlinked `workos_user_id`. | Relink the matching local row or adopt/remove the orphan WorkOS account after verifying email uniqueness. |
| Deleted user receives `403 auth/account-deleted` | Expected safety guard preventing resurrection of a tombstoned account. | Do not bypass the tombstone check; explicitly restore or purge according to account policy if restoration is authorized. |
| WorkOS membership webhook logs `workos_webhooks.membership_unresolved` | Local organization or user row was not yet linked to its WorkOS ID when the webhook arrived. | Repair the missing local user/org `workos_*_id` link and replay or sync the membership. |

## Settings & Sources

- Required WorkOS configuration keys live in Core API environment settings (`WORKOS_API_KEY`, `WORKOS_CLIENT_ID`, `WORKOS_WEBHOOK_SECRET` — never commit or print values).

{% source path="apps/api/src/services/identity-sync.ts" symbol="ensureProviderMembership" role="owner" /%}
{% source path="apps/api/src/services/identity-sync.ts" symbol="updateProviderMembershipRole" role="enforcer" /%}
{% source path="apps/api/src/modules/workos-webhooks/workos-webhooks.service.ts" symbol="dispatch" role="owner" /%}
{% source path="apps/api/src/modules/workos-webhooks/workos-webhooks.routes.ts" role="owner" /%}
