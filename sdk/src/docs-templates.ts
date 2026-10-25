import type { DocsPageMode } from './types/docs.js'

/** Documentation unit modes reuse the existing page vocabulary. */
export type DocsMode = DocsPageMode
export const DOCS_UNIT_KINDS = [
  'overview',
  'architecture',
  'module',
  'endpoint',
  'data-model',
  'symbol',
  'component',
  'cli-command',
  'config',
  'error',
  'event',
  'job',
  'concept',
  'how-to',
  'decision',
] as const
export type DocsUnitKind = (typeof DOCS_UNIT_KINDS)[number]
export interface DocsTemplateField {
  name: string
  type: string
  required: boolean
  description: string
}
export interface DocsTemplate {
  kind: DocsUnitKind
  title: string
  modeledOn: string
  mode: DocsMode
  fields: DocsTemplateField[]
  sections: string[]
}

function template(
  kind: DocsUnitKind,
  modeledOn: string,
  mode: DocsMode,
  fields: Record<string, string>,
  sections: string[]
): DocsTemplate {
  return {
    kind,
    title: kind,
    modeledOn,
    mode,
    fields: Object.entries(fields).map(([name, type]) => ({
      name,
      type,
      required: true,
      description: `${name}: observed ${kind} contract; state unknowns explicitly.`,
    })),
    sections,
  }
}
export const DOCS_TEMPLATES: Record<DocsUnitKind, DocsTemplate> = {
  overview: template(
    'overview',
    'C4 context',
    'overview',
    {
      purpose: 'string',
      users: 'string[]',
      capabilities: 'string[]',
      quickstart: 'string',
      boundaries: 'string[]',
    },
    ['Purpose', 'Quickstart', 'Capabilities', 'Boundaries']
  ),
  architecture: template(
    'architecture',
    'C4',
    'architecture',
    {
      context: 'string',
      containers: 'object[]',
      dependencies: 'object[]',
      dataFlow: 'string',
      constraints: 'string[]',
    },
    ['Context', 'Containers', 'Data flow', 'Constraints']
  ),
  module: template(
    'module',
    'Diataxis',
    'explanation',
    {
      purpose: 'string',
      entryPoints: 'string[]',
      dependencies: 'string[]',
      exports: 'string[]',
      invariants: 'string[]',
    },
    ['Responsibility', 'Public surface', 'Dependencies', 'Invariants']
  ),
  endpoint: template(
    'endpoint',
    'Stripe / OpenAPI',
    'reference',
    {
      method: 'string',
      path: 'string',
      auth: 'string',
      scopes: 'string[]',
      params: '{name,in,type,required,default,description}[]',
      requestBody: 'schema',
      responses: '{status:schema}',
      errors: 'string[]',
      sideEffects: 'string[]',
      example: 'string',
    },
    [
      'Request',
      'Authentication',
      'Parameters',
      'Responses',
      'Errors',
      'Side effects',
      'Example',
    ]
  ),
  'data-model': template(
    'data-model',
    'Prisma / SQL',
    'reference',
    {
      name: 'string',
      fields: '{name,type,required,default}[]',
      relations: 'object[]',
      indexes: 'string[]',
      constraints: 'string[]',
    },
    ['Fields', 'Relations', 'Indexes', 'Constraints']
  ),
  symbol: template(
    'symbol',
    'JSDoc',
    'reference',
    {
      signature: 'string',
      parameters: 'object[]',
      returns: 'string',
      throws: 'string[]',
      example: 'string',
    },
    ['Signature', 'Parameters', 'Returns', 'Throws', 'Example']
  ),
  component: template(
    'component',
    'Radix / shadcn / Tailwind',
    'reference',
    {
      import: 'string',
      props: '{name,type,default,required}[]',
      parts: 'string[]',
      variants: 'object[]',
      a11y: '{role,keys}',
      utilities: '{class,css}[]',
    },
    ['Usage', 'Props', 'Parts', 'Variants', 'Accessibility', 'Utilities']
  ),
  'cli-command': template(
    'cli-command',
    'clig.dev',
    'reference',
    {
      usage: 'string',
      args: 'object[]',
      flags: '{long,short,type,default,env}[]',
      exitCodes: '{code:meaning}',
      env: 'object[]',
    },
    ['Usage', 'Arguments', 'Flags', 'Exit codes', 'Environment']
  ),
  config: template(
    'config',
    '12-factor',
    'reference',
    { keys: '{name,type,default,required,secret,scope,description}[]' },
    ['Keys', 'Precedence', 'Examples']
  ),
  error: template(
    'error',
    'Firebase',
    'reference',
    {
      code: 'string',
      namespace: 'string',
      status: 'number',
      meaning: 'string',
      causes: 'string[]',
      resolution: 'string[]',
      thrownBy: 'string[]',
      retryable: 'boolean',
    },
    ['Meaning', 'Causes', 'Resolution', 'Retry behavior']
  ),
  event: template(
    'event',
    'AsyncAPI',
    'reference',
    {
      name: 'string',
      payload: 'schema',
      producer: 'string',
      consumers: 'string[]',
      delivery: 'string',
      ordering: 'string',
      example: 'string',
    },
    ['Payload', 'Producers and consumers', 'Delivery', 'Example']
  ),
  job: template(
    'job',
    'SRE runbooks',
    'runbook',
    {
      trigger: 'string',
      inputs: 'schema',
      outputs: 'schema',
      retries: 'string',
      idempotency: 'string',
      failureRecovery: 'string',
    },
    ['Trigger', 'Inputs and outputs', 'Retries', 'Recovery']
  ),
  concept: template(
    'concept',
    'Diataxis',
    'explanation',
    {
      definition: 'string',
      invariants: 'string[]',
      relationships: 'string[]',
      examples: 'string[]',
    },
    ['Definition', 'Invariants', 'Relationships', 'Examples']
  ),
  'how-to': template(
    'how-to',
    'Diataxis',
    'how-to',
    {
      goal: 'string',
      prerequisites: 'string[]',
      steps: 'string[]',
      verification: 'string',
      troubleshooting: 'string[]',
    },
    ['Prerequisites', 'Steps', 'Verification', 'Troubleshooting']
  ),
  decision: template(
    'decision',
    'Nygard ADR',
    'architecture',
    {
      status: 'string',
      context: 'string',
      decision: 'string',
      consequences: 'string[]',
      alternatives: 'string[]',
    },
    ['Status', 'Context', 'Decision', 'Consequences', 'Alternatives']
  ),
}
export function compactDocsTemplate(kind: DocsUnitKind): string {
  const t = DOCS_TEMPLATES[kind]
  return `${kind} (${t.mode}; ${t.modeledOn})\nFields: ${t.fields.map((f) => `${f.name}:${f.type}`).join('; ')}\nSections: ${t.sections.join(', ')}`
}
export const DOCS_PROJECT_TYPES = [
  'web-app',
  'service-api',
  'library-sdk',
  'ui-kit',
  'cli',
  'mobile-desktop',
  'game-engine',
  'data-pipeline',
  'infrastructure',
  'embedded',
] as const
export type DocsProjectType = (typeof DOCS_PROJECT_TYPES)[number]
export interface DocsContainerProfile {
  path: string
  name: string
  type: DocsProjectType
  prototype: boolean
  signals: string[]
}
export interface DocsProjectProfile {
  containers: DocsContainerProfile[]
  classifiedAt: string
  detectorVersion: string
}
/** Unit identity preserves the container path (including root '.'). */
export function docsUnitKey(
  kind: DocsUnitKind,
  container: string,
  name: string
): string {
  return `${kind}:${container.replace(/\\/g, '/').replace(/\/$/, '') || '.'}/${name.replace(/^\//, '')}`
}
