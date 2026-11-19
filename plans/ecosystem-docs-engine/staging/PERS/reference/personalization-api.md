---
title: Personalization API
summary: HTTP endpoints for reading and updating private user preferences and resource view preferences.
layer: reference
kind: endpoint
sources:
  - apps/personalization-api/src/app.ts
  - apps/personalization-api/src/identity.ts
  - packages/personalization/src/preferences.ts
  - packages/personalization/src/views.ts
  - packages/personalization/src/session.ts
replaces:
  - /root/projects/876/docs/architecture/033-personalization.md
---

# Personalization API

Every `/v1/*` endpoint requires an application API key (`x-876-api-key`) and a user bearer token (`Authorization: Bearer <token>`). Pass `x-876-organization-id` to read or write within an organization scope; the service verifies active organization and application membership against Core Identity before granting scoped access. All responses include `Cache-Control: private, no-store`.

## Resolve preferences

{% endpoint method="GET" path="/v1/preferences" auth="x-876-api-key + Bearer session token" dataScope="Authenticated user, active app, optional organization" %}
Resolves up to 100 preference keys for the signed-in user in scope precedence order (organization, then app, then global).

{% attribute name="keys" type="string" required=true in="query" %}
Comma-separated list of 1 to 100 preference keys matching `^[a-z][a-z0-9-]*(\.[a-z0-9-]+)*$` (max 160 characters each).
{% /attribute %}

{% attribute name="x-876-organization-id" type="string" required=false in="header" %}
Optional organization ID (`org_*`, max 160 characters) to include organization-scoped overrides in resolution.
{% /attribute %}

{% returns status=200 type="ResolvedPreferences" %}
Returns a map of matched preference keys to their stored JSON values and a parallel `sources` map indicating whether each value came from `organization`, `app`, or `global`. Missing keys are omitted so the caller falls back to code defaults.

{% attribute name="values" type="Record<string, unknown>" required=true %}
Map of resolved preference keys to stored JSON values.
{% /attribute %}

{% attribute name="sources" type="Record<string, string>" required=true %}
Map of resolved preference keys to the winning scope (`organization`, `app`, or `global`).
{% /attribute %}
{% /returns %}

{% code-tabs syncKey="codeLanguage" %}
{% code language="curl" title="Resolve preferences" kind="request" panel="aside" %}
```bash
curl -G "https://personalization.876.example/v1/preferences" \
  -H "x-876-api-key: <YOUR_API_KEY>" \
  -H "Authorization: Bearer <ACCESS_TOKEN>" \
  --data-urlencode "keys=appearance.theme,table.density"
```
{% /code %}
{% code language="json" title="200 Response" kind="response" panel="aside" %}
```json
{
  "data": {
    "values": {
      "appearance.theme": "dark"
    },
    "sources": {
      "appearance.theme": "global"
    }
  },
  "error": null
}
```
{% /code %}
{% /code-tabs %}
{% /endpoint %}

## Upsert a preference

{% endpoint method="PUT" path="/v1/preferences" auth="x-876-api-key + Bearer session token" dataScope="Authenticated user, active app, optional organization" %}
Creates or replaces a single preference value in either global scope or the caller's app/organization scope.

{% attribute name="key" type="string" required=true in="body" %}
Preference key matching lowercase dot-separated notation (max 160 characters).
{% /attribute %}

{% attribute name="value" type="json" required=true in="body" %}
Any valid JSON value whose serialized UTF-8 byte length does not exceed 16 KB. Request bodies are capped at 20 KB.
{% /attribute %}

{% attribute name="scope" type="enum" required=false in="body" default="app" %}
Target scope for the write. When `scope` is `app` and `x-876-organization-id` is supplied, the preference writes to the organization scope for that app.

  {% enum-value value="app" default=true %}Stores the value under the active app (or app + organization when `x-876-organization-id` is set).{% /enum-value %}
  {% enum-value value="global" %}Stores the value globally across all 876 apps for this user.{% /enum-value %}
{% /attribute %}

{% returns status=200 type="PreferenceRecord" %}
Returns the saved `key` and `value`.
{% /returns %}

{% code-tabs syncKey="codeLanguage" %}
{% code language="curl" title="Upsert preference" kind="request" panel="aside" %}
```bash
curl -X PUT "https://personalization.876.example/v1/preferences" \
  -H "x-876-api-key: <YOUR_API_KEY>" \
  -H "Authorization: Bearer <ACCESS_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"key":"appearance.theme","value":"dark","scope":"global"}'
```
{% /code %}
{% code language="ts" title="Session SDK" kind="request" panel="aside" %}
```ts
const result = await client.preferences.update('appearance.theme', 'dark', 'global')
```
{% /code %}
{% /code-tabs %}
{% /endpoint %}

## Delete a preference

{% endpoint method="DELETE" path="/v1/preferences" auth="x-876-api-key + Bearer session token" dataScope="Authenticated user, active app, optional organization" %}
Removes a stored preference at the resolved scope so future reads fall back to broader scopes or code defaults.

{% attribute name="key" type="string" required=true in="body" %}
Preference key to delete.
{% /attribute %}

{% attribute name="scope" type="enum" required=false in="body" default="app" %}
Scope to delete from (`global`, or `app` / `organization` when `x-876-organization-id` is present).

  {% enum-value value="app" default=true %}Deletes the active app or app-and-organization entry.{% /enum-value %}
  {% enum-value value="global" %}Deletes the global entry.{% /enum-value %}
{% /attribute %}

