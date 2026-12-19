import type { DocGeneratorName } from './doc-generator-contracts.js'
import {
  DOCS_PAGE_EXAMPLES,
  DOCS_PAGE_SHAPES,
  DOCS_WRITE_CHECKLIST,
} from './docs-page-shapes.js'
import type { DocsPageMode } from './types/docs.js'
import type {
  ContractEntityKind,
  SoftwareEntityKind,
  SoftwareProfile,
} from './types/software.js'

/** Documentation unit modes reuse the existing page vocabulary. */
export type DocsMode = DocsPageMode
export const DOCS_DEPTHS = ['basic', 'standard', 'extensive'] as const
export type DocsDepth = (typeof DOCS_DEPTHS)[number]
export function docsDepthRank(depth: DocsDepth): number {
  return DOCS_DEPTHS.indexOf(depth)
}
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
  'type',
  'metric',
  'analytics-report',
  'ui-surface',
  'permissions',
  'runbook',
  'quickstart',
  'message',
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
  type: { attachesTo: 'owner' },
  metric: { attachesTo: 'owner' },
  'analytics-report': { attachesTo: 'owner' },
  'ui-surface': { creates: { kind: 'ui-surface', profile: 'ui-surface' } },
  permissions: { attachesTo: 'owner' },
  runbook: { attachesTo: 'owner' },
  quickstart: { attachesTo: 'owner' },
  message: { attachesTo: 'owner' },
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
/**
 * Where a field shows (D05): `reader` in the article, `detail` in the closed
 * "How it's built" block, `maintainer` only in Maintain.
 */
