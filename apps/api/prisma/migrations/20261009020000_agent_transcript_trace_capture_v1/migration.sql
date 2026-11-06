ALTER TABLE "projects_project_development_policies"
  ADD COLUMN "trace_capture" TEXT NOT NULL DEFAULT 'off',
  ADD COLUMN "capture_main_agent" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "capture_subagents" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "transcript_retention_days" INTEGER DEFAULT 30,
  ADD COLUMN "trace_retention_days" INTEGER DEFAULT 30,
  ADD COLUMN "capture_tool_payloads" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "projects_agent_transcripts"
  ADD COLUMN "capture_key" TEXT,
  ADD COLUMN "chunk_index" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "scope" TEXT NOT NULL DEFAULT 'session',
  ADD COLUMN "source_agent_id" TEXT,
  ADD COLUMN "source_session_ref" TEXT,
  ADD COLUMN "storage_upload_session_id" TEXT,
  ADD COLUMN "mime_type" TEXT,
  ADD COLUMN "source_format_version" TEXT,
  ADD COLUMN "encoding" TEXT NOT NULL DEFAULT 'identity',
  ADD COLUMN "capture_status" TEXT NOT NULL DEFAULT 'pending',
  ADD COLUMN "content_sha256" TEXT,
  ADD COLUMN "redaction_rules_version" TEXT,
  ADD COLUMN "captured_at" BIGINT,
  ADD COLUMN "failure_code" TEXT;

UPDATE "projects_agent_transcripts"
SET "capture_key" = "id",
    "capture_status" = CASE WHEN "file_id" IS NULL THEN 'failed' ELSE 'captured' END
WHERE "capture_key" IS NULL;

ALTER TABLE "projects_agent_transcripts"
  ALTER COLUMN "capture_key" SET NOT NULL,
  ALTER COLUMN "file_id" DROP NOT NULL;

CREATE UNIQUE INDEX "projects_agent_transcripts_tenant_id_harness_session_id_capture_key_key"
  ON "projects_agent_transcripts"("tenant_id", "harness_session_id", "capture_key");
CREATE INDEX "projects_agent_transcripts_tenant_id_capture_status_updated_at_idx"
  ON "projects_agent_transcripts"("tenant_id", "capture_status", "updated_at");

CREATE TABLE "projects_agent_transcript_segments" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "transcript_id" TEXT NOT NULL,
  "run_id" TEXT NOT NULL,
  "execution_id" TEXT,
  "start_offset" BIGINT,
  "end_offset" BIGINT,
  "started_at" BIGINT,
  "ended_at" BIGINT,
  "created_at" BIGINT NOT NULL,
  "updated_at" BIGINT NOT NULL,
  CONSTRAINT "projects_agent_transcript_segments_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "projects_agent_transcript_segments"
  ADD CONSTRAINT "projects_agent_transcript_segments_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "projects_agent_transcript_segments_transcript_id_fkey"
    FOREIGN KEY ("transcript_id") REFERENCES "projects_agent_transcripts"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "projects_agent_transcript_segments_run_id_fkey"
    FOREIGN KEY ("run_id") REFERENCES "projects_implementation_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "projects_agent_transcript_segments_execution_id_fkey"
    FOREIGN KEY ("execution_id") REFERENCES "projects_agent_executions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE UNIQUE INDEX "projects_agent_transcript_segments_transcript_id_run_id_execution_id_key"
  ON "projects_agent_transcript_segments"("transcript_id", "run_id", "execution_id");
CREATE INDEX "projects_agent_transcript_segments_tenant_id_run_id_started_at_idx"
  ON "projects_agent_transcript_segments"("tenant_id", "run_id", "started_at");
CREATE INDEX "projects_agent_transcript_segments_tenant_id_execution_id_idx"
  ON "projects_agent_transcript_segments"("tenant_id", "execution_id");

CREATE TABLE "projects_agent_trace_artifacts" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "harness_session_id" TEXT,
  "execution_id" TEXT,
  "run_id" TEXT,
  "capture_key" TEXT NOT NULL,
  "chunk_index" INTEGER NOT NULL DEFAULT 0,
  "storage_upload_session_id" TEXT,
  "file_id" TEXT,
  "format" TEXT NOT NULL DEFAULT 'ndjson',
  "encoding" TEXT NOT NULL DEFAULT 'identity',
  "event_count" INTEGER NOT NULL DEFAULT 0,
  "byte_size" INTEGER NOT NULL DEFAULT 0,
  "capture_policy" TEXT NOT NULL,
  "capture_status" TEXT NOT NULL DEFAULT 'pending',
  "redaction_status" TEXT NOT NULL DEFAULT 'pending',
  "content_sha256" TEXT,
  "redaction_rules_version" TEXT,
  "started_at" BIGINT,
  "ended_at" BIGINT,
  "captured_at" BIGINT,
  "failure_code" TEXT,
  "created_at" BIGINT NOT NULL,
  "updated_at" BIGINT NOT NULL,
  CONSTRAINT "projects_agent_trace_artifacts_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "projects_agent_trace_artifacts"
  ADD CONSTRAINT "projects_agent_trace_artifacts_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "projects_agent_trace_artifacts_harness_session_id_fkey"
    FOREIGN KEY ("harness_session_id") REFERENCES "projects_harness_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "projects_agent_trace_artifacts_execution_id_fkey"
    FOREIGN KEY ("execution_id") REFERENCES "projects_agent_executions"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "projects_agent_trace_artifacts_run_id_fkey"
    FOREIGN KEY ("run_id") REFERENCES "projects_implementation_runs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE UNIQUE INDEX "projects_agent_trace_artifacts_tenant_id_harness_session_id_capture_key_key"
  ON "projects_agent_trace_artifacts"("tenant_id", "harness_session_id", "capture_key");
CREATE INDEX "projects_agent_trace_artifacts_tenant_id_run_id_idx"
  ON "projects_agent_trace_artifacts"("tenant_id", "run_id");
CREATE INDEX "projects_agent_trace_artifacts_tenant_id_execution_id_idx"
  ON "projects_agent_trace_artifacts"("tenant_id", "execution_id");
CREATE INDEX "projects_agent_trace_artifacts_tenant_id_capture_status_updated_at_idx"
  ON "projects_agent_trace_artifacts"("tenant_id", "capture_status", "updated_at");
