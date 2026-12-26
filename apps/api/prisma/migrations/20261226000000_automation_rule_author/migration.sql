-- The person who last saved an automation rule. A rule's "create event" action
-- runs as this person. Existing rules have none until someone saves them again.
ALTER TABLE "projects_automation_rules"
  ADD COLUMN "saved_by_user_id" TEXT;