export const DOCS_FIELD_TIERS = ['reader', 'detail', 'maintainer'] as const
export type DocsFieldTier = (typeof DOCS_FIELD_TIERS)[number]
export interface DocsTemplateField {
  name: string
  type: string
  level: DocsDepth
  description: string
  /** The template section this field is shown under. */
  section: string
  tier: DocsFieldTier
  /** The plain-words label readers see instead of the field name (D05). */
  label?: string
  /** Never counted as missing at any depth (sidebarLabel, regions, audience). */
  optional?: boolean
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

/** Where a field shows and what readers call it (D05); tier defaults to reader. */
type FieldMeta = {
  tier?: DocsFieldTier
  label?: string
  optional?: boolean
}
/** Field spec: a type, or a type with what to put in the field, and its meta. */
type FieldSpec =
  | string
  | readonly [type: string, description: string]
  | readonly [type: string, description: string, meta: FieldMeta]
  | readonly [type: string, level: DocsDepth, description: string]
  | readonly [
      type: string,
      level: DocsDepth,
      description: string,
      meta: FieldMeta,
    ]

/** Fields every kind may carry (D06): the short menu label. */
const COMMON_FIELDS: Record<string, FieldSpec> = {
  sidebarLabel: [
    'string',
    'extensive',
    'Optional. The menu label when the title is longer than four words: 1 to 4 words, at most 35 characters.',
    { tier: 'maintainer', label: 'Menu label', optional: true },
  ],
}

const FIELD_SECTIONS: Partial<Record<DocsUnitKind, Record<string, string>>> = {
  overview: {
    purpose: 'In plain words',
    status: 'In plain words',
    users: 'Who uses it',
    capabilities: 'What it does',
    parts: 'What it is made of',
    ownsData: 'What it is made of',
    dependsOn: 'What it depends on',
  },
  architecture: {
    containers: 'Parts',
    dependencies: 'Parts',
    decisions: 'Constraints',
  },
  module: {
    purpose: 'Responsibility',
    entryPoints: 'Public surface',
    exports: 'Public surface',
  },
  endpoint: {
    method: 'Request',
    path: 'Request',
    requestBody: 'Parameters',
    auth: 'Request',
    permissions: 'Request',
    dataScope: 'Request',
    audience: 'Request',
    params: 'Parameters',
    responses: 'Returns',
    idempotency: 'Side effects',
  },
  'data-model': {
    name: 'Fields',
    dataHandling: 'What we store',
  },
  component: { import: 'Usage', a11y: 'Accessibility' },
  'cli-command': { args: 'Arguments', env: 'Environment' },
  config: { regions: 'Keys' },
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
  'how-to': {
    goal: 'Before you begin',
    prerequisites: 'Before you begin',
    verification: 'What happens next',
    troubleshooting: 'When something goes wrong',
    failures: 'When something goes wrong',
  },
  feature: {
    purpose: 'In plain words',
    actors: 'How to use it',
    entryPoints: 'How to use it',
    preconditions: 'How to use it',
    behaviour: 'How it works',
    dependsOn: 'How it works',
    variants: 'Options',
    businessRules: 'Rules',
    permissions: 'Rules',
    effects: 'What it changes',
    failures: 'When it fails',
    examples: 'Check it works',
  },
  workflow: {
    purpose: 'In plain words',
    regions: 'In plain words',
    trigger: 'Lifecycle',
    participants: 'Lifecycle',
    steps: 'Lifecycle',
    completion: 'Lifecycle',
    notAllowed: 'Changes that are not allowed',
    badges: 'Badges in the app',
    sideEffects: 'What else happens',
    failurePaths: 'When something fails',
    idempotency: 'When something fails',
    dataHandling: 'What we store',
  },
  'business-rule': {
    purpose: 'In plain words',
    status: 'Rule',
    triggers: 'When it applies',
    regions: 'When it applies',
    workedExample: 'Worked example',
    cases: 'Cases and outcomes',
    outcome: 'Cases and outcomes',
    userExperience: 'What the user sees',
    edgeCases: 'What can go wrong',
    inputs: "How it's built",
    formula: "How it's built",
    enforcedAt: "How it's built",
  },
  integration: {
    provider: 'What connecting does',
    direction: 'What connecting does',
    purpose: 'What connecting does',
    operations: 'What connecting does',
    auth: 'Connect',
    config: 'Connect',
    dataShared: 'What we store',
    dataHandling: 'What we store',
    failureBehaviour: 'When the connection breaks',
    failures: 'When the connection breaks',
  },
  message: {
    trigger: 'When it is sent',
    regions: 'When it is sent',
    recipients: 'Who receives it',
    variables: 'Contents',
    toggle: 'Turn it on or off',
    failures: 'When delivery fails',
    duplicates: 'Sending twice',
  },
  'sdk-resource': {
    name: 'Overview',
    package: 'Overview',
    description: 'Overview',
    object: 'The object',
    events: 'Methods',
  },
  'sdk-method': {
    resource: 'Usage',
    signature: 'Usage',
    since: 'Usage',
    qualifiedName: 'Usage',
    delivery: 'Returns',
    endpoint: 'Usage',
  },
  type: {
    name: 'Definition',
    package: 'Definition',
    typeKind: 'Definition',
    definition: 'Definition',
    properties: 'Properties',
    members: 'Members',
    discriminator: 'Members',
  },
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
  'ui-surface': {
    purpose: 'What it is for',
    route: 'What it is for',
    audience: 'What it is for',
    regions: 'Layout',
    dataShown: 'Layout',
    screenshots: 'States',
  },
  permissions: {
    subject: 'What each role can do',
    roles: 'What each role can do',
    grid: 'What each role can do',
    invariants: 'Rules that always hold',
    dataScope: 'Which records each role reaches',
    dataHandling: 'What we store',
    grants: "Where it's checked",
    enforcedAt: "Where it's checked",
    notEnforced: "Where it's checked",
  },
  runbook: {
    service: 'Deploy',
    config: 'Deploy',
    dependencies: 'Health',
    failures: 'Known failures',
  },
  quickstart: {
    goal: 'Before you begin',
    prerequisites: 'Before you begin',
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

function defaultLevel(name: string): DocsDepth {
  return name === 'example' || name === 'examples' ? 'extensive' : 'standard'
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
    fields: Object.entries({ ...fields, ...COMMON_FIELDS }).map(
      ([name, spec]) => {
        if (typeof spec === 'string')
          return {
            name,
            type: spec,
            level: defaultLevel(name),
            description: `${name}: observed ${kind} contract; state unknowns explicitly.`,
            section: fieldSection(kind, name, sections),
            tier: 'reader' as const,
          }
        const last = spec[spec.length - 1]
        const meta: FieldMeta = typeof last === 'object' ? last : {}
        const parts = (typeof last === 'object' ? spec.slice(0, -1) : spec) as
          readonly [string, string] | readonly [string, DocsDepth, string]
        const level: DocsDepth =
          parts.length === 3 ? parts[1] : defaultLevel(name)
        return {
          name,
          type: parts[0],
          level,
          description: parts.length === 3 ? parts[2] : parts[1],
          section:
            name in COMMON_FIELDS
              ? sections[0]!
              : fieldSection(kind, name, sections),
          tier: meta.tier ?? 'reader',
          ...(meta.label ? { label: meta.label } : {}),
          ...(meta.optional ? { optional: true } : {}),
        }
      }
    ),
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
      purpose: [
        'string',
        'basic',
        'What this is and why it exists, in two to five sentences that a person who does not read code can follow.',
        { label: 'What it is' },
      ],
      users: [
        'string[]',
        'basic',
        'Who uses it: kinds of people, other applications, or other code.',
        { label: 'Who uses it' },
      ],
      capabilities: [
        'string[]',
        'basic',
        'What it can do, one line each, naming the product area, feature or resource page where one exists.',
        { label: 'What it does' },
      ],
      parts: [
        'string[]',
        'standard',
        'Entity keys of what it is made of. For an application: its product areas, services and packages.',
        { label: 'What it is made of' },
      ],
      dependsOn: [
        'string[]',
        'standard',
        'Entity keys of what it needs in order to work, including software in other Projects.',
        { label: 'What it depends on' },
      ],
      ownsData: [
        'string[]',
        'standard',
        'Data models it is the only writer of.',
        { label: 'Data it owns' },
      ],
      quickstart: [
        'string',
        'standard',
        'The shortest way to run or use it, or the unit key of its quickstart page.',
        { label: 'Quickstart' },
      ],
      boundaries: [
        'string[]',
        'standard',
        'What it deliberately does not do, and what does that instead.',
        { label: 'What it does not do' },
      ],
      status: [
        'string',
        'extensive',
        'How mature it is: in production, internal only, frozen or planned, and what is known to be incomplete.',
        { label: 'How mature it is' },
      ],
    },
    [
      'In plain words',
      'Who uses it',
      'What it does',
      'What it is made of',
      'What it depends on',
      'Quickstart',
      'Boundaries',
    ],
    {
      purpose:
        'A newcomer knows what this is, who it is for and where to read next.',
    }
  ),
  architecture: defineDocsTemplate(
    'architecture',
    'C4',
    'architecture',
    {
      context: [
        'string',
        'standard',
        'Where it sits: who calls it and what it calls, in plain sentences.',
        { label: 'Where it sits' },
      ],
      containers: [
        '{name,kind,entityKey,responsibility}[]',
        'standard',
        'Each runtime part and the one thing it is responsible for.',
        { label: 'Parts' },
      ],
      dependencies: [
        '{name,entityKey,why}[]',
        'standard',
        'Each dependency and why it is needed.',
        { label: 'What it depends on' },
      ],
      dataFlow: [
        'string',
        'standard',
        'How a typical request or piece of data moves through the parts, step by step.',
        { tier: 'detail', label: 'How data moves' },
      ],
      constraints: [
        'string[]',
        'standard',
        'Rules the structure must keep, such as what may call what.',
        { label: 'Rules the structure keeps' },
      ],
      dataOwnership: [
        '{model,owner}[]',
        'extensive',
        'The only writer of each data model.',
        { label: 'Who writes each kind of data' },
      ],
      decisions: [
        'string[]',
        'extensive',
        'Identifiers of the Decisions that shaped this structure.',
        { label: 'Decisions behind it' },
      ],
    },
    ['Context', 'Parts', 'Data flow', 'Data ownership', 'Constraints'],
    {
      purpose:
        'A reader knows the parts, what each is responsible for, and how data moves between them.',
      exhibits: ['diagram.flow', 'diagram.sequence'],
    }
  ),
  module: defineDocsTemplate(
    'module',
    'Diataxis',
    'explanation',
    {
      purpose: [
        'string',
        'standard',
        'What this module is responsible for, in plain words.',
        { label: 'What it is responsible for' },
      ],
      entryPoints: [
        'string[]',
        'standard',
        'The public paths or symbols through which other code starts work in this module.',
        { label: 'Where work starts' },
      ],
      dependencies: [
        'string[]',
        'standard',
        'The modules, packages or services this module calls or imports to do its work.',
        { label: 'What it uses' },
      ],
      exports: [
        'string[]',
        'standard',
        'The functions, types and values this module makes available to other code.',
        { label: 'What it offers' },
      ],
      invariants: [
        'string[]',
        'standard',
        'Conditions this module keeps true before and after its operations.',
        { label: 'What always holds' },
      ],
    },
    ['Responsibility', 'Public surface', 'Dependencies', 'Invariants']
  ),
  endpoint: defineDocsTemplate(
    'endpoint',
    'Stripe / OpenAPI',
    'reference',
    {
      method: [
        'string',
        'standard',
        'The HTTP method callers use for this route.',
        { label: 'Method' },
      ],
      path: [
        'string',
        'standard',
        "The route's URL pattern, including any path placeholders.",
        { label: 'Path' },
      ],
      auth: [
        'string',
        'standard',
        'The credential type and how callers supply it, or that the route is public.',
        { label: 'Who can call it' },
      ],
      permissions: [
        'string[]',
        'standard',
        'The exact permissions or roles the credential needs, with an empty list for a public route.',
        { tier: 'detail', label: 'Permissions' },
      ],
      dataScope: [
        'string',
        'standard',
        'Which records one call can reach and who may reach records across organizations.',
        { label: 'Which records it reaches' },
      ],
      params: [
        '{name,in,type,required,default,description}[]',
        'standard',
        'Every parameter, where it is sent, its type, whether it is needed, its default and what it means.',
        { label: 'Parameters' },
      ],
      requestBody: [
        'schema',
        'standard',
        'The accepted body shape, including field types and validation rules, or that no body is accepted.',
        { label: 'Request body' },
      ],
      responses: [
        '{status:schema}',
        'standard',
        'Each HTTP response status and the body shape returned with it.',
        { label: 'Returns' },
      ],
      errors: [
        'string[]',
        'standard',
        'The error codes this route can return and the conditions that cause each one.',
        { label: 'Errors' },
      ],
      sideEffects: [
        'string[]',
        'standard',
        'Records changed, events emitted or other work started by a successful call.',
        { label: 'What else happens' },
      ],
      idempotency: [
        'string',
        'standard',
        'Optional. Whether retrying with the same Idempotency-Key repeats the effect, or that the call is safe to retry.',
        { label: 'Idempotency', optional: true },
      ],
      example: [
        'string',
        'extensive',
        'A complete request and its response using safe sample values.',
        { label: 'Example' },
      ],
      audience: [
        "'public'|'internal'",
        'extensive',
        "Optional. public if callers outside this app use it; internal if only this app's own pages call it. Computed when missing.",
        { tier: 'maintainer', label: 'Audience', optional: true },
      ],
    },
    [
      'Request',
      'Parameters',
      'Returns',
      'Errors',
      'Side effects',
      'Example',
      'See also',
    ]
  ),
  'data-model': defineDocsTemplate(
    'data-model',
    'Prisma / SQL',
    'reference',
    {
      name: [
        'string',
        'standard',
        "The model's name as it appears in its schema or storage definition.",
        { label: 'Name' },
      ],
      fields: [
        '{name,type,required,default}[]',
        'standard',
        'Every stored field, its type, whether it is needed and its default value.',
        { label: 'Attributes' },
      ],
      relations: [
        'object[]',
        'standard',
        'Each link to another model, including the linking fields and whether it connects one or many records.',
        { label: 'Related objects' },
      ],
      indexes: [
        'string[]',
        'standard',
        'Each index, the fields it covers and whether it enforces uniqueness.',
        { tier: 'detail', label: 'Indexes' },
      ],
      constraints: [
        'string[]',
        'standard',
        'The checks that limit valid records, including uniqueness, allowed values and deletion rules.',
        { label: 'Rules each record follows' },
      ],
      dataHandling: [
        'string',
        'standard',
        'For records that hold personal, financial or secret data: what is stored, where, how it is protected, who can read it and how long it is kept. Never values or identifiers. "none" when the records hold no such data.',
        { label: 'What we store' },
      ],
    },
    ['Fields', 'Relations', 'Indexes', 'Constraints', 'What we store']
  ),
  symbol: defineDocsTemplate(
    'symbol',
    'JSDoc',
    'reference',
    {
      signature: [
        'string',
        'standard',
        'The exact public declaration of the function, type or value.',
        { label: 'Signature' },
      ],
      parameters: [
        'object[]',
        'standard',
        'Every accepted argument or type parameter, with its name, type, meaning and any default.',
        { label: 'Parameters' },
      ],
      returns: [
        'string',
        'standard',
        'The return type and what the returned value means, or that nothing is returned.',
        { label: 'Returns' },
      ],
      throws: [
        'string[]',
        'standard',
        'Each error the symbol can raise and the condition that causes it.',
        { label: 'Errors it raises' },
      ],
      example: [
        'string',
        'extensive',
        'A runnable use of the symbol with the expected result.',
        { label: 'Example' },
      ],
    },
    ['Signature', 'Parameters', 'Returns', 'Throws', 'Example']
  ),
  component: defineDocsTemplate(
    'component',
    'Radix / shadcn / Tailwind',
    'reference',
    {
      import: [
        'string',
        'standard',
        'The import statement consumers use to access this component.',
        { label: 'Import' },
      ],
      props: [
        '{name,type,default,required}[]',
        'standard',
        'Every accepted property, its type, its default and whether callers need to supply it.',
        { label: 'Props' },
      ],
      parts: [
        'string[]',
        'standard',
        'The named parts consumers can compose, replace or style and what each part does.',
        { label: 'Parts' },
      ],
      variants: [
        'object[]',
        'standard',
        'The supported appearance or behaviour choices, their accepted values and their defaults.',
        { label: 'Variants' },
      ],
      a11y: [
        '{role,keys}',
        'standard',
        'The accessibility role and the keyboard controls the component supports.',
        { label: 'Accessibility' },
      ],
      utilities: [
        '{class,css}[]',
        'standard',
        'The styling classes supplied for this component and the CSS each applies.',
        { label: 'Utilities' },
      ],
    },
    ['Usage', 'Props', 'Parts', 'Variants', 'Accessibility', 'Utilities']
  ),
  'cli-command': defineDocsTemplate(
    'cli-command',
    'clig.dev',
    'reference',
    {
      usage: [
        'string',
        'standard',
        'The command syntax, showing its subcommands and which arguments or flags are optional.',
        { label: 'Usage' },
      ],
      args: [
        'object[]',
        'standard',
        'Every positional argument in order, with its meaning, type and whether it is needed.',
        { label: 'Arguments' },
      ],
      flags: [
        '{long,short,type,default,env}[]',
        'standard',
        "Every flag's long and short names, value type, default and matching environment variable.",
        { label: 'Flags' },
      ],
      exitCodes: [
        '{code:meaning}',
        'standard',
        'Each exit code and what it tells the caller about the result.',
        { label: 'Exit codes' },
      ],
      env: [
        'object[]',
        'standard',
        'Environment variables the command reads, what each controls and any defaults, without secret values.',
        { label: 'Environment variables' },
      ],
    },
    ['Usage', 'Arguments', 'Flags', 'Exit codes', 'Environment']
  ),
  config: defineDocsTemplate(
    'config',
    '12-factor',
    'reference',
    {
      keys: [
        '{name,type,default,required,secret,scope,description}[]',
        'standard',
        'Every configuration key, its type, default, whether it is needed or secret, where it applies and what it controls, without secret values.',
        { label: 'Settings' },
      ],
      regions: [
        'string[]',
        'extensive',
        'Optional. ISO country codes these settings apply in, or ["all"]. Set it when the settings differ by country.',
        { label: 'Applies in', optional: true },
      ],
    },
    ['Keys', 'Precedence', 'Examples']
  ),
  error: defineDocsTemplate(
    'error',
    'Firebase',
    'reference',
    {
      code: [
        'string',
        'standard',
        'The stable error code callers use to identify this failure.',
        { label: 'Code' },
      ],
      namespace: [
        'string',
        'standard',
        'The service or error family that owns this code.',
        { tier: 'detail', label: 'Namespace' },
      ],
      status: [
        'number',
        'standard',
        'The HTTP status returned for this error, or that no HTTP status applies.',
        { label: 'HTTP status' },
      ],
      meaning: [
        'string',
        'standard',
        'What went wrong, in words the person receiving the error can understand.',
        { label: 'What it means' },
      ],
      causes: [
        'string[]',
        'standard',
        'The inputs, states or external failures that can produce this error.',
        { label: 'Why it happens' },
      ],
      resolution: [
        'string[]',
        'standard',
        'Actions the caller or operator can take to resolve the cause.',
        { label: 'How to fix it' },
      ],
      thrownBy: [
        'string[]',
        'standard',
        'The paths or path#symbol locations that raise this error.',
        { tier: 'detail', label: "Where it's raised" },
      ],
      retryable: [
        'boolean',
        'standard',
        'Whether the same operation can succeed on retry without changing the request or fixing the cause first.',
        { label: 'Can you retry' },
      ],
    },
    ['Meaning', 'Causes', 'Resolution', 'Retry behavior']
  ),
  event: defineDocsTemplate(
    'event',
    'AsyncAPI',
    'reference',
    {
      name: [
        'string',
        'standard',
        'The exact event name or topic used by producers and consumers.',
        { label: 'Name' },
      ],
      payload: [
        'schema',
        'standard',
        'The message body shape, including field types and which fields can be absent.',
        { label: 'Payload' },
      ],
      producer: [
        'string',
        'standard',
        'The service or module that emits the event and when it emits it.',
        { label: 'Sent by' },
      ],
      consumers: [
        'string[]',
        'standard',
        'The services or modules that handle the event and what each does with it.',
        { label: 'Received by' },
      ],
      delivery: [
        'string',
        'standard',
        'How the event reaches consumers, including delivery guarantees, retries and possible duplicates.',
        { label: 'Delivery' },
      ],
      ordering: [
        'string',
        'standard',
        'Whether events arrive in order and the key or boundary within which that order holds.',
        { label: 'Order' },
      ],
      example: [
        'string',
        'extensive',
        'A complete sample event with safe values that match the payload schema.',
        { label: 'Example' },
      ],
    },
    ['Payload', 'Producers and consumers', 'Delivery', 'Example']
  ),
  job: defineDocsTemplate(
    'job',
    'SRE runbooks',
    'runbook',
    {
      trigger: [
        'string',
        'standard',
        'The schedule, event or manual action that starts the job.',
        { label: 'What starts it' },
      ],
      inputs: [
        'schema',
        'standard',
        'The input data the job accepts, including field types and which fields are needed.',
        { label: 'Inputs' },
      ],
      outputs: [
        'schema',
        'standard',
        'The result data the job produces, or that it produces no result data.',
        { label: 'Outputs' },
      ],
      retries: [
        'string',
        'standard',
        'Which failures are retried, how long it waits and how many attempts it makes.',
        { label: 'Retries' },
      ],
      idempotency: [
        'string',
        'standard',
        'What happens if the same work runs again and how duplicate effects are prevented, if at all.',
        { label: 'Running it twice' },
      ],
      failureRecovery: [
        'string',
        'standard',
        'How failed work is detected, recovered or replayed and when an operator needs to act.',
        { label: 'When it fails' },
      ],
    },
    ['Trigger', 'Inputs and outputs', 'Retries', 'Recovery']
  ),
  concept: defineDocsTemplate(
    'concept',
    'Diataxis',
    'explanation',
    {
      definition: [
        'string',
        'standard',
        'What this term means in this product, in plain words.',
        { label: 'What it means' },
      ],
      invariants: [
        'string[]',
        'standard',
        'Statements that always hold true for this concept in the product.',
        { label: 'What always holds' },
      ],
      relationships: [
        'string[]',
        'standard',
        'How this concept relates to other named concepts, with links to their pages where available.',
        { label: 'Related ideas' },
      ],
      examples: [
        'string[]',
        'extensive',
        'Concrete situations that show the concept and distinguish it from similar ideas.',
        { label: 'Examples' },
      ],
    },
    ['Definition', 'Invariants', 'Relationships', 'Examples']
  ),
  'how-to': defineDocsTemplate(
    'how-to',
    'Diataxis',
    'how-to',
    {
      goal: [
        'string',
        'standard',
        'The task the reader will complete and the result they will have.',
        { label: 'What you will do' },
      ],
      prerequisites: [
        'string[]',
        'standard',
        'The access, tools, configuration and starting state the reader needs before beginning.',
        { label: 'Before you begin' },
      ],
      steps: [
        'string[]',
        'standard',
        'Actions to perform in order, naming the controls or commands the reader uses.',
        { label: 'Steps' },
      ],
      verification: [
        'string',
        'standard',
        'How the reader checks that the task succeeded and what they should see.',
        { label: 'Check it worked' },
      ],
      troubleshooting: [
        'string[]',
        'standard',
        'Likely problems during the task, how to recognize them and what to do about each.',
        { label: 'Common problems' },
      ],
      failures: [
        '{problem,cause,fix}[]',
        'standard',
        'What can go wrong while following the guide: the problem the reader sees, why it happens and what to do.',
        { label: 'When something goes wrong' },
      ],
      testIt: [
        'string',
        'extensive',
        'How to try the result without affecting real customers or data.',
        { label: 'Test it' },
      ],
    },
    [
      'Before you begin',
      'Steps',
      'What happens next',
      'When something goes wrong',
      'Test it',
      'See also',
    ]
  ),
  decision: defineDocsTemplate(
    'decision',
    'Nygard ADR',
    'architecture',
    {
      status: [
        'string',
        'standard',
        'Whether the decision is proposed, accepted, rejected or superseded, naming its replacement when there is one.',
        { label: 'Status' },
      ],
      context: [
        'string',
        'standard',
        'The problem, circumstances and constraints that led to the decision.',
        { label: 'Context' },
      ],
      decision: [
        'string',
        'standard',
        'The choice that was made, why it was chosen and the identifier of the recorded Decision.',
        { label: 'Decision' },
      ],
      consequences: [
        'string[]',
        'standard',
        'The benefits, costs and limits that follow from this choice.',
        { label: 'Consequences' },
      ],
      alternatives: [
        'string[]',
        'standard',
        'Other choices considered and why each was set aside.',
        { label: 'Alternatives considered' },
      ],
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
        'basic',
        'What this lets someone do, in two to five sentences that a person who does not read code can follow. No file names, function names or jargon.',
        { label: 'What it is' },
      ],
      actors: [
        'string[]',
        'basic',
        'Who uses it: roles, apps or systems.',
        { label: 'Who uses it' },
      ],
      entryPoints: [
        '{type,label,source}[]',
        'basic',
        'Every way to start it. type is screen, menu, shortcut, gesture, endpoint, sdk, command, event or schedule. label is what the user sees or the caller writes. source is the path or path#symbol.',
        { label: 'Where to find it' },
      ],
      behaviour: [
        'string[]',
        'basic',
        'What it does, one observable statement each, as the code does it today.',
        { label: 'How it works' },
      ],
      preconditions: [
        'string[]',
        'standard',
        'What must be true first: a product module switched on, a permission, a plan, an earlier step, a state of the data.',
        { label: 'Before you start' },
      ],
      options: [
        '{name,values,default,effect}[]',
        'standard',
        'Every choice the user or caller can make, and what each one changes.',
        { label: 'Options' },
      ],
      effects: [
        'string[]',
        'standard',
        'What is different afterwards: records written or changed, events emitted, messages sent, files stored.',
        { label: 'What it changes' },
      ],
      businessRules: [
        'string[]',
        'standard',
        'Unit keys of the business-rule pages this feature applies.',
        { label: 'Rules it follows' },
      ],
      permissions: [
        'string[]',
        'standard',
        'Who may use it, by role or permission name, and the path#symbol that checks it.',
        { tier: 'detail', label: 'Permissions' },
      ],
      failures: [
        '{when,whatHappens}[]',
        'standard',
        'Each way it can fail, and what the user or caller sees.',
        { label: 'When it fails' },
      ],
      dependsOn: [
        'string[]',
        'standard',
        'Entity or unit keys of the subsystems, services, SDKs, integrations and data models it uses.',
        { label: 'What it is built on' },
      ],
      limits: [
        'string[]',
        'standard',
        'Known limits, unsupported cases and anything you could not confirm.',
        { label: 'Limits' },
      ],
      variants: [
        '{name,difference}[]',
        'extensive',
        'Named variations of the same capability and how each differs. A variation with its own entry point and its own rules is a separate feature.',
        { label: 'Variants' },
      ],
      related: [
        'string[]',
        'extensive',
        'Unit keys of the features people use with it or confuse it with.',
        { label: 'Related' },
      ],
      checkItWorks: [
        'string[]',
        'extensive',
        'Steps a person can follow by hand to see it working, and what they should see at the end.',
        { label: 'Check it works' },
      ],
      examples: [
        '{situation,result}[]',
        'extensive',
        'Concrete cases, including one unusual case.',
        { label: 'Examples' },
      ],
    },
    [
      'In plain words',
      'How to use it',
      'How it works',
      'Options',
      'Rules',
      'What it changes',
      'When it fails',
      'Limits',
      'Check it works',
      'Related',
    ],
    {
      purpose:
        'A reader learns what the feature does, how to use it and how it works without reading its code.',
      exhibits: ['diagram.flow', 'explainer.steps', 'model.scenarios'],
    }
  ),
  workflow: defineDocsTemplate(
    'workflow',
    'C4 dynamic diagram',
    'explanation',
    {
      purpose: [
        'string',
        'standard',
        'What this is for, in two to five sentences that a person who does not read code can follow.',
        { label: 'What it is' },
      ],
      trigger: [
        'string',
        'standard',
        'What starts the workflow: a user action, request, event or schedule.',
        { label: 'What starts it' },
      ],
      participants: [
        '{name,kind,entityKey}[]',
        'standard',
        'Every app, service, SDK, store or provider that takes part.',
        { label: 'Who takes part' },
      ],
      steps: [
        '{actor,action,sync,source}[]',
        'standard',
        'The sequence in order. sync is true when the caller waits; source is the path or path#symbol that performs the step.',
        { label: 'Steps' },
      ],
      sideEffects: [
        'string[]',
        'standard',
        'Records written, messages sent, files stored and events emitted.',
        { label: 'What else happens' },
      ],
      failurePaths: [
        '{at,behaviour,recovery}[]',
        'standard',
        'For each step that can fail: what the user or caller sees and how the system recovers.',
        { label: 'When a step fails' },
      ],
      idempotency: [
        'string',
        'extensive',
        'What a retry does: safe, deduplicated by a key (name it), or creates duplicates.',
        { label: 'Running it twice' },
      ],
      completion: [
        'string',
        'standard',
        'The observable end state that shows it finished.',
        { label: 'When it is done' },
      ],
      notAllowed: [
        'string[]',
        'extensive',
        'Moves between statuses that are refused, and what cannot be edited after a status, such as a paid invoice going back to draft.',
        { label: 'Changes that are not allowed' },
      ],
      badges: [
        '{label,when}[]',
        'extensive',
        'Labels the app shows that are worked out from a status rather than stored, such as "Overdue", and when each appears.',
        { label: 'Badges in the app' },
      ],
      regions: [
        'string[]',
        'extensive',
        'Optional. ISO country codes this workflow applies in, or ["all"]. Set it when it differs by country.',
        { label: 'Applies in', optional: true },
      ],
      dataHandling: [
        'string',
        'extensive',
        'For sign-in, session and secret workflows: what is stored, where, how it is protected, who can read it and how long it is kept. Never values or identifiers.',
        { label: 'What we store' },
      ],
    },
    [
      'In plain words',
      'Lifecycle',
      'Statuses',
      'Changes that are not allowed',
      'Badges in the app',
      'What else happens',
      'When something fails',
      'What we store',
      'Example',
      'See also',
    ],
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
      purpose: [
        'string',
        'standard',
        'What this is for, in two to five sentences that a person who does not read code can follow.',
        { label: 'What it is for' },
      ],
      rule: [
        'string',
        'standard',
        'The rule as one plain sentence a non-developer can read.',
        { label: 'Rule' },
      ],
      status: [
        "'specified'|'observed'|'undefined'",
        'standard',
        'specified: a person stated or approved it. observed: you read it from code with no stated requirement. undefined: the code makes a choice nobody decided.',
        { tier: 'maintainer', label: 'Rule status' },
      ],
      inputs: [
        '{name,type,source}[]',
        'standard',
        'Values the rule reads and where each comes from.',
        { tier: 'detail', label: 'Values it reads' },
      ],
      outcome: [
        'string',
        'standard',
        'What the rule produces or decides.',
        { label: 'Outcome' },
      ],
      formula: [
        'string',
        'standard',
        'The calculation or decision table exactly as implemented, with rounding and units; "none" when there is no calculation.',
        { tier: 'detail', label: 'Calculation' },
      ],
      triggers: [
        'string[]',
        'standard',
        'When the rule is evaluated.',
        { label: 'When it applies' },
      ],
      enforcedAt: [
        'string[]',
        'standard',
        'Every path#symbol that applies the rule.',
        { tier: 'detail', label: "Where it's checked" },
      ],
      edgeCases: [
        '{case,behaviour,recovery}[]',
        'extensive',
        'Boundaries and unusual inputs: zero, negative, missing, past dates, currency or time zone changes; what the system does and how to fix it.',
        { label: 'What can go wrong' },
      ],
      openQuestions: [
        'string[]',
        'standard',
        'Choices the code makes without a stated requirement. Each one is a question for a person.',
        { tier: 'maintainer', label: 'Open questions' },
      ],
      workedExample: [
        'string',
        'extensive',
        'One setup sentence with real-looking names, dates and amounts, then what happens step by step.',
        { label: 'Worked example' },
      ],
      cases: [
        '{condition,outcome,notes}[]',
        'extensive',
        'One row for every branch the code takes: the condition and its outcome. One row per country when the rule differs by country.',
        { label: 'Cases and outcomes' },
      ],
      userExperience: [
        '{who,sees}[]',
        'extensive',
        'What the customer and your team see when the rule applies: an email, a page, a status, a badge or a log entry.',
        { label: 'What the user sees' },
      ],
      regions: [
        'string[]',
        'extensive',
        'Optional. ISO country codes the rule applies in, or ["all"]. Set it when the rule does not apply everywhere.',
        { label: 'Applies in', optional: true },
      ],
    },
    [
      'In plain words',
      'Rule',
      'When it applies',
      'Worked example',
      'Cases and outcomes',
      'What the user sees',
      'What can go wrong',
      "How it's built",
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
      provider: [
        'string',
        'The internal service or third party, by name.',
        { label: 'Provider' },
      ],
      direction: [
        "'outbound'|'inbound'|'both'",
        'Who calls whom.',
        { label: 'Direction' },
      ],
      purpose: [
        'string',
        'Why the application depends on it.',
        { label: 'What connecting does' },
      ],
      operations: [
        'string[]',
        'Each call or webhook used, with the source path that makes or receives it.',
        { label: 'What it does with the provider' },
      ],
      auth: [
        'string',
        'Credential type and the config key that holds it. Never a value.',
        { label: 'How it signs in' },
      ],
      dataShared: [
        'string[]',
        'Data sent and received, by field or record type.',
        { label: 'Data shared' },
      ],
      failureBehaviour: [
        'string',
        'What happens on timeout, error or outage: retries, fallbacks, user-visible effect.',
        { label: 'What happens on failure' },
      ],
      config: [
        'string[]',
        'Environment or config key names it needs.',
        { tier: 'detail', label: 'Settings it needs' },
      ],
      limits: [
        'string[]',
        'extensive',
        'Sizes, counts, rates and expiry times the provider or the app imposes.',
        { label: 'Limits' },
      ],
      failures: [
        '{situation,certain,systemAction,userSees,fix}[]',
        'standard',
        'Each way the connection breaks (expired, revoked, password changed, provider down, rate limited): whether the outcome is certain, what the system does, what the user sees and what to do.',
        { label: 'When the connection breaks' },
      ],
      dataHandling: [
        'string',
        'standard',
        'What is stored, where, how it is protected, who can read it and how long it is kept. Never values, identifiers or tokens.',
        { label: 'What we store' },
      ],
      disconnect: [
        'string',
        'extensive',
        'What stops working and what keeps working after disconnecting.',
        { label: 'Disconnect' },
      ],
    },
    [
      'What connecting does',
      'Limits',
      'Connect',
      'Permissions we ask for',
      'What we store',
      'Disconnect',
      'When the connection breaks',
      'See also',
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
        { label: 'Name' },
      ],
      package: [
        'string',
        'The import path consumers use.',
        { label: 'Package' },
      ],
      description: [
        'string',
        'What the resource represents, in one or two sentences.',
        { label: 'Description' },
      ],
      object: [
        '{name,type,required,nullable,description}[]',
        'Every attribute of the object the resource returns, with its exact type.',
        { label: 'The object' },
      ],
      methods: [
        'string[]',
        'Unit keys of this resource’s sdk-method pages.',
        { label: 'Methods' },
      ],
      events: [
        'string[]',
        'Events or callbacks the resource emits; empty when none.',
        { label: 'Events' },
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
        'standard',
        "The metric's stable key as used by code and dashboards.",
        { tier: 'detail', label: 'Key' },
      ],
      owner: [
        'string',
        'standard',
        'The service or subsystem that defines and computes the metric.',
        { label: 'Owner' },
      ],
      category: [
        'string',
        'standard',
        'The group under which readers find this metric in the catalog.',
        { label: 'Category' },
      ],
      unit: [
        'string',
        'standard',
        'The unit of measurement, including the time unit for durations or the currency rule for money.',
        { label: 'Unit' },
      ],
      dataScope: [
        'string',
        'standard',
        'Whether the metric covers one organization, all organizations or both.',
        { label: 'Which records it counts' },
      ],
      definition: [
        'string',
        'standard',
        'What the metric counts or measures, including what it excludes.',
        { label: 'What it measures' },
      ],
      source: [
        'string',
        'standard',
        'The path or path#symbol that defines the metric.',
        { tier: 'detail', label: 'Where it is computed' },
      ],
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
      key: [
        'string',
        'standard',
        "The report's stable key as used by callers and the report catalog.",
        { tier: 'detail', label: 'Key' },
      ],
      owner: [
        'string',
        'standard',
        'The service or subsystem that defines and runs the report.',
        { label: 'Owner' },
      ],
      category: [
        'string',
        'standard',
        'The group under which readers find this report in the catalog.',
        { label: 'Category' },
      ],
      dataScope: [
        'string',
        'standard',
        'Whether the report covers one organization, all organizations or both.',
        { label: 'Which records it covers' },
      ],
      columns: [
        '{name,type,description}[]',
        'standard',
        'Every output column in order, with its name, type and meaning.',
        { label: 'Columns' },
      ],
      filters: [
        '{name,type,description}[]',
        'standard',
        'Every filter a caller can supply, with its name, type and what it includes or excludes.',
        { label: 'Filters' },
      ],
      definition: [
        'string',
        'standard',
        'The question this report answers, in one plain sentence.',
        { label: 'What it answers' },
      ],
      source: [
        'string',
        'standard',
        'The path or path#symbol that defines the report.',
        { tier: 'detail', label: 'Where it is computed' },
      ],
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
      resource: [
        'string',
        'standard',
        'Unit key of the parent sdk-resource page.',
        { label: 'Resource' },
      ],
      signature: [
        'string',
        'standard',
        'The exact exported signature.',
        { label: 'Signature' },
      ],
      parameters: [
        '{name,type,required,default,description}[]',
        'standard',
        'Every parameter, nested fields flattened as parent.child.',
        { label: 'Parameters' },
      ],
      returns: [
        '{type,description}',
        'standard',
        'The resolved return type and what it contains.',
        { label: 'Returns' },
      ],
      errors: [
        '{code,when}[]',
        'standard',
        'Each error it can raise or return, and when.',
        { label: 'Errors' },
      ],
      examples: [
        '{language,title,code}[]',
        'extensive',
        'Runnable examples. One per SDK language; TypeScript first.',
        { label: 'Examples' },
      ],
      since: [
        'string',
        'extensive',
        'Package version that introduced it, or "unknown".',
        { label: 'Available since' },
      ],
      qualifiedName: [
        'string',
        'standard',
        'Optional. The name a consumer calls, from the client, such as client.issues.list.',
        { label: 'Call', optional: true },
      ],
      delivery: [
        "'object'|'envelope'|'thrown-error'|'discriminated-result'",
        'standard',
        'Optional. How the result arrives: the object itself, a data and error envelope, a thrown error on failure, or a discriminated result.',
        { label: 'How the result arrives', optional: true },
      ],
      endpoint: [
        'string',
        'standard',
        'Optional. Unit key of the API endpoint page this method calls.',
        { label: 'Endpoint', optional: true },
      ],
    },
    ['Usage', 'Parameters', 'Returns', 'Errors', 'Examples'],
    {
      purpose: 'A consumer can call the method correctly from this page alone.',
    }
  ),
  type: defineDocsTemplate(
    'type',
    'Stripe API objects / TypeDoc',
    'reference',
    {
      name: [
        'string',
        'standard',
        'The exported type name, as consumers import it.',
        { label: 'Name' },
      ],
      package: [
        'string',
        'standard',
        'The import path consumers use.',
        { label: 'Package' },
      ],
      typeKind: [
        "'interface'|'alias'|'enum'|'union'|'class'",
        'standard',
        'What kind of type it is.',
        { label: 'Kind' },
      ],
      definition: [
        'string',
        'standard',
        'The type as written, shortened when long.',
        { label: 'Definition' },
      ],
      properties: [
        '{name,type,required,nullable,description}[]',
        'standard',
        'Every property with its exact type, whether it is optional and whether it can be null.',
        { label: 'Properties' },
      ],
      members: [
        '{value,description}[]',
        'standard',
        'Each enum value or union variant and what it means.',
        { label: 'Members' },
      ],
      discriminator: [
        'string',
        'standard',
        'Optional. The property whose value tells the variants of a union apart.',
        { label: 'Discriminator', optional: true },
      ],
    },
    ['Definition', 'Properties', 'Members'],
    {
      purpose:
        'A consumer understands every value of the type, and the types it refers to, from this page alone.',
    }
  ),
  'ui-surface': defineDocsTemplate(
    'ui-surface',
    'Screen inventory',
    'explanation',
    {
      purpose: [
        'string',
        'basic',
        'What a person does on this screen, in plain words.',
        { label: 'What it is for' },
      ],
      route: [
        'string',
        'basic',
        'Where it is: the URL pattern, menu path or window, and the source path of the screen.',
        { label: 'Where to find it' },
      ],
      audience: [
        'string[]',
        'basic',
        'Who sees it, by role or permission.',
        { label: 'Who uses it' },
      ],
      regions: [
        '{name,shows}[]',
        'standard',
        'Each part of the screen and what it shows.',
        { label: 'Layout' },
      ],
      actions: [
        '{control,does,feature}[]',
        'standard',
        'Each button, menu item, shortcut or gesture, what it does, and the unit key of the feature it starts.',
        { label: 'Actions' },
      ],
      states: [
        '{state,shows}[]',
        'standard',
        'What the screen shows when it is empty, loading, failed, read-only and full.',
        { label: 'States' },
      ],
      dataShown: [
        'string[]',
        'extensive',
        'Data models or resources the screen reads.',
        { label: 'What it shows' },
      ],
      screenshots: [
        'string[]',
        'extensive',
        'Paths of reference images, each named for the state it shows.',
        { label: 'Screenshots' },
      ],
    },
    ['What it is for', 'Layout', 'Actions', 'States'],
    {
      purpose:
        'A reader can picture the screen and knows what every control does.',
    }
  ),
  permissions: defineDocsTemplate(
    'permissions',
    'Role and permission matrix',
    'reference',
    {
      subject: [
        'string',
        'standard',
        'What is protected: an application, a product area or a resource.',
        { label: 'What is protected' },
      ],
      roles: [
        '{name,description}[]',
        'standard',
        'Each role or kind of caller that exists.',
        { label: 'Roles' },
      ],
      grants: [
        '{permission,roles,allows}[]',
        'standard',
        'Each permission, the roles that hold it and what it allows.',
        { tier: 'detail', label: 'Permission keys' },
      ],
      dataScope: [
        'string',
        'standard',
        "Which records each role can reach: its own, one organization's, or every organization's.",
        { label: 'Which records each role reaches' },
      ],
      enforcedAt: [
        'string[]',
        'standard',
        'Every path#symbol that checks a permission.',
        { tier: 'detail', label: "Where it's checked" },
      ],
      notEnforced: [
        'string[]',
        'extensive',
        'Places that only hide something in the interface without a check on the server.',
        { tier: 'maintainer', label: 'Hidden but not checked' },
      ],
      grid: [
        '{action,roles:{[role]:boolean}}[]',
        'extensive',
        'One row per action a person can take, with true or false for each role.',
        { label: 'What each role can do' },
      ],
      invariants: [
        'string[]',
        'extensive',
        'Rules that always hold, such as "An organization always has at least one owner."',
        { label: 'Rules that always hold' },
      ],
      dataHandling: [
        'string',
        'standard',
        'For areas that protect personal, financial or secret data: what is stored, where, how it is protected, who can read it and how long it is kept. Never values or identifiers. "none" when no such data is involved.',
        { label: 'What we store' },
      ],
    },
    [
      'What each role can do',
      'Rules that always hold',
      'Which records each role reaches',
      'What we store',
      "Where it's checked",
    ],
    {
      purpose: 'A reader knows who can do what, and where that is checked.',
    }
  ),
  runbook: defineDocsTemplate(
    'runbook',
    'SRE runbooks',
    'runbook',
    {
      service: [
        'string',
        'standard',
        'Entity key of the service or worker this is for.',
        { label: 'Service' },
      ],
      deploy: [
        'string[]',
        'standard',
        'How a change reaches production, step by step, and how to confirm which version is running.',
        { label: 'Deploy' },
      ],
      rollback: [
        'string[]',
        'standard',
        'How to return to the previous version.',
        { label: 'Roll back' },
      ],
      health: [
        '{check,healthy}[]',
        'standard',
        'How to tell it is working.',
        { label: 'Health' },
      ],
      dependencies: [
        'string[]',
        'standard',
        'What must be running for it to work, and what breaks when each is down.',
        { label: 'What it depends on' },
      ],
      config: [
        'string[]',
        'standard',
        'Names of the config keys it needs. Never a value.',
        { tier: 'detail', label: 'Settings' },
      ],
      failures: [
        '{symptom,cause,fix}[]',
        'extensive',
        'Incidents that have happened and how each was resolved.',
        { label: 'Known failures' },
      ],
    },
    ['Deploy', 'Roll back', 'Health', 'Known failures'],
    {
      purpose:
        'Someone who did not build it can deploy it, check it and recover it.',
    }
  ),
  quickstart: defineDocsTemplate(
    'quickstart',
    'Stripe quickstarts',
    'tutorial',
    {
      goal: [
        'string',
        'standard',
        'What the reader will have working at the end.',
        { label: 'What you will do' },
      ],
      prerequisites: [
        'string[]',
        'standard',
        'What they need before they start.',
        { label: 'Before you begin' },
      ],
      steps: [
        '{title,instruction,code}[]',
        'standard',
        'Each step in order, with code that runs as written.',
        { label: 'Steps' },
      ],
      result: [
        'string',
        'standard',
        'What they see when it worked.',
        { label: 'What you will have' },
      ],
      next: [
        'string[]',
        'extensive',
        'Unit keys of the pages to read next.',
        { label: 'Next' },
      ],
    },
    ['Before you begin', 'Steps', 'Result', 'Next'],
    {
      purpose: 'A reader gets one real result in a few minutes.',
    }
  ),
  message: defineDocsTemplate(
    'message',
    'Stripe customer emails / Twilio delivery statuses',
    'reference',
    {
      channel: [
        'string',
        'basic',
        "Email, SMS, push or in-app, and the unit key of the sending service's page.",
        { label: 'Channel' },
      ],
      trigger: [
        'string',
        'basic',
        'The action, event or schedule that sends it.',
        { label: 'When it is sent' },
      ],
      recipients: [
        'string',
        'basic',
        'Who receives it and how the address or number is chosen.',
        { label: 'Who receives it' },
      ],
      contents: [
        'string',
        'standard',
        'The subject and an outline of the body in plain words.',
        { label: 'Contents' },
      ],
      variables: [
        '{name,contains}[]',
        'standard',
        'Each template variable and what it contains.',
        { label: 'Template variables' },
      ],
      toggle: [
        'string',
        'standard',
        'The setting that turns it on or off, its default and who can change it; "always sent" when there is none.',
        { label: 'Turn it on or off' },
      ],
      deliveryStatuses: [
        '{status,meaning,visible}[]',
        'standard',
        'Each status from sent to delivered, bounced or failed, what it means, and whether the system can see it.',
        { label: 'Delivery statuses' },
      ],
      failures: [
        '{situation,systemAction,userSees}[]',
        'standard',
        'Each way delivery fails (bounce, invalid number, provider error, opted out): what the system does and what the user sees.',
        { label: 'When delivery fails' },
      ],
      duplicates: [
        'string',
        'standard',
        'How a retry avoids sending the same message twice, naming the key that deduplicates it.',
        { label: 'Sending twice' },
      ],
      attachments: [
        'string[]',
        'extensive',
        'Each file attached and where it comes from; empty when none.',
        { label: 'Attachments' },
      ],
      example: [
        'string',
        'extensive',
        'One rendered message with realistic values and no real customer data.',
        { label: 'Example' },
      ],
      regions: [
        'string[]',
        'extensive',
        'Optional. ISO country codes where it is sent, or ["all"]. Set it when it differs by country.',
        { label: 'Applies in', optional: true },
      ],
    },
    [
      'When it is sent',
      'Who receives it',
      'Channel',
      'Contents',
      'Attachments',
      'Turn it on or off',
      'Delivery statuses',
      'When delivery fails',
      'Sending twice',
      'Example',
    ],
    {
      purpose:
        'A reader knows when the message is sent, to whom, what it says, and what happens when delivery fails.',
    }
  ),
}
/**
 * The field list of a kind's compact template, filtered by depth. Its length
 * is the budget the template tests hold (Phase 0: the verbatim guidance parts
 * are outside it).
 */
