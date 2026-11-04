-- Delivery-independent dedupe key for Inbox items (nullable, unique).
ALTER TABLE "projects_notifications" ADD COLUMN IF NOT EXISTS "dedupe_key" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "projects_notifications_dedupe_key_key" ON "projects_notifications"("dedupe_key");