{% returns status=200 type="DeleteResult" %}
Returns `{ "deleted": true }` even when no row existed.
{% /returns %}
{% /endpoint %}

## Retrieve view preferences

{% endpoint method="GET" path="/v1/view-preferences" auth="x-876-api-key + Bearer session token" dataScope="Authenticated user, active app, optional organization" %}
Returns the user's effective default view and favorite view list for a single resource. View preferences never use global scope; they resolve across organization scope first and fall back to app scope.

{% attribute name="resource" type="string" required=true in="query" %}
Resource key (for example `users` or `organizations`) matching lowercase dot-separated notation (max 160 characters).
{% /attribute %}

{% returns status=200 type="ViewPreference" %}
Returns the resolved default view reference (or `null`) and the ordered array of favorite view references.

{% attribute name="defaultViewRef" type="string" nullable=true %}
Default view reference (`system:<id>` or `saved:<id>`) from the most specific scope with a non-null default, or `null` when no default is set.
{% /attribute %}

{% attribute name="favoriteViewRefs" type="string[]" required=true %}
Favorite view references for the most specific existing scope (up to 100 entries).
{% /attribute %}
{% /returns %}
{% /endpoint %}

## Mutate view preferences

{% endpoint method="POST" path="/v1/view-preferences" auth="x-876-api-key + Bearer session token" dataScope="Authenticated user, active app, optional organization" %}
Atomically adds or removes a favorite view or updates the default view for a resource. When writing to an organization scope for the first time, the row inherits existing app-level favorites before applying the mutation.

{% attribute name="resource" type="string" required=true in="body" %}
Resource key whose view aggregate is being updated.
{% /attribute %}

{% attribute name="operation" type="enum" required=true in="body" %}
Atomic mutation to apply.

  {% enum-value value="favorite" %}Adds `viewRef` to `favoriteViewRefs` if not already present (max 100 favorites).{% /enum-value %}
  {% enum-value value="unfavorite" %}Removes `viewRef` from `favoriteViewRefs`.{% /enum-value %}
  {% enum-value value="set-default" %}Sets `defaultViewRef` to `viewRef`.{% /enum-value %}
  {% enum-value value="clear-default" %}Resets `defaultViewRef` to `null`.{% /enum-value %}
{% /attribute %}

{% attribute name="viewRef" type="string" required=false in="body" %}
View reference (`system:<id>` or `saved:<id>`, max 160 characters). Required for all operations except `clear-default`.
{% /attribute %}

{% returns status=200 type="ViewPreference" %}
Returns the updated `defaultViewRef` and `favoriteViewRefs` after commit.
{% /returns %}

{% side-effects %}
- **Writes:** Upserts and locks the `user_view_preferences` row inside a PostgreSQL transaction (`SELECT ... FOR UPDATE`) before persisting the updated aggregate.
{% /side-effects %}

{% code-tabs syncKey="codeLanguage" %}
{% code language="ts" title="Session SDK" kind="request" panel="aside" %}
```ts
const result = await client.views.preferences.favorite('users', 'system:active')
```
{% /code %}
{% code language="json" title="200 Response" kind="response" panel="aside" %}
```json
{
  "data": {
    "defaultViewRef": null,
    "favoriteViewRefs": ["system:active"]
  },
  "error": null
}
```
{% /code %}
{% /code-tabs %}
{% /endpoint %}

## Health check

{% endpoint method="GET" path="/health" auth="None" %}
Unauthenticated liveness probe returning `{ "status": "ok" }`.

{% returns status=200 type="HealthStatus" %}
Returns `{ "data": { "status": "ok" }, "error": null }`.
{% /returns %}
{% /endpoint %}

## Errors

{% errors title="Personalization errors" searchable=true %}
{% error code="personalization/unauthorized" status=401 retryable=false %}
Missing or rejected `x-876-api-key` or `Authorization: Bearer` credential.
{% /error %}
{% error code="personalization/forbidden" status=403 retryable=false %}
The signed-in user does not hold an active, assigned, entitled membership for the requested organization and app.
{% /error %}
{% error code="personalization/invalid-request" status=400 retryable=false %}
Invalid key, resource, view reference, organization ID, JSON payload, or value larger than 16 KB (returns `413` when the HTTP body exceeds 20 KB).
{% /error %}
{% error code="personalization/favorite-limit" status=400 retryable=false %}
The resource already has 100 favorite view references.
{% /error %}
{% error code="personalization/identity-unavailable" status=503 retryable=true %}
Core Identity verification timed out or returned a server error.
{% /error %}
{% error code="personalization/unavailable" status=500 retryable=true %}
Unexpected service or database failure.
{% /error %}
{% /errors %}

{% under-the-hood title="Under the hood" targetEntity="data-model:apps/personalization-api/UserPreference" %}
The Express service verifies identity via Core API (`GET /users/me`, `GET /apps/current`, and `GET /organizations/:orgId/apps/:appId/members/me`) with a 5-second timeout per check. The session client enforces a 3-second request timeout.

{% source path="apps/personalization-api/src/app.ts" symbol="createApp" role="owner" /%}
{% source path="apps/personalization-api/src/identity.ts" symbol="canUseOrganization" role="enforcer" /%}
{% source path="packages/personalization/src/session.ts" symbol="createPersonalizationSessionClient" role="caller" /%}
{% /under-the-hood %}
