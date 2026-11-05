CREATE TABLE "projects_notification_preferences" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "disabled_kinds" TEXT[],
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_notification_preferences_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "projects_notification_preferences_user_key" ON "projects_notification_preferences"("tenant_id", "user_id");

ALTER TABLE "projects_notification_preferences" ADD CONSTRAINT "projects_notification_preferences_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
