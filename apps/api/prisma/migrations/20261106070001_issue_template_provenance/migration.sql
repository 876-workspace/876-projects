ALTER TABLE "projects_issues"
  ADD COLUMN "template_id" TEXT,
  ADD COLUMN "template_version" INTEGER,
  ADD CONSTRAINT "projects_issues_template_provenance_check"
    CHECK (("template_id" IS NULL AND "template_version" IS NULL)
      OR ("template_id" IS NOT NULL AND "template_version" IS NOT NULL AND "template_version" > 0));