export function compactDocsTemplateFields(
  kind: DocsUnitKind,
  depth: DocsDepth = 'extensive'
): string {
  const t = DOCS_TEMPLATES[kind]
  const rank = docsDepthRank(depth)
  const fields = t.fields.filter((f) => docsDepthRank(f.level) <= rank)
  const described = fields.some(
    (f) => !f.description.endsWith('state unknowns explicitly.')
  )
  return [
    `${kind} (${t.mode}; ${t.modeledOn})${t.purpose ? ` — ${t.purpose}` : ''}`,
    described
      ? `Fields:\n${fields.map((f) => `- ${f.name}: ${f.type} — ${f.description}`).join('\n')}`
      : `Fields: ${fields.map((f) => `${f.name}:${f.type}`).join('; ')}`,
    `Sections: ${t.sections.join(', ')}`,
    ...(t.exhibits?.length
      ? [`Optional exhibits: ${t.exhibits.join(', ')}`]
      : []),
  ].join('\n')
}
/**
 * What a writer receives for a kind (D10): the page shape, the kind's good and
 * bad example when it has one, the checklist, then the field list.
 */
export function compactDocsTemplate(
  kind: DocsUnitKind,
  depth: DocsDepth = 'extensive'
): string {
  return [
    DOCS_PAGE_SHAPES[kind],
    DOCS_PAGE_EXAMPLES[kind],
    DOCS_WRITE_CHECKLIST,
    compactDocsTemplateFields(kind, depth),
  ]
    .filter((part): part is string => Boolean(part))
    .join('\n\n')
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
export const DOCS_INTERFACE_KINDS: Record<
  DocsProjectType,
  readonly DocsUnitKind[]
> = {
  'web-app': ['ui-surface', 'endpoint'],
  'mobile-desktop': ['ui-surface', 'endpoint'],
  'service-api': ['endpoint', 'event'],
  'library-sdk': ['sdk-resource', 'sdk-method', 'symbol'],
  'ui-kit': ['component'],
  cli: ['cli-command'],
  'game-engine': ['symbol', 'integration', 'config'],
  embedded: ['symbol', 'integration', 'config'],
  'data-pipeline': ['job', 'data-model'],
  infrastructure: ['runbook', 'config'],
}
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
  return keyedIdentity(kind, container, name)
}

