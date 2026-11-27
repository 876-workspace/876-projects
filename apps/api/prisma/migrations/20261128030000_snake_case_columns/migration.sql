-- Phase 4 item 4: the last camelCase columns become snake_case (Prisma fields keep
-- their names through @map). Renames keep every row; indexes and foreign keys follow
-- the column and are renamed to Prisma's default names for the new columns.

ALTER TABLE "projects_local_external_identities" RENAME COLUMN "createdAt" TO "created_at";
ALTER TABLE "projects_local_external_identities" RENAME COLUMN "userId" TO "user_id";
ALTER TABLE "projects_local_feature_flags" RENAME COLUMN "organizationId" TO "organization_id";
ALTER TABLE "projects_local_files" RENAME COLUMN "actorUserId" TO "actor_user_id";
ALTER TABLE "projects_local_files" RENAME COLUMN "expiresAt" TO "expires_at";
ALTER TABLE "projects_local_files" RENAME COLUMN "uploadId" TO "upload_id";
ALTER TABLE "projects_local_invoices" RENAME COLUMN "idempotencyKey" TO "idempotency_key";
ALTER TABLE "projects_local_invoices" RENAME COLUMN "organizationId" TO "organization_id";
ALTER TABLE "projects_local_invoices" RENAME COLUMN "requestHash" TO "request_hash";
ALTER TABLE "projects_local_memberships" RENAME COLUMN "memberType" TO "member_type";
ALTER TABLE "projects_local_memberships" RENAME COLUMN "organizationId" TO "organization_id";
ALTER TABLE "projects_local_memberships" RENAME COLUMN "userId" TO "user_id";
ALTER TABLE "projects_local_modules" RENAME COLUMN "organizationId" TO "organization_id";
ALTER TABLE "projects_local_resource_links" RENAME COLUMN "appId" TO "app_id";
ALTER TABLE "projects_local_resource_links" RENAME COLUMN "createdAt" TO "created_at";
ALTER TABLE "projects_local_resource_links" RENAME COLUMN "createdBy" TO "created_by";
ALTER TABLE "projects_local_resource_links" RENAME COLUMN "fileId" TO "file_id";
ALTER TABLE "projects_local_resource_links" RENAME COLUMN "resourceId" TO "resource_id";
ALTER TABLE "projects_local_resource_links" RENAME COLUMN "resourceType" TO "resource_type";
ALTER TABLE "projects_local_sessions" RENAME COLUMN "expiresAt" TO "expires_at";
ALTER TABLE "projects_local_sessions" RENAME COLUMN "organizationId" TO "organization_id";
ALTER TABLE "projects_local_sessions" RENAME COLUMN "revokedAt" TO "revoked_at";
ALTER TABLE "projects_local_sessions" RENAME COLUMN "userId" TO "user_id";
ALTER TABLE "projects_local_users" RENAME COLUMN "passwordHash" TO "password_hash";
ALTER TABLE "projects_local_work_records" RENAME COLUMN "organizationId" TO "organization_id";
ALTER TABLE "projects_local_work_records" RENAME COLUMN "parentId" TO "parent_id";
ALTER TABLE "projects_operation_locks" RENAME COLUMN "machineId" TO "machine_id";

ALTER INDEX "projects_local_resource_links_appId_resourceType_resourceId_idx" RENAME TO "projects_local_resource_links_app_id_resource_type_resource_idx";
ALTER INDEX "projects_local_external_identities_userId_idx" RENAME TO "projects_local_external_identities_user_id_idx";
ALTER INDEX "projects_local_memberships_userId_idx" RENAME TO "projects_local_memberships_user_id_idx";
ALTER INDEX "projects_local_memberships_organizationId_userId_key" RENAME TO "projects_local_memberships_organization_id_user_id_key";
ALTER INDEX "projects_local_sessions_userId_organizationId_idx" RENAME TO "projects_local_sessions_user_id_organization_id_idx";
ALTER INDEX "projects_local_sessions_organizationId_idx" RENAME TO "projects_local_sessions_organization_id_idx";
ALTER INDEX "projects_local_work_records_organizationId_kind_deleted_id_idx" RENAME TO "projects_local_work_records_organization_id_kind_deleted_id_idx";
ALTER INDEX "projects_local_invoices_organizationId_idempotencyKey_key" RENAME TO "projects_local_invoices_organization_id_idempotency_key_key";
ALTER INDEX "projects_local_files_uploadId_key" RENAME TO "projects_local_files_upload_id_key";

ALTER TABLE "projects_local_external_identities" RENAME CONSTRAINT "projects_local_external_identities_userId_fkey" TO "projects_local_external_identities_user_id_fkey";
ALTER TABLE "projects_local_memberships" RENAME CONSTRAINT "projects_local_memberships_organizationId_fkey" TO "projects_local_memberships_organization_id_fkey";
ALTER TABLE "projects_local_memberships" RENAME CONSTRAINT "projects_local_memberships_userId_fkey" TO "projects_local_memberships_user_id_fkey";
ALTER TABLE "projects_local_modules" RENAME CONSTRAINT "projects_local_modules_organizationId_fkey" TO "projects_local_modules_organization_id_fkey";
ALTER TABLE "projects_local_feature_flags" RENAME CONSTRAINT "projects_local_feature_flags_organizationId_fkey" TO "projects_local_feature_flags_organization_id_fkey";
ALTER TABLE "projects_local_sessions" RENAME CONSTRAINT "projects_local_sessions_userId_fkey" TO "projects_local_sessions_user_id_fkey";
ALTER TABLE "projects_local_sessions" RENAME CONSTRAINT "projects_local_sessions_organizationId_fkey" TO "projects_local_sessions_organization_id_fkey";
