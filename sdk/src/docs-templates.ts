import type { DocGeneratorName } from './doc-generator-contracts.js'
import type { DocsPageMode } from './types/docs.js'
import type { SoftwareEntityKind, SoftwareProfile } from './types/software.js'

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
  'feature',
  'workflow',
  'business-rule',
  'integration',
  'sdk-resource',
  'sdk-method',
  'metric',
  'analytics-report',
] as const
export type DocsUnitKind = (typeof DOCS_UNIT_KINDS)[number]
export const DOCS_UNIT_ENTITY_SHAPE: Record<
  DocsUnitKind,
  | {
      creates: { kind: SoftwareEntityKind; profile: SoftwareProfile }
      onlyIn?: readonly DocsProjectType[]
    }
  | { attachesTo: 'owner' | 'sdk-resource' }
> = {
  overview: { attachesTo: 'owner' },
  architecture: { attachesTo: 'owner' },
  module: { creates: { kind: 'module', profile: 'generic' } },
  endpoint: { creates: { kind: 'api-resource', profile: 'http-api' } },
  'data-model': { creates: { kind: 'data-model', profile: 'data-model' } },
  symbol: { attachesTo: 'owner' },
  component: {
    creates: { kind: 'component', profile: 'generic' },
    onlyIn: ['ui-kit'],
  },
  'cli-command': { attachesTo: 'owner' },
  config: { attachesTo: 'owner' },
  error: { attachesTo: 'owner' },
  event: { attachesTo: 'owner' },
  job: { creates: { kind: 'worker', profile: 'worker-job' } },
  concept: { attachesTo: 'owner' },
  'how-to': { attachesTo: 'owner' },
  decision: { attachesTo: 'owner' },
  feature: { creates: { kind: 'feature', profile: 'product-feature' } },
  workflow: { creates: { kind: 'workflow', profile: 'workflow' } },
  'business-rule': {
    creates: { kind: 'business-rule', profile: 'business-rule' },
  },
  integration: { creates: { kind: 'integration', profile: 'generic' } },
  'sdk-resource': { creates: { kind: 'api-resource', profile: 'sdk-library' } },
  'sdk-method': { attachesTo: 'sdk-resource' },
  metric: { attachesTo: 'owner' },
  'analytics-report': { attachesTo: 'owner' },
}

export const SOFTWARE_CONTAINER_SHAPE: Record<
  DocsProjectType,
  { kind: SoftwareEntityKind; profile: SoftwareProfile } | { skip: string }
> = {
  'library-sdk': { kind: 'package', profile: 'sdk-library' },
  'ui-kit': { kind: 'package', profile: 'sdk-library' },
  'service-api': { kind: 'service', profile: 'http-api' },
  'web-app': { kind: 'application', profile: 'product-feature' },
  'mobile-desktop': { kind: 'application', profile: 'product-feature' },
  cli: { kind: 'application', profile: 'cli' },
  'game-engine': { kind: 'application', profile: 'generic' },
  embedded: { kind: 'application', profile: 'generic' },
  'data-pipeline': { kind: 'workflow', profile: 'workflow' },
  infrastructure: {
    skip: 'Infrastructure is deployment configuration, not a documented product surface.',
  },
}
export interface DocsTemplateField {
  name: string
  type: string
  required: boolean
  description: string
  /** The template section this field is shown under. */
  section: string
}
export interface DocsTemplate {
  kind: DocsUnitKind
  title: string
  modeledOn: string
  mode: DocsMode
  fields: DocsTemplateField[]
  sections: string[]
  /** One sentence on what the page must let a reader do. */
  purpose?: string
  /** Exhibits that suit this kind; optional for authors, never required. */
  exhibits?: string[]
}

/** Field spec: a type, or a type with what to put in the field. */
type FieldSpec = string | readonly [type: string, description: string]