function keyedIdentity(prefix: string, container: string, name: string) {
  return `${prefix}:${container.replace(/\\/g, '/').replace(/\/$/, '') || '.'}/${name.replace(/^\//, '')}`
}

/**
 * The page unit kind whose key a contract entity shares, so an entity and
 * its page have one key (D05). Kinds with no page kind of their own keep
 * their entity kind as the key prefix.
 */
export const CONTRACT_ENTITY_UNIT_KIND: Record<
  ContractEntityKind,
  DocsUnitKind | null
> = {
  'api-endpoint': 'endpoint',
  sdk: null,
  'sdk-resource': 'sdk-resource',
  'sdk-method': 'sdk-method',
  type: 'type',
  error: 'error',
}

/** Canonical key of a contract entity; equal to its page's unit key. */
export function contractEntityKey(
  kind: ContractEntityKind,
  container: string,
  name: string
): string {
  return keyedIdentity(CONTRACT_ENTITY_UNIT_KIND[kind] ?? kind, container, name)
}

/**
 * The order of operations on an API resource page (D04, Stripe): the object
 * first, then Create, Retrieve, Update, Delete, List and Search, then the rest.
 */
export const API_OPERATION_ORDER = [
  'create',
  'retrieve',
  'update',
  'delete',
  'list',
  'search',
] as const
export type ApiOperation = (typeof API_OPERATION_ORDER)[number]

