-- Value-list checks and the subject-entity index for documentation
-- publications (D02). The kinds are the doc set keys (DOCS_SET_KEYS) and the
-- visibilities are DOCS_VISIBILITIES.
ALTER TABLE "projects_docs_publications"
  ADD CONSTRAINT "projects_docs_publications_kind_check"
    CHECK ("kind" IN (
      'overview',
      'get-started',
      'guides',
      'knowledge-base',
      'api-reference',
      'sdk-reference',
      'error-reference',
      'cli-reference',
      'mcp-tools',
      'configuration',
      'metrics',
      'changelog',
      'internals'
    ));

ALTER TABLE "projects_docs_publications"
  ADD CONSTRAINT "projects_docs_publications_visibility_check"
    CHECK ("visibility" IN ('internal', 'customer'));

CREATE INDEX "projects_docs_publications_tenant_id_subject_entity_id_idx"
  ON "projects_docs_publications"("tenant_id", "subject_entity_id");
