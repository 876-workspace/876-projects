CREATE TABLE "projects_workspace_url_keys" (
  "key" TEXT PRIMARY KEY CHECK ("key" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length("key") BETWEEN 3 AND 48),
  "tenant_id" TEXT NOT NULL,
  CONSTRAINT "projects_workspace_url_key_tenant_fkey" FOREIGN KEY ("tenant_id")
    REFERENCES "projects_tenants" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "projects_workspace_url_key_tenant_key_uidx" UNIQUE ("tenant_id", "key")
);

CREATE TABLE "projects_workspace_identities" (
  "tenant_id" TEXT PRIMARY KEY,
  "name" TEXT NOT NULL CHECK (char_length(btrim("name")) BETWEEN 1 AND 100),
  "icon" TEXT NOT NULL CHECK ("icon" IN ('initials', 'grid', 'star', 'sparkles')),
  "url_key" TEXT NOT NULL,
  CONSTRAINT "projects_workspace_identity_tenant_fkey" FOREIGN KEY ("tenant_id")
    REFERENCES "projects_tenants" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "projects_workspace_identity_key_fkey" FOREIGN KEY ("tenant_id", "url_key")
    REFERENCES "projects_workspace_url_keys" ("tenant_id", "key") ON DELETE NO ACTION ON UPDATE CASCADE,
  CONSTRAINT "projects_workspace_identity_tenant_key_uidx" UNIQUE ("tenant_id", "url_key")
);