const OPERATION_WORDS: Record<string, ApiOperation> = {
  create: 'create',
  add: 'create',
  new: 'create',
  retrieve: 'retrieve',
  get: 'retrieve',
  read: 'retrieve',
  fetch: 'retrieve',
  update: 'update',
  edit: 'update',
  modify: 'update',
  delete: 'delete',
  remove: 'delete',
  archive: 'delete',
  list: 'list',
  search: 'search',
  find: 'search',
  query: 'search',
}

/**
 * The CRUD operation an endpoint title or SDK method name stands for, from
 * its first word ("Create a customer", "customers.list"), or null.
 */
export function apiOperationOf(label: string): ApiOperation | null {
  const text = label.trim()
  const leading = text.split(/\s+/)[0]?.toLowerCase() ?? ''
  if (Object.hasOwn(OPERATION_WORDS, leading)) return OPERATION_WORDS[leading]!
  const last = text.split('.').pop()?.toLowerCase() ?? ''
  if (Object.hasOwn(OPERATION_WORDS, last)) return OPERATION_WORDS[last]!
  return null
}

/** Sort rank of a page on a resource page: object 0, operations 1 to 6, others 7. */
export function apiOperationRank(label: string, isObject = false): number {
  if (isObject) return 0
  const operation = apiOperationOf(label)
  return operation ? API_OPERATION_ORDER.indexOf(operation) + 1 : 7
}

