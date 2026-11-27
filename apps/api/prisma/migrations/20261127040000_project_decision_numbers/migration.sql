BEGIN;

ALTER TABLE "projects_projects"
    ADD COLUMN "next_decision_number" INTEGER NOT NULL DEFAULT 1;

ALTER TABLE "projects_decisions" ADD COLUMN "legacy_plan_number" INTEGER;
UPDATE "projects_decisions"
SET "legacy_plan_number" = "number"
WHERE "plan_id" IS NOT NULL;

DROP INDEX "projects_decisions_plan_number_key";
DROP INDEX "projects_decisions_project_number_key";

-- Recover project ownership from tenant-bounded relations where necessary.
UPDATE "projects_decisions" AS d
SET "project_id" = COALESCE(
    (SELECT r."project_id" FROM "projects_runs" AS r
     WHERE (r."tenant_id", r."id") = (d."tenant_id", d."run_id")),
    (SELECT p."project_id" FROM "projects_plans" AS p
     WHERE (p."tenant_id", p."id") = (d."tenant_id", d."plan_id")),
    (SELECT ph."project_id" FROM "projects_plan_phases" AS ph
     WHERE (ph."tenant_id", ph."id") = (d."tenant_id", d."phase_id"))
)
WHERE d."project_id" IS NULL;

-- Preserve each ADR number. If two historical ADRs used the same number in
-- one project, the earlier one keeps it and the later one gets a new number.
WITH ranked AS (
    SELECT "tenant_id", "project_id", "id", "created_at",
           NULLIF(GREATEST("adr_number", 0), 0) AS adr,
           ROW_NUMBER() OVER (
               PARTITION BY "tenant_id", "project_id", "adr_number"
               ORDER BY "created_at", "id"
           ) AS adr_rank
    FROM "projects_decisions" WHERE "project_id" IS NOT NULL
), numbered AS (
    SELECT "tenant_id", "id",
           CASE WHEN adr IS NOT NULL AND adr_rank = 1 THEN adr
                ELSE COALESCE(MAX(adr) OVER (PARTITION BY "tenant_id", "project_id"), 0)
                   + COUNT(*) FILTER (WHERE adr IS NULL OR adr_rank > 1) OVER (
                       PARTITION BY "tenant_id", "project_id" ORDER BY "created_at", "id"
                     )
           END AS next_number
    FROM ranked
)
UPDATE "projects_decisions" AS d
SET "number" = n.next_number
FROM numbered AS n
WHERE (d."tenant_id", d."id") = (n."tenant_id", n."id");

UPDATE "projects_projects" AS p
SET "next_decision_number" = n.last_number + 1
FROM (
    SELECT "tenant_id", "project_id", MAX("number") AS last_number
    FROM "projects_decisions"
    WHERE "project_id" IS NOT NULL
    GROUP BY "tenant_id", "project_id"
) AS n
WHERE (p."tenant_id", p."id") = (n."tenant_id", n."project_id");

ALTER TABLE "projects_decisions" DROP COLUMN "adr_number";
ALTER TABLE "projects_decisions" ADD CONSTRAINT "projects_decisions_project_number_check"
    CHECK ("project_id" IS NULL OR ("number" IS NOT NULL AND "number" > 0));
CREATE UNIQUE INDEX "projects_decisions_project_number_key"
    ON "projects_decisions"("tenant_id", "project_id", "number");

COMMIT;
