-- Type pages (Phase 9 unit kind `type`) belong to the SDK reference, like
-- SDK resources and methods, so a new type page joins that publication
-- instead of the knowledge base.
CREATE OR REPLACE FUNCTION "projects_docs_set_key"("unit_kind" TEXT, "generator" TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT COALESCE(
    (SELECT set_key FROM (VALUES
      ('openapi', 'api-reference'),
      ('schema', 'api-reference'),
      ('error-catalog', 'error-reference'),
      ('typedoc', 'sdk-reference'),
      ('cli', 'cli-reference'),
      ('mcp-tool-registry', 'mcp-tools'),
      ('config', 'configuration'),
      ('job-registry', 'internals'),
      ('storybook', 'internals')
    ) AS by_generator(generator_name, set_key)
    WHERE generator_name = "generator"),
    (SELECT set_key FROM (VALUES
      ('overview', 'overview'),
      ('architecture', 'overview'),
      ('quickstart', 'get-started'),
      ('how-to', 'guides'),
      ('runbook', 'guides'),
      ('feature', 'knowledge-base'),
      ('workflow', 'knowledge-base'),
      ('business-rule', 'knowledge-base'),
      ('concept', 'knowledge-base'),
      ('permissions', 'knowledge-base'),
      ('ui-surface', 'knowledge-base'),
      ('integration', 'knowledge-base'),
      ('message', 'knowledge-base'),
      ('decision', 'knowledge-base'),
      ('endpoint', 'api-reference'),
      ('event', 'api-reference'),
      ('data-model', 'api-reference'),
      ('error', 'error-reference'),
      ('sdk-resource', 'sdk-reference'),
      ('sdk-method', 'sdk-reference'),
      ('type', 'sdk-reference'),
      ('symbol', 'sdk-reference'),
      ('cli-command', 'cli-reference'),
      ('config', 'configuration'),
      ('metric', 'metrics'),
      ('analytics-report', 'metrics'),
      ('module', 'internals'),
      ('component', 'internals'),
      ('job', 'internals')
    ) AS by_kind(kind_name, set_key)
    WHERE kind_name = "unit_kind")
  );
$$;
