CREATE TABLE "projects_local_resource_links" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "fileId" TEXT NOT NULL,
  "appId" TEXT NOT NULL,
  "resourceType" TEXT NOT NULL,
  "resourceId" TEXT NOT NULL,
  "relation" TEXT NOT NULL,
  "createdBy" TEXT NOT NULL,
  "createdAt" INTEGER NOT NULL,
  "deleted" BOOLEAN NOT NULL DEFAULT false
);
CREATE INDEX "projects_local_resource_links_appId_resourceType_resourceId_idx"
  ON "projects_local_resource_links" ("appId", "resourceType", "resourceId");
