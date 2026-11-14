import type { DocGeneratorName } from './doc-generator-contracts.js'
import type { DocsPageMode } from './types/docs.js'
import type { SoftwareEntityKind, SoftwareProfile } from './types/software.js'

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
  'metric',
  'analytics-report',
  'ui-surface',
  'permissions',
  'runbook',
  'quickstart',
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
  'ui-surface': { creates: { kind: 'ui-surface', profile: 'ui-surface' } },
  permissions: { attachesTo: 'owner' },
  runbook: { attachesTo: 'owner' },
  quickstart: { attachesTo: 'owner' },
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
  level: DocsDepth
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
type FieldSpec =
  | string
  | readonly [type: string, description: string]
  | readonly [type: string, level: DocsDepth, description: string]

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
    participants: 'Sequence',
    steps: 'Sequence',
    idempotency: 'Failure paths',
  },
  'business-rule': {
    purpose: 'In plain words',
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
  'ui-surface': {
    purpose: 'What it is for',
    route: 'What it is for',
    audience: 'What it is for',
    regions: 'Layout',
    dataShown: 'Layout',
    screenshots: 'States',
  },
  permissions: {
    subject: 'Roles',
    grants: 'Permissions',
    enforcedAt: 'Where it is enforced',
    notEnforced: 'Where it is enforced',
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
      level:
        typeof spec !== 'string' && spec.length === 3
          ? spec[1]
          : name === 'example' || name === 'examples'
            ? 'extensive'
            : 'standard',
      description:
        typeof spec === 'string'
          ? `${name}: observed ${kind} contract; state unknowns explicitly.`
          : spec.length === 3
            ? spec[2]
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
      purpose: [
        'string',
        'basic',
        'What this is and why it exists, in two to five sentences that a person who does not read code can follow.',
      ],
      users: [
        'string[]',
        'basic',
        'Who uses it: kinds of people, other applications, or other code.',
      ],
      capabilities: [
        'string[]',
        'basic',
        'What it can do, one line each, naming the product area, feature or resource page where one exists.',
      ],
      parts: [
        'string[]',
        'standard',
        'Entity keys of what it is made of. For an application: its product areas, services and packages.',
      ],
      dependsOn: [
        'string[]',
        'standard',
        'Entity keys of what it needs in order to work, including software in other Projects.',
      ],
      ownsData: [
        'string[]',
        'standard',
        'Data models it is the only writer of.',
      ],
      quickstart: [
        'string',
        'standard',
        'The shortest way to run or use it, or the unit key of its quickstart page.',
      ],
      boundaries: [
        'string[]',
        'standard',
        'What it deliberately does not do, and what does that instead.',
      ],
      status: [
        'string',
        'extensive',
        'How mature it is: in production, internal only, frozen or planned, and what is known to be incomplete.',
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
      ],
      containers: [
        '{name,kind,entityKey,responsibility}[]',
        'standard',
        'Each runtime part and the one thing it is responsible for.',
      ],
      dependencies: [
        '{name,entityKey,why}[]',
        'standard',
        'Each dependency and why it is needed.',
      ],
      dataFlow: [
        'string',
        'standard',
        'How a typical request or piece of data moves through the parts, step by step.',
      ],
      constraints: [
        'string[]',
        'standard',
        'Rules the structure must keep, such as what may call what.',
      ],
      dataOwnership: [
        '{model,owner}[]',
        'extensive',
        'The only writer of each data model.',
      ],
      decisions: [
        'string[]',
        'extensive',
        'Identifiers of the Decisions that shaped this structure.',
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
      ],
      entryPoints: [
        'string[]',
        'standard',
        'The public paths or symbols through which other code starts work in this module.',
      ],
      dependencies: [
        'string[]',
        'standard',
        'The modules, packages or services this module calls or imports to do its work.',
      ],
      exports: [
        'string[]',
        'standard',
        'The functions, types and values this module makes available to other code.',
      ],
      invariants: [
        'string[]',
        'standard',
        'Conditions this module keeps true before and after its operations.',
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
      ],
      path: [
        'string',
        'standard',
        "The route's URL pattern, including any path placeholders.",
      ],
      auth: [
        'string',
        'standard',
        'The credential type and how callers supply it, or that the route is public.',
      ],
      permissions: [
        'string[]',
        'standard',
        'The exact permissions or roles the credential needs, with an empty list for a public route.',
      ],
      dataScope: [
        'string',
        'standard',
        'Which records one call can reach and who may reach records across organizations.',
      ],
      params: [
        '{name,in,type,required,default,description}[]',
        'standard',
        'Every parameter, where it is sent, its type, whether it is needed, its default and what it means.',
      ],
      requestBody: [
        'schema',
        'standard',
        'The accepted body shape, including field types and validation rules, or that no body is accepted.',
      ],
      responses: [
        '{status:schema}',
        'standard',
        'Each HTTP response status and the body shape returned with it.',
      ],
      errors: [
        'string[]',
        'standard',
        'The error codes this route can return and the conditions that cause each one.',
      ],
      sideEffects: [
        'string[]',
        'standard',
        'Records changed, events emitted or other work started by a successful call.',
      ],
      example: [
        'string',
        'extensive',
        'A complete request and its response using safe sample values.',
      ],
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
      name: [
        'string',
        'standard',
        "The model's name as it appears in its schema or storage definition.",
      ],
      fields: [
        '{name,type,required,default}[]',
        'standard',
        'Every stored field, its type, whether it is needed and its default value.',
      ],
      relations: [
        'object[]',
        'standard',
        'Each link to another model, including the linking fields and whether it connects one or many records.',
      ],
      indexes: [
        'string[]',
        'standard',
        'Each index, the fields it covers and whether it enforces uniqueness.',
      ],
      constraints: [
        'string[]',
        'standard',
        'The checks that limit valid records, including uniqueness, allowed values and deletion rules.',
      ],
    },
    ['Fields', 'Relations', 'Indexes', 'Constraints']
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
      ],
      parameters: [
        'object[]',
        'standard',
        'Every accepted argument or type parameter, with its name, type, meaning and any default.',
      ],
      returns: [
        'string',
        'standard',
        'The return type and what the returned value means, or that nothing is returned.',
      ],
      throws: [
        'string[]',
        'standard',
        'Each error the symbol can raise and the condition that causes it.',
      ],
      example: [
        'string',
        'extensive',
        'A runnable use of the symbol with the expected result.',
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
      ],
      props: [
        '{name,type,default,required}[]',
        'standard',
        'Every accepted property, its type, its default and whether callers need to supply it.',
      ],
      parts: [
        'string[]',
        'standard',
        'The named parts consumers can compose, replace or style and what each part does.',
      ],
      variants: [
        'object[]',
        'standard',
        'The supported appearance or behaviour choices, their accepted values and their defaults.',
      ],
      a11y: [
        '{role,keys}',
        'standard',
        'The accessibility role and the keyboard controls the component supports.',
      ],
      utilities: [
        '{class,css}[]',
        'standard',
        'The styling classes supplied for this component and the CSS each applies.',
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
      ],
      args: [
        'object[]',
        'standard',
        'Every positional argument in order, with its meaning, type and whether it is needed.',
      ],
      flags: [
        '{long,short,type,default,env}[]',
        'standard',
        "Every flag's long and short names, value type, default and matching environment variable.",
      ],
      exitCodes: [
        '{code:meaning}',
        'standard',
        'Each exit code and what it tells the caller about the result.',
      ],
      env: [
        'object[]',
        'standard',
        'Environment variables the command reads, what each controls and any defaults, without secret values.',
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
      ],
      namespace: [
        'string',
        'standard',
        'The service or error family that owns this code.',
      ],
      status: [
        'number',
        'standard',
        'The HTTP status returned for this error, or that no HTTP status applies.',
      ],
      meaning: [
        'string',
        'standard',
        'What went wrong, in words the person receiving the error can understand.',
      ],
      causes: [
        'string[]',
        'standard',
        'The inputs, states or external failures that can produce this error.',
      ],
      resolution: [
        'string[]',
        'standard',
        'Actions the caller or operator can take to resolve the cause.',
      ],
      thrownBy: [
        'string[]',
        'standard',
        'The paths or path#symbol locations that raise this error.',
      ],
      retryable: [
        'boolean',
        'standard',
        'Whether the same operation can succeed on retry without changing the request or fixing the cause first.',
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
      ],
      payload: [
        'schema',
        'standard',
        'The message body shape, including field types and which fields can be absent.',
      ],
      producer: [
        'string',
        'standard',
        'The service or module that emits the event and when it emits it.',
      ],
      consumers: [
        'string[]',
        'standard',
        'The services or modules that handle the event and what each does with it.',
      ],
      delivery: [
        'string',
        'standard',
        'How the event reaches consumers, including delivery guarantees, retries and possible duplicates.',
      ],
      ordering: [
        'string',
        'standard',
        'Whether events arrive in order and the key or boundary within which that order holds.',
      ],
      example: [
        'string',
        'extensive',
        'A complete sample event with safe values that match the payload schema.',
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
      ],
      inputs: [
        'schema',
        'standard',
        'The input data the job accepts, including field types and which fields are needed.',
      ],
      outputs: [
        'schema',
        'standard',
        'The result data the job produces, or that it produces no result data.',
      ],
      retries: [
        'string',
        'standard',
        'Which failures are retried, how long it waits and how many attempts it makes.',
      ],
      idempotency: [
        'string',
        'standard',
        'What happens if the same work runs again and how duplicate effects are prevented, if at all.',
      ],
      failureRecovery: [
        'string',
        'standard',
        'How failed work is detected, recovered or replayed and when an operator needs to act.',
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
      ],
      invariants: [
        'string[]',
        'standard',
        'Statements that always hold true for this concept in the product.',
      ],
      relationships: [
        'string[]',
        'standard',
        'How this concept relates to other named concepts, with links to their pages where available.',
      ],
      examples: [
        'string[]',
        'extensive',
        'Concrete situations that show the concept and distinguish it from similar ideas.',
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
      ],
      prerequisites: [
        'string[]',
        'standard',
        'The access, tools, configuration and starting state the reader needs before beginning.',
      ],
      steps: [
        'string[]',
        'standard',
        'Actions to perform in order, naming the controls or commands the reader uses.',
      ],
      verification: [
        'string',
        'standard',
        'How the reader checks that the task succeeded and what they should see.',
      ],
      troubleshooting: [
        'string[]',
        'standard',
        'Likely problems during the task, how to recognize them and what to do about each.',
      ],
    },
    ['Prerequisites', 'Steps', 'Verification', 'Troubleshooting']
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
      ],
      context: [
        'string',
        'standard',
        'The problem, circumstances and constraints that led to the decision.',
      ],
      decision: [
        'string',
        'standard',
        'The choice that was made, why it was chosen and the identifier of the recorded Decision.',
      ],
      consequences: [
        'string[]',
        'standard',
        'The benefits, costs and limits that follow from this choice.',
      ],
      alternatives: [
        'string[]',
        'standard',
        'Other choices considered and why each was set aside.',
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
      ],
      actors: ['string[]', 'basic', 'Who uses it: roles, apps or systems.'],
      entryPoints: [
        '{type,label,source}[]',
        'basic',
        'Every way to start it. type is screen, menu, shortcut, gesture, endpoint, sdk, command, event or schedule. label is what the user sees or the caller writes. source is the path or path#symbol.',
      ],
      behaviour: [
        'string[]',
        'basic',
        'What it does, one observable statement each, as the code does it today.',
      ],
      preconditions: [
        'string[]',
        'standard',
        'What must be true first: a product module switched on, a permission, a plan, an earlier step, a state of the data.',
      ],
      options: [
        '{name,values,default,effect}[]',
        'standard',
        'Every choice the user or caller can make, and what each one changes.',
      ],
      effects: [
        'string[]',
        'standard',
        'What is different afterwards: records written or changed, events emitted, messages sent, files stored.',
      ],
      businessRules: [
        'string[]',
        'standard',
        'Unit keys of the business-rule pages this feature applies.',
      ],
      permissions: [
        'string[]',
        'standard',
        'Who may use it, by role or permission name, and the path#symbol that checks it.',
      ],
      failures: [
        '{when,whatHappens}[]',
        'standard',
        'Each way it can fail, and what the user or caller sees.',
      ],
      dependsOn: [
        'string[]',
        'standard',
        'Entity or unit keys of the subsystems, services, SDKs, integrations and data models it uses.',
      ],
      limits: [
        'string[]',
        'standard',
        'Known limits, unsupported cases and anything you could not confirm.',
      ],
      variants: [
        '{name,difference}[]',
        'extensive',
        'Named variations of the same capability and how each differs. A variation with its own entry point and its own rules is a separate feature.',
      ],
      related: [
        'string[]',
        'extensive',
        'Unit keys of the features people use with it or confuse it with.',
      ],
      checkItWorks: [
        'string[]',
        'extensive',
        'Steps a person can follow by hand to see it working, and what they should see at the end.',
      ],
      examples: [
        '{situation,result}[]',
        'extensive',
        'Concrete cases, including one unusual case.',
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
      ],
      trigger: [
        'string',
        'standard',
        'What starts the workflow: a user action, request, event or schedule.',
      ],
      participants: [
        '{name,kind,entityKey}[]',
        'standard',
        'Every app, service, SDK, store or provider that takes part.',
      ],
      steps: [
        '{actor,action,sync,source}[]',
        'standard',
        'The sequence in order. sync is true when the caller waits; source is the path or path#symbol that performs the step.',
      ],
      sideEffects: [
        'string[]',
        'standard',
        'Records written, messages sent, files stored and events emitted.',
      ],
      failurePaths: [
        '{at,behaviour,recovery}[]',
        'standard',
        'For each step that can fail: what the user or caller sees and how the system recovers.',
      ],
      idempotency: [
        'string',
        'extensive',
        'What a retry does: safe, deduplicated by a key (name it), or creates duplicates.',
      ],
      completion: [
        'string',
        'standard',
        'The observable end state that shows it finished.',
      ],
    },
    [
      'In plain words',
      'Trigger',
      'Sequence',
      'Side effects',
      'Failure paths',
      'Completion',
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
      ],
      rule: [
        'string',
        'standard',
        'The rule as one plain sentence a non-developer can read.',
      ],
      status: [
        "'specified'|'observed'|'undefined'",
        'standard',
        'specified: a person stated or approved it. observed: you read it from code with no stated requirement. undefined: the code makes a choice nobody decided.',
      ],
      inputs: [
        '{name,type,source}[]',
        'standard',
        'Values the rule reads and where each comes from.',
      ],
      outcome: ['string', 'standard', 'What the rule produces or decides.'],
      formula: [
        'string',
        'standard',
        'The calculation or decision table exactly as implemented, with rounding and units; "none" when there is no calculation.',
      ],
      triggers: ['string[]', 'standard', 'When the rule is evaluated.'],
      enforcedAt: [
        'string[]',
        'standard',
        'Every path#symbol that applies the rule.',
      ],
      edgeCases: [
        '{case,behaviour}[]',
        'extensive',
        'Boundaries and unusual inputs: zero, negative, missing, past dates, currency or time zone changes.',
      ],
      openQuestions: [
        'string[]',
        'standard',
        'Choices the code makes without a stated requirement. Each one is a question for a person.',
      ],
    },
    [
      'In plain words',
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
        'standard',
        "The metric's stable key as used by code and dashboards.",
      ],
      owner: [
        'string',
        'standard',
        'The service or subsystem that defines and computes the metric.',
      ],
      category: [
        'string',
        'standard',
        'The group under which readers find this metric in the catalog.',
      ],
      unit: [
        'string',
        'standard',
        'The unit of measurement, including the time unit for durations or the currency rule for money.',
      ],
      dataScope: [
        'string',
        'standard',
        'Whether the metric covers one organization, all organizations or both.',
      ],
      definition: [
        'string',
        'standard',
        'What the metric counts or measures, including what it excludes.',
      ],
      source: [
        'string',
        'standard',
        'The path or path#symbol that defines the metric.',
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
      ],
      owner: [
        'string',
        'standard',
        'The service or subsystem that defines and runs the report.',
      ],
      category: [
        'string',
        'standard',
        'The group under which readers find this report in the catalog.',
      ],
      dataScope: [
        'string',
        'standard',
        'Whether the report covers one organization, all organizations or both.',
      ],
      columns: [
        '{name,type,description}[]',
        'standard',
        'Every output column in order, with its name, type and meaning.',
      ],
      filters: [
        '{name,type,description}[]',
        'standard',
        'Every filter a caller can supply, with its name, type and what it includes or excludes.',
      ],
      definition: [
        'string',
        'standard',
        'The question this report answers, in one plain sentence.',
      ],
      source: [
        'string',
        'standard',
        'The path or path#symbol that defines the report.',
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
      ],
      signature: ['string', 'standard', 'The exact exported signature.'],
      parameters: [
        '{name,type,required,default,description}[]',
        'standard',
        'Every parameter, nested fields flattened as parent.child.',
      ],
      returns: [
        '{type,description}',
        'standard',
        'The resolved return type and what it contains.',
      ],
      errors: [
        '{code,when}[]',
        'standard',
        'Each error it can raise or return, and when.',
      ],
      examples: [
        '{language,title,code}[]',
        'extensive',
        'Runnable examples. One per SDK language; TypeScript first.',
      ],
      since: [
        'string',
        'extensive',
        'Package version that introduced it, or "unknown".',
      ],
    },
    ['Usage', 'Parameters', 'Returns', 'Errors', 'Examples'],
    {
      purpose: 'A consumer can call the method correctly from this page alone.',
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
      ],
      route: [
        'string',
        'basic',
        'Where it is: the URL pattern, menu path or window, and the source path of the screen.',
      ],
      audience: ['string[]', 'basic', 'Who sees it, by role or permission.'],
      regions: [
        '{name,shows}[]',
        'standard',
        'Each part of the screen and what it shows.',
      ],
      actions: [
        '{control,does,feature}[]',
        'standard',
        'Each button, menu item, shortcut or gesture, what it does, and the unit key of the feature it starts.',
      ],
      states: [
        '{state,shows}[]',
        'standard',
        'What the screen shows when it is empty, loading, failed, read-only and full.',
      ],
      dataShown: [
        'string[]',
        'extensive',
        'Data models or resources the screen reads.',
      ],
      screenshots: [
        'string[]',
        'extensive',
        'Paths of reference images, each named for the state it shows.',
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
      ],
      roles: [
        '{name,description}[]',
        'standard',
        'Each role or kind of caller that exists.',
      ],
      grants: [
        '{permission,roles,allows}[]',
        'standard',
        'Each permission, the roles that hold it and what it allows.',
      ],
      dataScope: [
        'string',
        'standard',
        "Which records each role can reach: its own, one organization's, or every organization's.",
      ],
      enforcedAt: [
        'string[]',
        'standard',
        'Every path#symbol that checks a permission.',
      ],
      notEnforced: [
        'string[]',
        'extensive',
        'Places that only hide something in the interface without a check on the server.',
      ],
    },
    ['Roles', 'Permissions', 'Data scope', 'Where it is enforced'],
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
      ],
      deploy: [
        'string[]',
        'standard',
        'How a change reaches production, step by step, and how to confirm which version is running.',
      ],
      rollback: [
        'string[]',
        'standard',
        'How to return to the previous version.',
      ],
      health: ['{check,healthy}[]', 'standard', 'How to tell it is working.'],
      dependencies: [
        'string[]',
        'standard',
        'What must be running for it to work, and what breaks when each is down.',
      ],
      config: [
        'string[]',
        'standard',
        'Names of the config keys it needs. Never a value.',
      ],
      failures: [
        '{symptom,cause,fix}[]',
        'extensive',
        'Incidents that have happened and how each was resolved.',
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
      ],
      prerequisites: [
        'string[]',
        'standard',
        'What they need before they start.',
      ],
      steps: [
        '{title,instruction,code}[]',
        'standard',
        'Each step in order, with code that runs as written.',
      ],
      result: ['string', 'standard', 'What they see when it worked.'],
      next: ['string[]', 'extensive', 'Unit keys of the pages to read next.'],
    },
    ['Before you begin', 'Steps', 'Result', 'Next'],
    {
      purpose: 'A reader gets one real result in a few minutes.',
    }
  ),
}
export function compactDocsTemplate(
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
        docsDepthRank(field.level) <= rank &&
        isMissingDocsFieldValue(fields[field.name], depth)
    )
    .map((field) => field.name)
}

