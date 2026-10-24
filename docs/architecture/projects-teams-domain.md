# Projects Teams domain decision

Date: 2026-10-23. Status: accepted for staged implementation.

Core owns User, Organization, Membership, IAM Groups and Projects application
assignments. Projects owns work Teams, provenance, Project collaboration and
Issue ownership. Docs Teamspaces will be a separate content-navigation context.
No local User or IAM Group tables are introduced.

Human relationships in new tables use Core Membership IDs. Historical `userId`
and actor fields remain intact. The identity audit must classify their stored
values before a backfill may be written or applied. Unknown Membership type is
an explicit integration failure, rather than ordinary membership.

Team memberships have multiple independent sources. A singleton source uses an
empty `sourceId`, rather than SQL NULL, so a unique constraint actually prevents
duplicate direct sources. Effective roles are calculated from remaining sources;
Group sources never grant ownership. Direct removal retains Group-derived
membership. Every mutation locks the Team row before changing owners or sources.
External offboarding is detected against a fresh Core directory snapshot.

Ownerless recovery requires `projects.team.claim_ownership`. Metadata discovery
does not confer content access. Claiming explicitly creates a direct owner source
and an audit event in one transaction. Recovery also supports retired ownerless
Teams so their history does not become permanently unmanageable. Notification
delivery for recovery events remains a later integration.

The first API accepts Open Teams only. Hierarchy, Closed/Private creation and
Team-owned work remain disabled until their dependent migration and privacy
stages are verified. Nullable schema expansion does not imply those features
are enabled. Project creation does not automatically manufacture a Team.

See [implementation status and operating instructions](../projects/teams-implementation.md)
and the [Core integration contract](../projects/teams-core-contract.md).
