-- The person a session works for, stored on the session (rights and ownership
-- read it). The column is filled once, from what was recorded before: a second
-- run finds the column and changes nothing.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'projects_executions'
      AND column_name = 'person_user_id'
  ) THEN
    RETURN;
  END IF;

  ALTER TABLE "projects_executions" ADD COLUMN "person_user_id" TEXT;
  CREATE INDEX "projects_executions_tenant_id_person_user_id_idx"
    ON "projects_executions"("tenant_id", "person_user_id");

  -- Per session, the first of: its live or last claim, its parent's person,
  -- its private machine, the creator of its Run. Parents resolve first, to a
  -- depth of 8. 'local-operator' is the installation's own key, not a person.
  WITH RECURSIVE "own" AS (
    SELECT
      e."id",
      e."tenant_id",
      e."parent_execution_id",
      (
        SELECT c."owner_user_id" FROM "projects_issue_claims" c
        WHERE c."tenant_id" = e."tenant_id" AND c."execution_id" = e."id"
          AND c."owner_user_id" NOT IN ('', 'local-operator')
        ORDER BY (c."released_at" IS NULL) DESC, c."started_at" DESC, c."id" DESC
        LIMIT 1
      ) AS "claimed",
      (
        SELECT m."owner_user_id"
        FROM "projects_execution_runtime_bindings" b
        JOIN "projects_machines" m
          ON m."tenant_id" = b."tenant_id" AND m."id" = b."machine_id"
        WHERE b."tenant_id" = e."tenant_id" AND b."execution_id" = e."id"
          AND m."visibility" = 'private'
          AND m."owner_user_id" NOT IN ('', 'local-operator')
      ) AS "hosted",
      (
        SELECT r."created_by_user_id" FROM "projects_runs" r
        WHERE r."tenant_id" = e."tenant_id" AND r."id" = e."run_id"
          AND r."created_by_user_id" NOT IN ('', 'local-operator')
      ) AS "created"
    FROM "projects_executions" e
  ),
  "resolved" AS (
    SELECT o."id", o."tenant_id", COALESCE(o."claimed", o."hosted", o."created") AS "person", 0 AS "depth"
    FROM "own" o
    WHERE o."parent_execution_id" IS NULL
    UNION ALL
    SELECT o."id", o."tenant_id", COALESCE(o."claimed", p."person", o."hosted", o."created"), p."depth" + 1
    FROM "own" o
    JOIN "resolved" p
      ON p."tenant_id" = o."tenant_id" AND p."id" = o."parent_execution_id"
    WHERE p."depth" < 8
  )
  UPDATE "projects_executions" e
  SET "person_user_id" = r."person"
  FROM "resolved" r
  WHERE e."tenant_id" = r."tenant_id" AND e."id" = r."id" AND r."person" IS NOT NULL;

  -- An open Run without a creator takes the person of its first session that
  -- has one, a top-level session before a child.
  UPDATE "projects_runs" r
  SET "created_by_user_id" = (
    SELECT e."person_user_id" FROM "projects_executions" e
    WHERE e."tenant_id" = r."tenant_id" AND e."run_id" = r."id"
      AND e."person_user_id" IS NOT NULL
    ORDER BY e."delegation_depth", e."created_at", e."id"
    LIMIT 1
  )
  WHERE r."created_by_user_id" IS NULL
    AND r."status" NOT IN ('completed', 'canceled', 'failed')
    AND EXISTS (
      SELECT 1 FROM "projects_executions" e
      WHERE e."tenant_id" = r."tenant_id" AND e."run_id" = r."id"
        AND e."person_user_id" IS NOT NULL
    );
END
$$;