/** The introduction pages of an API reference publication, in order (D04). */
export const API_INTRODUCTION_SECTIONS = [
  { key: 'introduction', title: 'Introduction' },
  { key: 'base-url', title: 'Base URL' },
  { key: 'authentication', title: 'Authentication' },
  { key: 'authorization', title: 'Authorization and organization context' },
  { key: 'requests-and-responses', title: 'Requests and responses' },
  { key: 'errors', title: 'Errors' },
  { key: 'pagination', title: 'Pagination' },
  { key: 'idempotency', title: 'Idempotency' },
  { key: 'rate-limits', title: 'Rate limits' },
  { key: 'request-ids', title: 'Request IDs' },
  { key: 'versioning', title: 'Versioning' },
  { key: 'webhooks', title: 'Webhooks' },
  { key: 'sdks', title: 'SDKs' },
] as const
export type ApiIntroductionSectionKey =
  (typeof API_INTRODUCTION_SECTIONS)[number]['key']

/**
 * What discovery and policy know about an API. Every value comes from stored
 * entities; an empty value means there is no evidence.
 */
export interface ApiIntroductionEvidence {
  projectName: string
  endpointCount: number
  resourceNames: readonly string[]
  /** Distinct leading path segments that look like versions, such as `v1`. */
  versionPrefixes: readonly string[]
  /** Base URLs stated by an OpenAPI `servers` entry or the policy. */
  baseUrls: readonly string[]
  /** Auth schemes stated by the API (OpenAPI security schemes, documented auth). */
  authSchemes: readonly string[]
  /** Whether routes are scoped under an organization path segment. */
  organizationScoped: boolean
  /** Query parameter names used for paging (`limit`, `cursor`, `starting_after`). */
  paginationParameters: readonly string[]
  /** Request headers used for idempotency, such as `Idempotency-Key`. */
  idempotencyHeaders: readonly string[]
  /** Error codes or statuses that signal a rate limit (429). */
  rateLimitCodes: readonly string[]
  /** Response headers that carry a request id. */
  requestIdHeaders: readonly string[]
  errorCount: number
  eventCount: number
  sdkNames: readonly string[]
}