const FIELD_SECTIONS: Partial<Record<DocsUnitKind, Record<string, string>>> = {
  overview: { users: 'Purpose' },
  architecture: { dependencies: 'Containers' },
  module: {
    purpose: 'Responsibility',
    entryPoints: 'Public surface',
    exports: 'Public surface',
  },
  endpoint: {
    method: 'Request',
    path: 'Request',
    requestBody: 'Request',
    auth: 'Authentication',
    permissions: 'Authentication',
    dataScope: 'Authentication',
    params: 'Parameters',
  },
  'data-model': { name: 'Fields' },
  component: { import: 'Usage', a11y: 'Accessibility' },
  'cli-command': { args: 'Arguments', env: 'Environment' },
  error: {
    code: 'Meaning',
    namespace: 'Meaning',
    status: 'Meaning',
    thrownBy: 'Causes',
    retryable: 'Retry behavior',
  },
  event: {
    name: 'Payload',
    producer: 'Producers and consumers',
    consumers: 'Producers and consumers',
    ordering: 'Delivery',
  },
  job: {
    inputs: 'Inputs and outputs',
    outputs: 'Inputs and outputs',
    idempotency: 'Retries',
    failureRecovery: 'Recovery',
  },
  'how-to': { goal: 'Prerequisites' },
  feature: {
    purpose: 'Overview',
    actors: 'Overview',
    entryPoints: 'How it works',
    behaviour: 'How it works',
    dependsOn: 'Dependencies',
  },
  workflow: {
    participants: 'Sequence',
    steps: 'Sequence',
    idempotency: 'Failure paths',
  },
  'business-rule': {
    status: 'Rule',
    triggers: 'Rule',
    inputs: 'Inputs and outcome',
    outcome: 'Inputs and outcome',
    formula: 'Inputs and outcome',
    enforcedAt: 'Where it is enforced',
  },
  integration: {
    provider: 'Purpose',
    direction: 'Purpose',
    auth: 'Authentication',
    config: 'Configuration',
  },
  'sdk-resource': {
    name: 'Overview',
    package: 'Overview',
    description: 'Overview',
    object: 'The object',
    events: 'Methods',
  },
  'sdk-method': { resource: 'Usage', signature: 'Usage', since: 'Usage' },
  metric: {
    key: 'Definition',
    category: 'Definition',
    unit: 'Definition',
    source: 'How it is computed',
    owner: 'Where it is shown',
    dataScope: 'Where it is shown',
  },
  'analytics-report': {
    key: 'What it answers',
    owner: 'What it answers',
    category: 'What it answers',
    dataScope: 'What it answers',
    definition: 'What it answers',
    source: 'What it answers',
  },
}

function sectionKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z]/g, '')
}

/** The section a field belongs to; throws when it has no home. */
function fieldSection(
  kind: DocsUnitKind,
  name: string,
  sections: readonly string[]
): string {
  const section =
    sections.find((entry) => sectionKey(entry) === sectionKey(name)) ??
    FIELD_SECTIONS[kind]?.[name]
  if (!section || !sections.includes(section))
    throw new Error(`Docs template ${kind}: field ${name} has no section.`)
  return section
}

