-- Project foundations: optimistic revision, priority, date precision, the
-- no-signal health default and a polymorphic label link.
-- New table justification: Label attaches only to Issues through IssueLabel, so
-- Projects and Initiatives need a subject-typed link rather than a copy of Label.

ALTER TABLE "projects_projects"
  ADD COLUMN "priority" TEXT NOT NULL DEFAULT 'none',
  ADD COLUMN "start_date_precision" TEXT NOT NULL DEFAULT 'day',
  ADD COLUMN "target_date_precision" TEXT NOT NULL DEFAULT 'day',
  ADD COLUMN "revision" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "projects_projects"
  ADD CONSTRAINT "projects_projects_priority_check"
    CHECK ("priority" IN ('none', 'low', 'medium', 'high', 'urgent')),
  ADD CONSTRAINT "projects_projects_start_date_precision_check"
    CHECK ("start_date_precision" IN ('year', 'half', 'quarter', 'month', 'day')),
  ADD CONSTRAINT "projects_projects_target_date_precision_check"
    CHECK ("target_date_precision" IN ('year', 'half', 'quarter', 'month', 'day'));

-- Every existing Project claimed on-track by default; no Update history backs
-- that claim, so it becomes no-signal. This is the only value rewrite.
ALTER TABLE "projects_projects" DROP CONSTRAINT "projects_projects_health_check";
ALTER TABLE "projects_projects" ALTER COLUMN "health" SET DEFAULT 'no-signal';
UPDATE "projects_projects" SET "health" = 'no-signal' WHERE "health" = 'on-track';
ALTER TABLE "projects_projects" ADD CONSTRAINT "projects_projects_health_check"
  CHECK ("health" IN ('no-signal', 'on-track', 'at-risk', 'off-track'));

CREATE TABLE "projects_entity_labels" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "subject_type" TEXT NOT NULL,
    "subject_id" TEXT NOT NULL,
    "label_id" TEXT NOT NULL,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_entity_labels_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "projects_entity_labels_subject_type_check"
      CHECK ("subject_type" IN ('project', 'initiative'))
);

CREATE UNIQUE INDEX "projects_entity_labels_subject_type_subject_id_label_id_key"
  ON "projects_entity_labels"("subject_type", "subject_id", "label_id");
CREATE INDEX "projects_entity_labels_tenant_id_subject_type_subject_id_idx"
  ON "projects_entity_labels"("tenant_id", "subject_type", "subject_id");
CREATE INDEX "projects_entity_labels_label_id_idx"
  ON "projects_entity_labels"("label_id");

ALTER TABLE "projects_entity_labels"
  ADD CONSTRAINT "projects_entity_labels_label_id_fkey"
  FOREIGN KEY ("label_id") REFERENCES "projects_labels"("id") ON DELETE CASCADE ON UPDATE CASCADE;
