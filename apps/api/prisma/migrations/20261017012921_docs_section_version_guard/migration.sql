-- Adds the per-section compare-and-swap guard: (id, version) is unique so
-- section patches can target an expected version atomically. A stale write
-- fails with P2025 instead of silently overwriting a concurrent edit.
CREATE UNIQUE INDEX "projects_docs_sections_id_version_key" ON "projects_docs_sections"("id", "version");
