import type { DocsUnitKind } from './docs-templates.js'
import type { DocsAudience, DocsPageMode } from './types/docs.js'

export const DOCS_UNIT_STATUSES = [
  'stub',
  'draft',
  'verified',
  'stale',
] as const
export type DocsUnitStatus = (typeof DOCS_UNIT_STATUSES)[number]
export const DOCS_CONFIDENCES = ['observed', 'inferred'] as const
export const DOCS_RULE_STATUSES = [
  'specified',
  'observed',
  'undefined',
] as const

type Definitions<K extends string> = Record<K, { definition: string }>

export const docsModeVocabulary = {
  overview: {
    definition: 'Orients a newcomer: what this is, who uses it, what it does.',
  },
  tutorial: {
    definition: 'Teaches by doing one first task from start to finish.',
  },
  'how-to': { definition: 'Gets one known task done, step by step.' },
  reference: {
    definition: 'States exact facts to look up: fields, parameters, values.',
  },
  explanation: { definition: 'Explains how and why something works.' },
  runbook: { definition: 'Says how to operate or recover something.' },
  architecture: {
    definition: 'Explains the structure and the choices behind it.',
  },
} satisfies Definitions<DocsPageMode>

export const docsAudienceVocabulary = {
  user: { definition: 'Uses the product.' },
  developer: { definition: 'Builds on it or changes it.' },
  operator: { definition: 'Runs it in production.' },
  administrator: { definition: 'Sets it up for an organization.' },
  internal: { definition: 'The team that owns it.' },
} satisfies Definitions<DocsAudience>

export const docsUnitStatusVocabulary = {
  stub: {
    definition:
      'The page exists and its source is mapped; nothing has been written.',
  },
  draft: {
    definition: 'Written by an agent; not yet checked against merged code.',
  },
  verified: { definition: 'Checked against the merged code it describes.' },
  stale: {
    definition: 'The code it describes changed after it was last verified.',
  },
} satisfies Definitions<DocsUnitStatus>

export const docsConfidenceVocabulary = {
  observed: { definition: 'Read directly from the code.' },
  inferred: {
    definition: 'Concluded from indirect evidence; say what is unknown.',
  },
} satisfies Definitions<(typeof DOCS_CONFIDENCES)[number]>

export const docsRuleStatusVocabulary = {
  specified: {
    definition: 'A person stated or approved it. Name the Decision.',
  },
  observed: { definition: 'Read from code; no person stated it.' },
  undefined: { definition: 'The code makes a choice nobody decided.' },
} satisfies Definitions<(typeof DOCS_RULE_STATUSES)[number]>

export const docsEntityDepthVocabulary = {
  stub: { definition: 'Mapped; no page has content.' },
  outline: {
    definition: 'The overview is written; detail pages are missing or stubs.',
  },
  documented: {
    definition:
      "Every page the organization's depth requires exists and none is a stub or stale.",
  },
} satisfies Definitions<'stub' | 'outline' | 'documented'>

export function generateDocsVocabularyDocument(): string {
  const sections: [string, Record<string, { definition: string }>][] = [
    ['Page modes', docsModeVocabulary],
    ['Audiences', docsAudienceVocabulary],
    ['Page statuses', docsUnitStatusVocabulary],
    ['Confidence', docsConfidenceVocabulary],
    ['Rule statuses', docsRuleStatusVocabulary],
    ['Entity documentation depth', docsEntityDepthVocabulary],
  ]
  return sections
    .map(([heading, entries]) =>
      [
        `## ${heading}`,
        '',
        '| Value | Meaning |',
        '| --- | --- |',
        ...Object.entries(entries).map(
          ([key, value]) => `| \`${key}\` | ${value.definition} |`
        ),
      ].join('\n')
    )
    .join('\n\n')
}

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
  type: 'Type',
  symbol: 'Function or type',
  'cli-command': 'CLI command',
  config: 'Configuration',
  metric: 'Metric',
  'analytics-report': 'Report',
  job: 'Job',
  module: 'Code module',
  component: 'Component',
  'ui-surface': 'Screen',
  permissions: 'Permissions',
  runbook: 'Runbook',
  quickstart: 'Quickstart',
  message: 'Email or message',
}