export function defineDocsTemplate(
  kind: DocsUnitKind,
  modeledOn: string,
  mode: DocsMode,
  fields: Record<string, FieldSpec>,
  sections: string[],
  extra: { purpose?: string; exhibits?: string[] } = {}
): DocsTemplate {
  return {
    kind,
    title: kind,
    modeledOn,
    mode,
    fields: Object.entries(fields).map(([name, spec]) => ({
      name,
      type: typeof spec === 'string' ? spec : spec[0],
      required: true,
      description:
        typeof spec === 'string'
          ? `${name}: observed ${kind} contract; state unknowns explicitly.`
          : spec[1],
      section: fieldSection(kind, name, sections),
    })),
    sections,
    ...extra,
  }
}
export const DOCS_TEMPLATES: Record<DocsUnitKind, DocsTemplate> = {
  overview: defineDocsTemplate(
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
  architecture: defineDocsTemplate(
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
  module: defineDocsTemplate(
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
  endpoint: defineDocsTemplate(
    'endpoint',
    'Stripe / OpenAPI',
    'reference',
    {
      method: 'string',
      path: 'string',
      auth: 'string',
      permissions: [
        'string[]',
        'What the credential must be allowed to do, by exact permission or role name. Empty when the route is public.',
      ],
      dataScope: [
        'string',
        "Which records one call can reach: the caller's own, one organization's, or every organization's. Name who may use the widest reach.",
      ],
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
  'data-model': defineDocsTemplate(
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
  symbol: defineDocsTemplate(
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
  component: defineDocsTemplate(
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
  'cli-command': defineDocsTemplate(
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
  config: defineDocsTemplate(
    'config',
    '12-factor',
    'reference',
    { keys: '{name,type,default,required,secret,scope,description}[]' },
    ['Keys', 'Precedence', 'Examples']
  ),
  error: defineDocsTemplate(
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
  event: defineDocsTemplate(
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
  job: defineDocsTemplate(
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
  concept: defineDocsTemplate(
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
  'how-to': defineDocsTemplate(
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
  decision: defineDocsTemplate(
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
  feature: defineDocsTemplate(
    'feature',
    'Stripe product guides',
    'explanation',
    {
      purpose: [
        'string',
        'What a user or system can accomplish, in one or two plain sentences.',
      ],
      actors: ['string[]', 'Who uses it: roles, apps or systems.'],
      entryPoints: [
        'string[]',
        'Where it starts: UI routes, endpoints, SDK methods or commands, each with its source path.',
      ],
      behaviour: [
        'string[]',
        'Observable behaviour, one statement each, as the code does it today.',
      ],
      businessRules: [
        'string[]',
        'Unit keys of the business-rule pages this feature applies.',
      ],
      dependsOn: [
        'string[]',
        'Entity or unit keys of the SDKs, services, integrations and data models it uses.',
      ],
      limits: [
        'string[]',
        'Known limits, unsupported cases and anything you could not confirm.',
      ],
    },
    ['Overview', 'How it works', 'Business rules', 'Dependencies', 'Limits'],
    {
      purpose:
        'A reader learns what the feature does and how it works without reading its code.',
      exhibits: ['diagram.flow', 'explainer.steps'],
    }
  ),
  workflow: defineDocsTemplate(
    'workflow',
    'C4 dynamic diagram',
    'explanation',
    {
      trigger: [
        'string',
        'What starts the workflow: a user action, request, event or schedule.',
      ],
      participants: [
        '{name,kind,entityKey}[]',
        'Every app, service, SDK, store or provider that takes part.',
      ],
      steps: [
        '{actor,action,sync,source}[]',
        'The sequence in order. sync is true when the caller waits; source is the path or path#symbol that performs the step.',
      ],
      sideEffects: [
        'string[]',
        'Records written, messages sent, files stored and events emitted.',
      ],
      failurePaths: [
        '{at,behaviour,recovery}[]',
        'For each step that can fail: what the user or caller sees and how the system recovers.',
      ],
      idempotency: [
        'string',
        'What a retry does: safe, deduplicated by a key (name it), or creates duplicates.',
      ],
      completion: [
        'string',
        'The observable end state that shows it finished.',
      ],
    },
    ['Trigger', 'Sequence', 'Side effects', 'Failure paths', 'Completion'],
    {
      purpose:
        'A reader can answer "what happens when…" step by step, including when something fails.',
      exhibits: ['diagram.sequence', 'diagram.states'],
    }
  ),
  'business-rule': defineDocsTemplate(
    'business-rule',
    'Domain-driven design policy',
    'reference',
    {
      rule: [
        'string',
        'The rule as one plain sentence a non-developer can read.',
      ],
      status: [
        "'specified'|'observed'|'undefined'",
        'specified: a person stated or approved it. observed: you read it from code with no stated requirement. undefined: the code makes a choice nobody decided.',
      ],
      inputs: [
        '{name,type,source}[]',
        'Values the rule reads and where each comes from.',
      ],
      outcome: ['string', 'What the rule produces or decides.'],
      formula: [
        'string',
        'The calculation or decision table exactly as implemented, with rounding and units; "none" when there is no calculation.',
      ],
      triggers: ['string[]', 'When the rule is evaluated.'],
      enforcedAt: ['string[]', 'Every path#symbol that applies the rule.'],
      edgeCases: [
        '{case,behaviour}[]',
        'Boundaries and unusual inputs: zero, negative, missing, past dates, currency or time zone changes.',
      ],
      openQuestions: [
        'string[]',
        'Choices the code makes without a stated requirement. Each one is a question for a person.',
      ],
    },
    [
      'Rule',
      'Inputs and outcome',
      'Edge cases',
      'Where it is enforced',
      'Open questions',
    ],
    {
      purpose:
        'A reader knows exactly what the rule does, where it lives, and which parts nobody has decided.',
      exhibits: ['model.scenarios', 'diagram.states'],
    }
  ),
  integration: defineDocsTemplate(
    'integration',
    'C4 external system',
    'reference',
    {
      provider: ['string', 'The internal service or third party, by name.'],
      direction: ["'outbound'|'inbound'|'both'", 'Who calls whom.'],
      purpose: ['string', 'Why the application depends on it.'],
      operations: [
        'string[]',
        'Each call or webhook used, with the source path that makes or receives it.',
      ],
      auth: [
        'string',
        'Credential type and the config key that holds it. Never a value.',
      ],
      dataShared: [
        'string[]',
        'Data sent and received, by field or record type.',
      ],
      failureBehaviour: [
        'string',
        'What happens on timeout, error or outage: retries, fallbacks, user-visible effect.',
      ],
      config: ['string[]', 'Environment or config key names it needs.'],
    },
    [
      'Purpose',
      'Operations',
      'Authentication',
      'Data shared',
      'Failure behaviour',
      'Configuration',
    ],
    {
      purpose:
        'A reader knows what the application depends on outside itself and what breaks when it is down.',
      exhibits: ['diagram.sequence'],
    }
  ),
  'sdk-resource': defineDocsTemplate(
    'sdk-resource',
    'Stripe API objects',
    'reference',
    {
      name: [
        'string',
        'The resource as consumers name it, for example customers.',
      ],
      package: ['string', 'The import path consumers use.'],
      description: [
        'string',
        'What the resource represents, in one or two sentences.',
      ],
      object: [
        '{name,type,required,nullable,description}[]',
        'Every attribute of the object the resource returns, with its exact type.',
      ],
      methods: ['string[]', 'Unit keys of this resource’s sdk-method pages.'],
      events: [
        'string[]',
        'Events or callbacks the resource emits; empty when none.',
      ],
    },
    ['Overview', 'The object', 'Methods'],
    {
      purpose:
        'A consumer finds the resource, sees its object and every method without opening the package source.',
      exhibits: ['data.schema'],
    }
  ),
  metric: defineDocsTemplate(
    'metric',
    'Stripe Sigma / metric catalog',
    'reference',
    {
      key: [
        'string',
        "The metric's stable key, as code and dashboards name it.",
      ],
      owner: [
        'string',
        'The service or subsystem that defines and computes it.',
      ],
      category: ['string', 'The grouping it is listed under.'],
      unit: [
        'string',
        'count, percentage, duration or money; for money, the currency rule.',
      ],
      dataScope: [
        'string',
        'Whether it can be computed for one organization, across every organization, or both.',
      ],
      definition: [
        'string',
        'What it counts or measures, in one plain sentence, including what is excluded.',
      ],
      source: ['string', 'The path or path#symbol that defines it.'],
    },
    ['Definition', 'How it is computed', 'Where it is shown'],
    {
      purpose:
        'A reader knows exactly what the number means and who computes it.',
    }
  ),
  'analytics-report': defineDocsTemplate(
    'analytics-report',
    'report catalog',
    'reference',
    {
      key: ['string', "The report's stable key."],
      owner: ['string', 'The service or subsystem that defines and runs it.'],
      category: ['string', 'The grouping it is listed under.'],
      dataScope: [
        'string',
        'Whether it can be run for one organization, across every organization, or both.',
      ],
      columns: ['{name,type,description}[]', 'Every column in order.'],
      filters: ['{name,type,description}[]', 'Every filter a caller may pass.'],
      definition: ['string', 'What the report answers, in one plain sentence.'],
      source: ['string', 'The path or path#symbol that defines it.'],
    },
    ['What it answers', 'Columns', 'Filters'],
    {
      purpose:
        'A reader knows what the report shows and can read every column.',
    }
  ),
  'sdk-method': defineDocsTemplate(
    'sdk-method',
    'Stripe API reference',
    'reference',
    {
      resource: ['string', 'Unit key of the parent sdk-resource page.'],
      signature: ['string', 'The exact exported signature.'],
      parameters: [
        '{name,type,required,default,description}[]',
        'Every parameter, nested fields flattened as parent.child.',
      ],
      returns: [
        '{type,description}',
        'The resolved return type and what it contains.',
      ],
      errors: ['{code,when}[]', 'Each error it can raise or return, and when.'],
      examples: [
        '{language,title,code}[]',
        'Runnable examples. One per SDK language; TypeScript first.',
      ],
      since: ['string', 'Package version that introduced it, or "unknown".'],
    },
    ['Usage', 'Parameters', 'Returns', 'Errors', 'Examples'],
    {
      purpose: 'A consumer can call the method correctly from this page alone.',
    }
  ),
}
export function compactDocsTemplate(kind: DocsUnitKind): string {
  const t = DOCS_TEMPLATES[kind]
  const described = t.fields.some(
    (f) => !f.description.endsWith('state unknowns explicitly.')
  )
  return [
    `${kind} (${t.mode}; ${t.modeledOn})${t.purpose ? ` — ${t.purpose}` : ''}`,
    described
      ? `Fields:\n${t.fields.map((f) => `- ${f.name}: ${f.type} — ${f.description}`).join('\n')}`
      : `Fields: ${t.fields.map((f) => `${f.name}:${f.type}`).join('; ')}`,
    `Sections: ${t.sections.join(', ')}`,
    ...(t.exhibits?.length
      ? [`Optional exhibits: ${t.exhibits.join(', ')}`]
      : []),
  ].join('\n')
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

/** The doc sets a reader sees, in reading order (D27). */
export const DOCS_SET_KEYS = [
  'overview',
  'get-started',
  'guides',
  'knowledge-base',
  'api-reference',
  'sdk-reference',
  'cli-reference',
  'mcp-tools',
  'configuration',
  'metrics',
  'changelog',
  'internals',
] as const
export type DocsSetKey = (typeof DOCS_SET_KEYS)[number]
/** What the menu of a doc set groups its pages by. */
export type DocsSetGrouping =
  | 'none'
  | 'area'
  | 'api-resource'
  | 'sdk-resource'
  | 'command'
  | 'tool-group'
  | 'owner'
  | 'subsystem'
export type DocsSet = {
  key: DocsSetKey
  label: string
  kinds: readonly DocsUnitKind[]
  generators: readonly DocGeneratorName[]
  grouping: DocsSetGrouping
  /** Reference sets list a resource's object first, then its operations (D28). */
  reference: boolean
}

/**
 * The only place a page kind or generator is mapped to a doc set (D27).
 * `quickstart`, `runbook`, `permissions` and `ui-surface` join their sets
 * when those kinds exist; `changelog` is filled by the What changed view.
 */
export const DOCS_SETS: readonly DocsSet[] = [
  {
    key: 'overview',
    label: 'Overview',
    kinds: ['overview', 'architecture'],
    generators: [],
    grouping: 'none',
    reference: false,
  },
  {
    key: 'get-started',
    label: 'Get started',
    kinds: [],
    generators: [],
    grouping: 'none',
    reference: false,
  },
  {
    key: 'guides',
    label: 'Guides',
    kinds: ['how-to'],
    generators: [],
    grouping: 'area',
    reference: false,
  },
  {
    key: 'knowledge-base',
    label: 'Knowledge base',
    kinds: [
      'feature',
      'workflow',
      'business-rule',
      'concept',
      'integration',
      'decision',
    ],
    generators: [],
    grouping: 'area',
    reference: false,
  },
  {
    key: 'api-reference',
    label: 'API reference',
    kinds: ['endpoint', 'event', 'data-model', 'error'],
    generators: ['openapi', 'error-catalog', 'schema'],
    grouping: 'api-resource',
    reference: true,
  },
  {
    key: 'sdk-reference',
    label: 'SDK reference',
    kinds: ['sdk-resource', 'sdk-method', 'symbol'],
    generators: ['typedoc'],
    grouping: 'sdk-resource',
    reference: true,
  },
  {
    key: 'cli-reference',
    label: 'CLI reference',
    kinds: ['cli-command'],
    generators: ['cli'],
    grouping: 'command',
    reference: true,
  },
  {
    key: 'mcp-tools',
    label: 'MCP tools',
    kinds: [],
    generators: ['mcp-tool-registry'],
    grouping: 'tool-group',
    reference: true,
  },
  {
    key: 'configuration',
    label: 'Configuration',
    kinds: ['config'],
    generators: ['config'],
    grouping: 'none',
    reference: false,
  },
  {
    key: 'metrics',
    label: 'Metrics and reports',
    kinds: ['metric', 'analytics-report'],
    generators: [],
    grouping: 'owner',
    reference: false,
  },
  {
    key: 'changelog',
    label: 'Changelog',
    kinds: [],
    generators: [],
    grouping: 'none',
    reference: false,
  },
  {
    key: 'internals',
    label: 'For maintainers',
    kinds: ['module', 'component', 'job'],
    generators: ['job-registry', 'storybook'],
    grouping: 'subsystem',
    reference: false,
  },
]

const SET_BY_KIND = new Map<DocsUnitKind, DocsSetKey>(
  DOCS_SETS.flatMap((set) => set.kinds.map((kind) => [kind, set.key] as const))
)
const SET_BY_GENERATOR = new Map<DocGeneratorName, DocsSetKey>(
  DOCS_SETS.flatMap((set) =>
    set.generators.map((generator) => [generator, set.key] as const)
  )
)

/**
 * The doc set of a page. A generated page is placed by its generator, not its
 * kind; null when the page has neither (a page written in the editor).
 */
export function docsSetForPage(page: {
  unitKind: DocsUnitKind | null
  generator: DocGeneratorName | null
}): DocsSetKey | null {
  if (page.generator) {
    const byGenerator = SET_BY_GENERATOR.get(page.generator)
    if (byGenerator) return byGenerator
  }
  return page.unitKind ? (SET_BY_KIND.get(page.unitKind) ?? null) : null
}
