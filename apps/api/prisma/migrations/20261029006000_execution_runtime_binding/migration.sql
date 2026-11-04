CREATE TABLE "projects_execution_runtime_bindings" (
    "execution_id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "authority" TEXT NOT NULL,
    "task_ref" TEXT,
    "thread_ref" TEXT,
    "run_ref" TEXT,
    "node_ref" TEXT,
    "harness" TEXT,
    "model" TEXT,
    "reasoning_effort" TEXT,
    "access_mode" TEXT,
    "metadata" JSONB,
    CONSTRAINT "projects_execution_runtime_bindings_pkey" PRIMARY KEY ("execution_id"),
    CONSTRAINT "projects_execution_runtime_bindings_authority_check" CHECK ("authority" IN ('projects', 'external')),
    CONSTRAINT "projects_execution_runtime_bindings_execution_id_fkey" FOREIGN KEY ("execution_id") REFERENCES "projects_executions"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
