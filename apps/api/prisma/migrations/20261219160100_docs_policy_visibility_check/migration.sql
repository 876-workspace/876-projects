-- The default page visibility a documentation policy sets is one of
-- DOCS_VISIBILITIES, or NULL when the policy leaves it to a wider level.
ALTER TABLE "projects_docs_policies"
  ADD CONSTRAINT "projects_docs_policies_default_visibility_check"
    CHECK ("default_visibility" IS NULL OR "default_visibility" IN ('internal', 'customer'));
