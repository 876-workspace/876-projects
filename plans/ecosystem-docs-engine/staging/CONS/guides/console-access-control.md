---
title: How Console access control works
summary: Grant-based operator authorization, affiliation rules, subtractive staff checks, and the three-layer enforcement model in 876 Console.
layer: guides
kind: concept
sources:
  - apps/console/prisma/schema/user.prisma
  - apps/console/src/lib/auth/access-context.ts
  - apps/console/src/lib/auth/guards.ts
  - packages/core/src/access/index.ts
  - packages/core/src/access/catalogs.ts
replaces:
  - /root/projects/876/docs/architecture/013-console-access-control.md
---

# How Console access control works

876 Console is the platform's operator-tier administration surface. It shares the platform's canonical permission vocabulary, effective-permission resolver, and navigation-filtering model while keeping operator grants and roles in Console's own database.

## Definition

Console access is established exclusively by an active operator grant record inside Console. Ordinary organization membership in Efesto's enterprise workspace never grants Console access and is not required for every operator.

Each Console grant carries an **affiliation**, a **status** (`active` or `suspended`), and a **Console role** that determines permissions:

| Affiliation | Who it covers | Extra requirements |
| --- | --- | --- |
| `staff` | Efesto employees | Live membership in the configured staff organization is verified at guard time. |
| `contractor` | Ongoing non-employee engagements | Expiry timestamp and written justification are required. |
| `external` | Auditors, regulators, security reviewers, or partner liaisons | Expiry timestamp and written justification are required. |

Affiliation is an attribute of the grant, never an authorization gate on its own. **Position** (what a person does) and **Role** (what permissions they hold) remain separate concepts.

## Invariants

- **Grant is the sole entry gate:** Absence of a Console member record, a `suspended` status, an expired expiry timestamp, or a `contractor` or `external` grant missing an expiry timestamp denies access unconditionally (fail closed).
- **Staff verification is strictly subtractive:** Checking active membership in the staff organization can only revoke an existing `staff` grant; it can never create or widen permissions. If the membership lookup explicitly reports missing or inactive membership, access is denied. If the upstream identity provider throws an infrastructure error, the already-verified Console grant remains valid for that request and the incident is reported to observability.
- **Permissions, features, and experiments stay separate:** Permissions decide whether an operator may perform a capability. Feature flags decide whether the capability is rolled out. When both apply, access requires **permission AND feature**. Experiments choose a presentation variant of an already-available capability and never affect authorization.
- **Three enforcement layers:** Every gated capability is enforced in navigation visibility (UX only), a server page or layout guard, and API route authorization before any mutation reaches an owning service.

## Relationships

| Boundary | Owner | Role in Console |
| --- | --- | --- |
| Operator grants and roles | Console database | Stores who may access Console, their role, affiliation, expiry, and justification. |
| User identity profile | Core Identity | Supplies display name, email, avatar, and banned state at read time; holds no Console privilege flag. |
| Permission catalogs and resolver | Core Access library | Provides the canonical operator permission vocabulary (Console's own keys plus projected product keys) and intersection resolver. |

## Examples

### Evaluating an operator request

When an operator loads a Console page or submits a mutation:

1. Console verifies the signed session and loads the operator's grant from Console storage.
2. Console resolves effective permissions by intersecting the role's stored permission keys against the live operator catalog, and loads active feature rollout keys (degrading gracefully to an empty feature list on feature-provider outages without discarding valid permissions).
3. For `staff` grants, Console verifies active membership in the configured staff organization so employee offboarding removes Console access on the next request.
4. Navigation entries are filtered server-side using plain string icon keys so hidden privileged entries are never serialized to the browser.

{% under-the-hood title="Under the hood" targetEntity="module:apps/console/auth" %}
Console resolves `AccessContext` once per request with `React.cache` in `apps/console/src/lib/auth/access-context.ts`, verifies staff membership via `verifyStaffEmployment` in `apps/console/src/lib/auth/guards.ts`, and stores grants in `console_members`.

{% source path="apps/console/prisma/schema/user.prisma" symbol="Member" role="owner" /%}
{% source path="apps/console/src/lib/auth/access-context.ts" symbol="resolveAccessContext" role="enforcer" /%}
{% source path="apps/console/src/lib/auth/guards.ts" symbol="verifyStaffEmployment" role="enforcer" /%}
{% decision id="ADR-013" summary="Console access control and platform RBAC pattern" status="accepted" /%}
{% /under-the-hood %}