export type ApiIntroductionStatus =
  'documented' | 'not-documented' | 'not-supported'

export interface ApiIntroductionSection {
  key: ApiIntroductionSectionKey
  title: string
  status: ApiIntroductionStatus
  /** Plain statements built from the evidence; empty unless documented. */
  facts: string[]
}

function listText(values: readonly string[], limit = 6): string {
  const shown = values.slice(0, limit)
  const rest = values.length - shown.length
  return rest > 0 ? `${shown.join(', ')} and ${rest} more` : shown.join(', ')
}

/**
 * The introduction sections of an API reference, each filled only from
 * evidence (D04). A section with no evidence is `not-documented`; webhooks
 * with no events and idempotency with no idempotency header are
 * `not-supported`. Nothing is invented.
 */
export function apiIntroduction(
  evidence: ApiIntroductionEvidence
): ApiIntroductionSection[] {
  const facts: Record<ApiIntroductionSectionKey, string[]> = {
    introduction:
      evidence.endpointCount > 0
        ? [
            `The ${evidence.projectName} API has ${evidence.endpointCount} endpoint${evidence.endpointCount === 1 ? '' : 's'}${evidence.resourceNames.length ? ` across ${evidence.resourceNames.length} resource${evidence.resourceNames.length === 1 ? '' : 's'}` : ''}.`,
            ...(evidence.resourceNames.length
              ? [`Resources: ${listText(evidence.resourceNames, 10)}.`]
              : []),
          ]
        : [],
    'base-url': evidence.baseUrls.map((url) => `Base URL: ${url}`),
    authentication: evidence.authSchemes.map(
      (scheme) => `Authentication: ${scheme}.`
    ),
    authorization: evidence.organizationScoped
      ? [
          'Requests name the organization in the path, and a credential reaches only the organizations it was granted.',
        ]
      : [],
    'requests-and-responses': [],
    errors:
      evidence.errorCount > 0
        ? [
            `The API returns ${evidence.errorCount} documented error code${evidence.errorCount === 1 ? '' : 's'}; each is listed in the error reference.`,
          ]
        : [],
    pagination: evidence.paginationParameters.length
      ? [
          `List endpoints page with the query parameters ${listText(evidence.paginationParameters)}.`,
        ]
      : [],
    idempotency: evidence.idempotencyHeaders.length
      ? [
          `Send ${listText(evidence.idempotencyHeaders)} to retry a request safely.`,
        ]
      : [],
    'rate-limits': evidence.rateLimitCodes.length
      ? [
          `A rate-limited request fails with ${listText(evidence.rateLimitCodes)}.`,
        ]
      : [],
    'request-ids': evidence.requestIdHeaders.length
      ? [
          `Each response carries its request id in ${listText(evidence.requestIdHeaders)}.`,
        ]
      : [],
    versioning: evidence.versionPrefixes.length
      ? [
          `The version is part of the path: ${listText(evidence.versionPrefixes.map((prefix) => `/${prefix}`))}.`,
        ]
      : [],
    webhooks:
      evidence.eventCount > 0
        ? [
            `The project emits ${evidence.eventCount} event${evidence.eventCount === 1 ? '' : 's'}.`,
          ]
        : [],
    sdks: evidence.sdkNames.length
      ? [`Official SDKs: ${listText(evidence.sdkNames)}.`]
      : [],
  }
  const unsupported = new Set<ApiIntroductionSectionKey>()
  if (evidence.eventCount === 0) unsupported.add('webhooks')
  if (evidence.endpointCount > 0 && evidence.idempotencyHeaders.length === 0)
    unsupported.add('idempotency')
  return API_INTRODUCTION_SECTIONS.map((section) => {
    const sectionFacts = facts[section.key]
    return {
      key: section.key,
      title: section.title,
      status: sectionFacts.length
        ? 'documented'
        : unsupported.has(section.key)
          ? 'not-supported'
          : 'not-documented',
      facts: sectionFacts,
    }
  })
}

