CREATE TABLE "projects_local_users" (
  "id" TEXT PRIMARY KEY, "email" TEXT NOT NULL UNIQUE, "name" TEXT NOT NULL,
  "passwordHash" TEXT NOT NULL, "active" BOOLEAN NOT NULL DEFAULT true
);
CREATE TABLE "projects_local_organizations" (
  "id" TEXT PRIMARY KEY, "name" TEXT NOT NULL, "slug" TEXT NOT NULL UNIQUE,
  "active" BOOLEAN NOT NULL DEFAULT true
);
CREATE TABLE "projects_local_memberships" (
  "id" TEXT PRIMARY KEY, "organizationId" TEXT NOT NULL, "userId" TEXT NOT NULL,
  "role" TEXT NOT NULL DEFAULT 'member', "memberType" TEXT NOT NULL DEFAULT 'member',
  "active" BOOLEAN NOT NULL DEFAULT true, "permissions" TEXT[],
  FOREIGN KEY ("organizationId") REFERENCES "projects_local_organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY ("userId") REFERENCES "projects_local_users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "projects_local_memberships_organizationId_userId_key" ON "projects_local_memberships"("organizationId", "userId");
CREATE TABLE "projects_local_modules" (
  "organizationId" TEXT NOT NULL, "key" TEXT NOT NULL, "enabled" BOOLEAN NOT NULL DEFAULT true,
  PRIMARY KEY ("organizationId", "key"),
  FOREIGN KEY ("organizationId") REFERENCES "projects_local_organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE TABLE "projects_local_feature_flags" (
  "organizationId" TEXT NOT NULL, "key" TEXT NOT NULL, "enabled" BOOLEAN NOT NULL DEFAULT false,
  PRIMARY KEY ("organizationId", "key"),
  FOREIGN KEY ("organizationId") REFERENCES "projects_local_organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE TABLE "projects_local_sessions" (
  "id" TEXT PRIMARY KEY, "userId" TEXT NOT NULL, "organizationId" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL, "revokedAt" TIMESTAMP(3),
  FOREIGN KEY ("userId") REFERENCES "projects_local_users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY ("organizationId") REFERENCES "projects_local_organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "projects_local_sessions_userId_organizationId_idx" ON "projects_local_sessions"("userId", "organizationId");
CREATE TABLE "projects_local_work_records" (
  "id" TEXT PRIMARY KEY, "organizationId" TEXT NOT NULL, "kind" TEXT NOT NULL,
  "parentId" TEXT, "data" JSONB NOT NULL, "deleted" BOOLEAN NOT NULL DEFAULT false
);
CREATE INDEX "projects_local_work_records_organizationId_kind_deleted_id_idx" ON "projects_local_work_records"("organizationId", "kind", "deleted", "id");
CREATE TABLE "projects_local_invoices" (
  "id" TEXT PRIMARY KEY, "organizationId" TEXT NOT NULL, "idempotencyKey" TEXT NOT NULL,
  "requestHash" TEXT NOT NULL, "data" JSONB NOT NULL
);
CREATE UNIQUE INDEX "projects_local_invoices_organizationId_idempotencyKey_key" ON "projects_local_invoices"("organizationId", "idempotencyKey");
CREATE TABLE "projects_local_files" (
  "id" TEXT PRIMARY KEY, "actorUserId" TEXT NOT NULL, "uploadId" TEXT NOT NULL, "expiresAt" TIMESTAMP(3) NOT NULL, "data" JSONB NOT NULL
);
CREATE UNIQUE INDEX "projects_local_files_uploadId_key" ON "projects_local_files"("uploadId");
