---
title: How Personalization works
summary: Private, per-user preferences and saved view defaults scoped globally, by application, or by organization.
layer: guides
kind: concept
sources:
  - apps/personalization-api/src/app.ts
  - apps/personalization-api/src/identity.ts
  - packages/personalization/src/preferences.ts
  - packages/personalization/src/views.ts
  - packages/personalization/src/react.ts
replaces:
  - /root/projects/876/docs/architecture/033-personalization.md
---

# How Personalization works

Personalization stores private choices made by an individual user, such as display preferences and favorite list views. It runs as a dedicated service with its own datastore and stays separate from organization settings, feature entitlements, and authorization.

## Definition

Personalization handles two distinct kinds of private user state:

- **Preferences:** Small typed JSON values (up to 16 KB serialized) owned and validated by the consuming application. Keys use lowercase dot-separated segments such as `appearance.theme`.
- **View preferences:** A per-resource aggregate that holds one optional default view and up to 100 favorite view references. View references point either to built-in system views (`system:<id>`) or saved views (`saved:<id>`).

Product applications define preference catalogs, schemas, and defaults in code. The service stores and resolves values without interpreting product semantics.

## Invariants

- **Never grants access:** Personalization records private UI choices only. It never authorizes access to an organization, application, or record.
- **Trusted identity only:** User identity and application key are resolved from the caller's session token and application API key via Core identity verification, never from browser-supplied user IDs.
- **Explicit URL state wins:** When a user opens a URL that specifies a view, filter, or sort parameter, URL state takes precedence over any stored default.
- **Most specific scope wins:** Preferences resolve in strict specificity order: organization-scoped value for the current app, then app-scoped value, then global value, and finally the application's code-defined default.
- **Non-critical on read, explicit on write:** If the Personalization service is unreachable during a read, the app falls back to its defaults. If a write fails, the client rolls back optimistic UI state and surfaces an error instead of showing the change as saved.
- **Private and uncached:** Responses carry `Cache-Control: private, no-store`. Preference data must not enter shared caches or server logs.

## Relationships

Personalization works alongside three other platform boundaries:

| Concern | Owner | Relationship |
| --- | --- | --- |
| User and app identity | Core Identity | Verified on every Personalization request to derive the user ID, app key, and active organization access. |
| Organization and module settings | Core / Product apps | Shared tenant configuration that applies across members; separate from individual Personalization values. |
| Temporary UI state and pre-paint theme cache | Browser local state | Ephemeral toggles stay local; pre-paint theme storage remains a local cache until global theme sync is wired. |

## Examples

### Preference scope resolution

When Console resolves a key for a signed-in operator working inside an organization, the service checks stored scopes in order:

1. Organization scope for the current app.
2. App scope across all organizations.
3. Global scope across all 876 applications.
4. Application code default when no stored row matches or when a stored value fails schema validation.

### Cross-tab synchronization

The React view-preference hook applies optimistic updates immediately and reconciles with the persisted server response. After a successful save, it broadcasts the updated resource key over a browser `BroadcastChannel` named `876-personalization` so other open tabs refresh their view state.

{% callout type="note" title="Adoption scope and limits" %}
Console uses view preferences for Users and Organizations list defaults and favorites. Global theme synchronization (defined in the package catalog), Invoice adoption, saved view definitions, dashboard layouts, and automated cross-service purge on user deletion are not yet implemented.
{% /callout %}

{% under-the-hood title="Under the hood" targetEntity="service:apps/personalization-api" %}
Personalization runs as an isolated Express service backed by PostgreSQL with two tables (`user_preferences` and `user_view_preferences`). Atomic view updates lock the target row inside a database transaction (`SELECT ... FOR UPDATE`).

{% source path="apps/personalization-api/src/app.ts" symbol="createApp" role="owner" /%}
{% source path="apps/personalization-api/src/identity.ts" symbol="authenticate" role="enforcer" /%}
{% source path="packages/personalization/src/preferences.ts" symbol="scopePrecedence" role="owner" /%}
{% source path="packages/personalization/src/react.ts" symbol="useViewPreferences" role="caller" /%}
{% /under-the-hood %}
