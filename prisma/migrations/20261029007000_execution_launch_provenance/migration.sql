CREATE TABLE "projects_execution_launch_provenance" (
  "execution_id" TEXT NOT NULL,
  "launch_source" TEXT NOT NULL,
  "requested_harness" TEXT,
  "resolved_harness" TEXT,
  "requested_model" TEXT,
  "resolved_model" TEXT,
  "requested_effort" TEXT,
  "resolved_effort" TEXT,
  "requested_access" TEXT,
  "resolved_access" TEXT,
  "task_id" TEXT,
  "brief_id" TEXT,
  CONSTRAINT "projects_execution_launch_provenance_pkey" PRIMARY KEY ("execution_id"),
  CONSTRAINT "projects_execution_launch_provenance_execution_id_fkey"
    FOREIGN KEY ("execution_id") REFERENCES "projects_executions"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
