-- Cursor is a harness, independent of the model provider it runs.
-- The harness catalog row is already part of the execution foundation seed;
-- this fills its missing native route without overwriting any edited row.
INSERT INTO "projects_ai_harness_routes"
    ("id", "harness_key", "route_key", "provider_key", "created_at")
VALUES
    ('aiharr_cursor-native', 'cursor', 'native', NULL, EXTRACT(EPOCH FROM NOW())::BIGINT)
ON CONFLICT DO NOTHING;
