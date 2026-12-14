-- Keep the live event metadata and replay key; move only the already-scrubbed payload.
ALTER TABLE projects_runtime_events ADD COLUMN payload_archived_at BIGINT;

CREATE TABLE projects_runtime_event_payload_archive (
  tenant_id TEXT NOT NULL,
  observer_instance_id TEXT NOT NULL,
  source_event_id TEXT NOT NULL,
  safe_attributes_json JSONB,
  omitted_attributes JSONB,
  archived_at BIGINT NOT NULL,
  PRIMARY KEY (tenant_id, observer_instance_id, source_event_id),
  CONSTRAINT runtime_event_payload_archive_event_fkey
    FOREIGN KEY (tenant_id, observer_instance_id, source_event_id)
    REFERENCES projects_runtime_events (tenant_id, observer_instance_id, source_event_id) ON DELETE CASCADE,
  CONSTRAINT runtime_event_payload_archive_not_empty
    CHECK (safe_attributes_json IS NOT NULL OR omitted_attributes IS NOT NULL)
);

CREATE INDEX runtime_events_payload_archive_scan_idx
  ON projects_runtime_events (received_at, id)
  WHERE payload_archived_at IS NULL AND execution_id IS NOT NULL
    AND (safe_attributes_json IS NOT NULL OR omitted_attributes IS NOT NULL);
