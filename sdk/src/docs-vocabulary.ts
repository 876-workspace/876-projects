import type { DocsUnitKind } from './docs-templates.js'

/** Plain names for page kinds, shown in Coverage and Maintain lists. */
export const DOCS_KIND_LABELS: Record<DocsUnitKind, string> = {
  overview: 'Overview',
  architecture: 'Architecture',
  feature: 'Feature',
  workflow: 'Workflow',
  'business-rule': 'Business rule',
  concept: 'Concept',
  'how-to': 'How-to guide',
  decision: 'Decision',
  integration: 'Integration',
  endpoint: 'API endpoint',
  event: 'Event',
  'data-model': 'Data model',
  error: 'Error',
  'sdk-resource': 'SDK resource',
  'sdk-method': 'SDK method',
  symbol: 'Function or type',
  'cli-command': 'CLI command',
  config: 'Configuration',
  metric: 'Metric',
  'analytics-report': 'Report',
  job: 'Job',
  module: 'Code module',
  component: 'Component',
}
