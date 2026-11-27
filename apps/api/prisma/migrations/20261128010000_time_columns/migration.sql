-- Phase 4 item 1: plain timestamps get a time zone or become Unix seconds.
--
-- DocsPage keeps every other time as BigInt Unix seconds, so archived_at becomes
-- seconds too. Prisma wrote the old TIMESTAMP(3) values as UTC, so the cast reads
-- them as UTC. The local provider tables have no seconds columns, so their
-- timestamps become TIMESTAMPTZ(3) (values were written as UTC). The one Int
-- createdAt (local resource links, Unix seconds) becomes BIGINT.

ALTER TABLE "projects_docs_pages"
  ALTER COLUMN "archived_at" SET DATA TYPE BIGINT
  USING floor(extract(epoch FROM "archived_at" AT TIME ZONE 'UTC'))::BIGINT;

ALTER TABLE "projects_local_resource_links" ALTER COLUMN "createdAt" SET DATA TYPE BIGINT;

ALTER TABLE "projects_local_external_identities"
  ALTER COLUMN "createdAt" SET DATA TYPE TIMESTAMPTZ(3) USING "createdAt" AT TIME ZONE 'UTC';

ALTER TABLE "projects_local_sessions"
  ALTER COLUMN "expiresAt" SET DATA TYPE TIMESTAMPTZ(3) USING "expiresAt" AT TIME ZONE 'UTC',
  ALTER COLUMN "revokedAt" SET DATA TYPE TIMESTAMPTZ(3) USING "revokedAt" AT TIME ZONE 'UTC';

ALTER TABLE "projects_local_files"
  ALTER COLUMN "expiresAt" SET DATA TYPE TIMESTAMPTZ(3) USING "expiresAt" AT TIME ZONE 'UTC';
