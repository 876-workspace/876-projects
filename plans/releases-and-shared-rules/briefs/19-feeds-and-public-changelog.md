# Phase 19: what's-new feed, public changelog and release events

**Worker:** Codex Sol high (API, SDK, events) then agy Claude Sonnet (page). **Needs:** 10 merged. Decision D19 (I10,
I48, I49). Text: `guidance/ui-copy.md` (public changelog). One new dependency allowed: `feed` (MIT).

## Do

1. **What's-new read.** `GET …/release-units/:unitId/whats-new?limit` (authenticated, `projects.view`): released
   Releases with approved public notes and a succeeded production Deployment, newest first: version, date, headline,
   public body. SDK helper `releases.whatsNew(organizationId, projectId, unit)`. Products such as Invoice and Console use
   it for their own in-app "What's new" panel (their UI is not part of this phase).
2. **Public changelog (opt-in).** `ReleaseUnit.publicChangelog` boolean, default `false`, set by Project admins. When
   true: unauthenticated `GET /public/changelog/:organizationSlug/:unitKey` (JSON) and `.rss`, `.atom`, `.json` feeds
   built with `feed`, and a Next.js page `/changelog/[organizationSlug]/[unitKey]` rendering the same data. Only the
   fields above; never internal notes, Issue keys, bills of materials or standards snapshots. Rate-limit like other
   public routes (find the existing public/portal routes and copy their middleware).
3. **Events.** Emit through the existing webhooks module (it filters endpoints by `eventTypes`): `release.published`
   and `release.breaking_published` (when any entry is breaking) on the `released` transition;
   `deployment.succeeded`, `deployment.failed`, `deployment.rolled_back` on Deployment updates. Payload: ids, unit key,
   version, environment, edition, URL, time. Add the event names wherever the webhooks module lists allowed types.

## Tests

What's-new filtering (draft, unapproved, not deployed excluded); public route 404 when the flag is off; feed output
validates (parse it back); each event emitted once per transition.