/** The set-up pages of an SDK reference publication, in order (D04, D05). */
export const SDK_SETUP_SECTIONS = [
  { key: 'introduction', title: 'Introduction' },
  { key: 'installation', title: 'Installation' },
  { key: 'client-setup', title: 'Client set-up and authentication' },
  { key: 'configuration', title: 'Configuration' },
  { key: 'error-handling', title: 'Error handling' },
  { key: 'typescript', title: 'TypeScript support' },
  { key: 'pagination', title: 'Pagination' },
  { key: 'compatibility', title: 'Compatibility' },
] as const
export type SdkSetupSectionKey = (typeof SDK_SETUP_SECTIONS)[number]['key']

/** How an SDK method's result arrives, as its return type says (D05). */
export const SDK_RESULT_DELIVERIES = [
  'object',
  'envelope',
  'thrown-error',
  'discriminated-result',
] as const
export type SdkResultDelivery = (typeof SDK_RESULT_DELIVERIES)[number]

/**
 * The delivery a return type shows: a `{ data, error }` envelope, a union
 * told apart by `ok`, `success` or `status`, or the object itself (a failure
 * then arrives as a thrown error). Null for `void` or an unknown type.
 */
export function sdkResultDelivery(
  returns: string | null
): SdkResultDelivery | null {
  const type = (returns ?? '').replace(/\s+/g, ' ').trim()
  if (!type || /^(?:Promise<)?\s*(?:void|unknown|any)\s*>?$/.test(type))
    return null
  if (/\bdata\??:/.test(type) && /\berror\??:/.test(type)) return 'envelope'
  if (
    /\|/.test(type) &&
    /\b(?:ok|success|status|type|kind)\s*:\s*(?:true|false|'|")/.test(type)
  )
    return 'discriminated-result'
  return 'object'
}

/** The name a consumer calls: `client.issues.list` from `issues.list`. */
export function sdkQualifiedName(
  client: string | null,
  method: string
): string {
  return `${client ?? 'client'}.${method}`
}

/** What discovery knows about one SDK, for its set-up pages. */
export interface SdkSetupEvidence {
  packageName: string | null
  packageVersion: string | null
  client: string | null
  entries: readonly string[]
  methodCount: number
  resourceNames: readonly string[]
  typeCount: number
  deliveries: Readonly<Partial<Record<SdkResultDelivery, number>>>
  /** Methods with a parameter named like a page cursor or limit. */
  pagingMethods: readonly string[]
  errorCount: number
}

export interface SdkSetupSection {
  key: SdkSetupSectionKey
  title: string
  status: ApiIntroductionStatus
  facts: string[]
}

/**
 * The set-up sections of an SDK reference, filled only from evidence. Client
 * options (timeouts, retries, base URL) and compatibility are never
 * inferred, so they stay `not-documented` until a page covers them.
 */
export function sdkSetup(evidence: SdkSetupEvidence): SdkSetupSection[] {
  const plural = (count: number, word: string) =>
    `${count} ${word}${count === 1 ? '' : 's'}`
  const deliveries = Object.entries(evidence.deliveries).filter(
    ([, count]) => (count ?? 0) > 0
  ) as [SdkResultDelivery, number][]
  const deliveryText: Record<SdkResultDelivery, string> = {
    object: 'return the object and throw on failure',
    envelope: 'return a data and error envelope',
    'thrown-error': 'throw an error on failure',
    'discriminated-result': 'return a result you tell apart by its status',
  }
  const facts: Record<SdkSetupSectionKey, string[]> = {
    introduction:
      evidence.methodCount > 0
        ? [
            `${evidence.packageName ?? 'The SDK'} has ${plural(evidence.methodCount, 'method')}${evidence.resourceNames.length ? ` across ${plural(evidence.resourceNames.length, 'resource')}` : ''}.`,
          ]
        : [],
    installation: evidence.packageName
      ? [
          `Install ${evidence.packageName}${evidence.packageVersion ? ` (version ${evidence.packageVersion})` : ''} with your package manager.`,
        ]
      : [],
    'client-setup': evidence.client
      ? [`Create the client from the export ${evidence.client}.`]
      : [],
    configuration: [],
    'error-handling': [
      ...deliveries.map(
        ([delivery, count]) =>
          `${plural(count, 'method')} ${deliveryText[delivery]}.`
      ),
      ...(evidence.errorCount > 0
        ? [
            `Error codes are listed in the error reference (${plural(evidence.errorCount, 'code')}).`,
          ]
        : []),
    ],
    typescript:
      evidence.typeCount > 0
        ? [`The package exports ${plural(evidence.typeCount, 'type')}.`]
        : [],
    pagination: evidence.pagingMethods.length
      ? [
          `${plural(evidence.pagingMethods.length, 'method')} take a page cursor or limit.`,
        ]
      : [],
    compatibility: [],
  }
  return SDK_SETUP_SECTIONS.map((section) => ({
    key: section.key,
    title: section.title,
    status: facts[section.key].length
      ? 'documented'
      : section.key === 'pagination' && evidence.methodCount > 0
        ? 'not-supported'
        : 'not-documented',
    facts: facts[section.key],
  }))
}

/** The doc sets a reader sees, in reading order (D27). */
export const DOCS_SET_KEYS = [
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
  /** A menu group that collects one kind's pages in this set, titled for readers (D10). */
  kindGroups?: Partial<Record<DocsUnitKind, string>>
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
    kinds: ['quickstart'],
    generators: [],
    grouping: 'none',
    reference: false,
  },
  {
    key: 'guides',
    label: 'Guides',
    kinds: ['how-to', 'runbook'],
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
      'permissions',
      'ui-surface',
      'integration',
      'message',
      'decision',
    ],
    generators: [],
    grouping: 'area',
    reference: false,
    kindGroups: { message: 'Emails and messages' },
  },
  {
    key: 'api-reference',
    label: 'API reference',
    kinds: ['endpoint', 'event', 'data-model'],
    generators: ['openapi', 'schema'],
    grouping: 'api-resource',
    reference: true,
  },
  {
    key: 'sdk-reference',
    label: 'SDK reference',
    kinds: ['sdk-resource', 'sdk-method', 'type', 'symbol'],
    generators: ['typedoc'],
    grouping: 'sdk-resource',
    reference: true,
  },
  {
    key: 'error-reference',
    label: 'Error reference',
    kinds: ['error'],
    generators: ['error-catalog'],
    grouping: 'none',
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

/**
 * Phrases that read like a note about a change rather than a description of
 * what the software does now (D34). Ordered longest-first where one phrase
 * contains another so matching reports the more specific phrase.
 */
export const DOCS_CHANGE_NOTE_PHRASES = [
  'unchanged by this change',
  'implementation in progress',
  'remain unfinished',
  'as before',
  'this change',
  'this phase',
  'in this PR',
  'PR #',
  'previously',
] as const

const MISSING_FIELD_PLACEHOLDER = /^(?:unknown|n\/?a|tbd|todo)\.?$/i

/**
 * True when a section body or field text is empty, `{}`, or a short "See ..."
 * pointer under 12 words (D07, D34).
 */
export function isDocsPlaceholder(value: string | null | undefined): boolean {
  const text = (value ?? '').trim()
  if (!text || text === '{}') return true
  if (/^See\s+/i.test(text) && text.split(/\s+/).length < 12) return true
  return false
}

function isMissingDocsFieldValue(value: unknown, depth: DocsDepth): boolean {
  if (value === null || value === undefined) return true
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (trimmed === '' || MISSING_FIELD_PLACEHOLDER.test(trimmed)) return true
    if (depth === 'extensive' && isDocsPlaceholder(trimmed)) return true
    return false
  }
  if (Array.isArray(value)) {
    if (
      depth === 'extensive' &&
      value.length > 0 &&
      value.every((item) => typeof item === 'string' && isDocsPlaceholder(item))
    ) {
      return true
    }
    return false
  }
  return false
}

/**
 * Names of fields on `DOCS_TEMPLATES[kind]` required at `depth` that are absent
 * or empty in `fields`, in template order (D07).
 */
export function missingDocsFields(
  kind: DocsUnitKind,
  fields: Record<string, unknown>,
  depth: DocsDepth
): string[] {
  const rank = docsDepthRank(depth)
  return DOCS_TEMPLATES[kind].fields
    .filter(
      (field) =>
        !field.optional &&
        docsDepthRank(field.level) <= rank &&
        isMissingDocsFieldValue(fields[field.name], depth)
    )
    .map((field) => field.name)
}
