# Project Posts feed audit and implementation

Tracking: [876 Projects — Posts feed](https://linear.app/efesto/project/876-projects-posts-feed-b0890c23c65f), issues 876-22 through 876-25.

## Contract audit

- Persistence is PostgreSQL through Prisma. Discussion.title was required; it can safely become nullable. Existing titles are retained. New roots persist NULL, so no generated compatibility titles or titleGenerated column are needed.
- The existing Discussion list already returns body, authorUserId, createdAt and updatedAt. DiscussionPost stores replies separately. postCount counts undeleted replies only, excluding the root.
- The old service issued countPosts once per root. The feed now uses one root query plus one grouped reply count/MAX(createdAt) query for the page. Reply edit counts are grouped too. Member labels and available avatars load alongside the feed.
- lastReplyAt comes from the latest undeleted reply's createdAt, never root.updatedAt. Reply writes do not reorder roots.
- Root ordering is pinned DESC, createdAt DESC, id DESC. Replies use createdAt ASC, id ASC. Prisma's unique-ID cursor resolves the ordered row against that compound ordering; id breaks timestamp ties. Both lists request limit + 1. Supporting compound indexes are included in the migration.
- Persisted unique request keys hash tenant, project, operation/thread, human principal, execution identity, and requestId. Concurrent inserts converge through database uniqueness. Retries return the accepted record and skip duplicate mention/follow delivery. A previously accepted reply can be retried after locking. Request IDs remain optional for compatibility with existing internal callers; new browser composers always supply them.
- Existing generalized provenance and Delivery execution identities were inspected. Posts store an actor snapshot validated against a project execution, with execution ID, existing harness/model identity, branding asset, and run owner. Human writes remain human. Agent root creation requires explicit agentRootAuthorized through the trusted service boundary. No automatic posting workflow was introduced.
- The floating + is owned by Shell/FloatingGlobalAdd. A contextual action registration restores normal shell behavior on unmount. Posts register New post independently of the global-add feature flag; threads hide the action. Tablet/desktop use the H1 button.
- Client grants retain allowDiscussions and allowComments. Their labels are Project posts and Item comments. The Issue response tab uses Comments; its internal route remains compatible. Portal visibility is filtered before pagination.

## Presentation and compatibility

Canonical project and portal navigation uses /posts and /posts/[id]. Legacy /discussions routes use Next redirect (temporary 307 outside streaming). Authorization remains at the canonical destinations; browser mutations retain their existing permission gates. Internal API paths and Discussion identifiers remain compatible.

The feed is author/body first, with quiet status text, reply activity, clamping, direct reply dialogs, Load more, and foreground/focus refresh. The opened thread has continuous flat replies and a sticky reply action. The same responsive modal serves a mobile bottom sheet and desktop dialog. Scoped drafts expire after seven days, retain Markdown/rich replies and retry IDs, clear after acceptance, and purge other account/organization drafts on context changes. Posting a root loads through pins until its actual ID is present, scrolls to it, and highlights it.

getPostDisplayTitle supplies compact labels for metadata, mentions/notifications, activity, portal references, MCP intake and linked discussion context in Delivery. It never supplies a synthetic feed headline. Legacy titles remain secondary kickers. Activity projects roots/replies at read time without rewriting history; notification subjects resolve to canonical Posts destinations in one batched lookup. Existing search offers navigation/quick actions rather than a Discussion content index. No dedicated Discussion email renderer exists in the current mention delivery path.

## References and deferred scope

Markdown uses the existing GFM renderer and preserves explicit links and mention labels. Automatic typed issue-reference enhancement currently belongs to RichDoc's ReferenceEnhancer. Plain typed issue references are not generalized into links in this change; extending that pipeline is a follow-up. RichDoc validation, reference enhancement, mentions, and edit-history markers are preserved.

Unread state remains deferred: notification readAt does not provide per-thread/tab read state. No read-receipt synchronization, custom pull gesture, realtime channel, nested reply depth, reactions, Active sorting, telemetry roots, or unified work-object feed was added. Active sorting is the next product follow-up.

## Validation

- Actual isolated PostgreSQL: migrations applied; concurrent root/reply retries; optional titles and body limits; agent identity/owner and root authorization; pinned root among 140 records; tied-time pagination; chronological replies; deleted reply count/MAX; lock rejection and accepted retry after lock.
- API regression: Discussion routes/service, collaboration, portal permissions/writes/serialization, automation notification service.
- UI: direct replies, body-only roots, highlight, metadata, human/agent attribution, draft isolation/expiry/restoration/clearing, failed-write retry IDs, rich replies/fallback, paging, refocus, routing/access, and shell behavior.
- Chromium and WebKit at 390, 768 and 1280 px: responsive compose entry, modal bounds, draft restoration, keyboard focus trap/return, Escape, thread FAB suppression, and axe WCAG checks on the composer.

Deployment must apply the included nullable-title/actor/request-key/index migration before using the new application code. Validation uses an isolated local database and does not migrate production.

Final targeted results: API/collaboration/portal/automation regression 269 checks (the added batched-metadata route check was rerun with its full 32-test route suite); PostgreSQL persistence 5; app feed/composer/routing/shell 22; Chromium/WebKit browser checks 8; SDK/display-title 8; MCP 25; shared collaboration UI 23. API, app, SDK and MCP type checks pass. Changed application/API/MCP source passes lint; the API/MCP lint configuration emits its existing missing-pages-directory notice. Composer axe checks report no WCAG A/AA violations in either browser.
