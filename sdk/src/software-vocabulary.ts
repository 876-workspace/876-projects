import {
  SOFTWARE_ENTITY_KINDS,
  SOFTWARE_RELATION_TYPES,
  type SoftwareRelationType,
  type SoftwareEntityKind,
} from './types/software.js'

interface SoftwareKindDefinition {
  label: { singular: string; plural: string }
  definition: string
  agentDefinition: string
  notToBeConfusedWith: string[]
}

/** Human and agent labels for the Software Entity kinds implemented today. */
export const softwareVocabulary = {
  application: {
    label: { singular: 'Application', plural: 'Applications' },
    definition: 'A software product with its own users and runtime identity.',
    agentDefinition:
      'Use for one product that people or systems use under one name. A Project is the work on it and is never an Application. A repository, a folder or a deployable is not an Application by itself.',
    notToBeConfusedWith: ['Project', 'Service'],
  },
  area: {
    label: { singular: 'Product Area', plural: 'Product Areas' },
    definition:
      'A named part of an application that groups related capabilities for the people who use it.',
    agentDefinition:
      'When the application declares product modules in a catalog (parts an organization can switch on or buy, such as Invoices or Payments), each one is a Product Area and its catalog key is recorded as moduleKey; create no other areas for that application. Without a catalog, use navigation and product behavior as evidence; folder names alone are insufficient.',
    notToBeConfusedWith: ['Subsystem', 'Code Module', 'Domain'],
  },
  subsystem: {
    label: { singular: 'Subsystem', plural: 'Subsystems' },
    definition:
      'A cohesive architectural responsibility with meaningful boundaries.',
    agentDefinition:
      'Require evidence of owned rules or data and stable interfaces or dependencies. An algorithm, engine or pipeline that several features rely on is a Subsystem; the features that show its results stay separate entities.',
    notToBeConfusedWith: ['Product Area', 'Code Module', 'Service'],
  },
  feature: {
    label: { singular: 'Software Feature', plural: 'Software Features' },
    definition:
      'A durable capability the application provides to its users or systems.',
    agentDefinition:
      'Name it as something a user or system can do, such as Create an invoice. A Software Feature describes lasting application capability. It is not a Feature Issue or an implementation task.',
    notToBeConfusedWith: ['Feature Issue', 'Product Area'],
  },
  module: {
    label: { singular: 'Code Module', plural: 'Code Modules' },
    definition:
      'A stable code boundary with a coherent responsibility and its own imports and exports.',
    agentDefinition:
      'Use only for code organization worth understanding by itself, not every folder or source file. A product module that an organization switches on is a Product Area, never a Code Module. Never use Code Module because no other kind fits.',
    notToBeConfusedWith: ['Product Area', 'Subsystem', 'Component', 'Package'],
  },
  component: {
    label: { singular: 'Component', plural: 'Components' },
    definition: 'An implementation unit worth understanding independently.',
    agentDefinition:
      'Catalog a component only when its behavior or consumers make it independently useful to reason about.',
    notToBeConfusedWith: ['Module'],
  },
  service: {
    label: { singular: 'Service', plural: 'Services' },
    definition:
      'A runtime boundary with its own process, interface, or failure boundary.',
    agentDefinition:
      'Use for a unit that is deployed and fails on its own; an in-process helper is not a Service. A Service belongs to the Application or Subsystem it runs. When an Application is one deployable, record the Application only.',
    notToBeConfusedWith: ['Application', 'Code Module'],
  },
  'api-resource': {
    label: { singular: 'API Resource', plural: 'API Resources' },
    definition: 'A stable resource exposed through an HTTP API or an SDK.',
    agentDefinition:
      'Preserve exact operations, schemas, errors, owners, and consumers in technical reference. A resource of an SDK is an API Resource of its Package.',
    notToBeConfusedWith: ['Service', 'Data Model'],
  },
  'data-model': {
    label: { singular: 'Data Model', plural: 'Data Models' },
    definition:
      'A durable business or system concept represented by stored or exchanged data.',
    agentDefinition:
      'Record the concept, ownership, invariants, lifecycle, and storage mapping when verified.',
    notToBeConfusedWith: ['Database table'],
  },
  workflow: {
    label: { singular: 'Workflow', plural: 'Workflows' },
    definition:
      'A stateful or multi-step behavior involving actors and effects.',
    agentDefinition:
      'Document states, transitions, guards, side effects, and failure paths when evidence exists. The sequence an algorithm or pipeline follows is a Workflow of the Subsystem that owns it.',
    notToBeConfusedWith: ['Run Step', 'Business Rule'],
  },
  'business-rule': {
    label: { singular: 'Business Rule', plural: 'Business Rules' },
    definition:
      'A policy or calculation the software applies, stated so that a non-developer can read it.',
    agentDefinition:
      'One entity per rule that people could have decided differently, such as how a late fee is calculated or how a feed is ranked. Record whether a person specified it, and link the Decision that did with the relation governs. A check that only guards a type or a format is not a Business Rule.',
    notToBeConfusedWith: ['Workflow', 'Decision', 'Software Feature'],
  },
  worker: {
    label: { singular: 'Worker or Job', plural: 'Workers and Jobs' },
    definition: 'A background or scheduled processing boundary.',
    agentDefinition:
      'Record triggers, inputs, retries, idempotency, timeouts, and failure behavior when verified.',
    notToBeConfusedWith: ['Service'],
  },
  'ui-surface': {
    label: { singular: 'UI Surface', plural: 'UI Surfaces' },
    definition: 'A meaningful screen or user flow in an application.',
    agentDefinition:
      'Document screens and flows, not every UI component or source file.',
    notToBeConfusedWith: ['Component'],
  },
  integration: {
    label: {
      singular: 'External Integration',
      plural: 'External Integrations',
    },
    definition: 'A boundary with a third-party or separately managed system.',
    agentDefinition:
      'Document purpose, authentication, data crossing the boundary, failure behavior, and ownership from evidence. Software documented in another Project of the same organization is not copied as an Integration: relate to its entity there.',
    notToBeConfusedWith: ['Service'],
  },
  system: {
    label: { singular: 'System', plural: 'Systems' },
    definition:
      'The whole of what one product delivers, made of applications, capabilities and shared parts.',
    agentDefinition:
      'Use for the top-level boundary that holds the Applications and Capabilities of one product. It owns no code itself; link it to its parts with contains relations.',
    notToBeConfusedWith: ['Application', 'Subsystem'],
  },
  capability: {
    label: { singular: 'Capability', plural: 'Capabilities' },
    definition:
      'Something the software can do for a person, stated as an outcome, such as sending an invoice.',
    agentDefinition:
      'Use for an outcome a person can rely on. Record the agreed rules as statements of the capability, and relate it to the modules that implement it.',
    notToBeConfusedWith: ['Feature', 'Workflow'],
  },
  setting: {
    label: { singular: 'Setting', plural: 'Settings' },
    definition:
      'One choice an owner or administrator can change, with a default and a known effect.',
    agentDefinition:
      'Use for one configurable choice. Record its definition (scope, type, default, who may change it, effect on existing records), never a customer value.',
    notToBeConfusedWith: ['Business Rule'],
  },
  lifecycle: {
    label: { singular: 'Lifecycle', plural: 'Lifecycles' },
    definition:
      'The states a record moves through and the changes that are allowed between them.',
    agentDefinition:
      'Use for one record type with states and allowed transitions. Record each state with its meaning, and each transition with its trigger, guard and permission.',
    notToBeConfusedWith: ['Workflow'],
  },
  package: {
    label: { singular: 'Package', plural: 'Packages' },
    definition:
      'A reusable library or SDK that other applications import, with its own public surface.',
    agentDefinition:
      'Use for a package other code imports through its exports, such as an SDK or shared UI kit. Document its public surface as sdk-resource and sdk-method pages. When it is the typed client of one Service or one Application, record that with a consumes relation. A folder that only one application imports internally is a Code Module.',
    notToBeConfusedWith: ['Code Module', 'Application', 'Service'],
  },
  'api-endpoint': {
    label: { singular: 'API Endpoint', plural: 'API Endpoints' },
    definition: 'One HTTP operation, a method and a path, that a service answers.',
    agentDefinition:
      'Created from source by a contract adapter, one per route, keyed like its endpoint page. Group endpoints under their API Resource; never create one by hand for an operation the code does not serve.',
    notToBeConfusedWith: ['API Resource', 'SDK Method'],
  },
  sdk: {
    label: { singular: 'SDK', plural: 'SDKs' },
    definition: 'The public client surface of one package, in one language.',
    agentDefinition:
      'Created from source by a contract adapter for each published SDK entry point. Its SDK Resources are its parts; the Package that ships it stays a Package.',
    notToBeConfusedWith: ['Package', 'SDK Resource'],
  },
  'sdk-resource': {
    label: { singular: 'SDK Resource', plural: 'SDK Resources' },
    definition: 'A named group of SDK methods, such as client.issues.',
    agentDefinition:
      'Created from source by a contract adapter, one per resource namespace of an SDK, keyed like its sdk-resource page.',
    notToBeConfusedWith: ['API Resource', 'SDK Method'],
  },
  'sdk-method': {
    label: { singular: 'SDK Method', plural: 'SDK Methods' },
    definition: 'One callable method of an SDK resource.',
    agentDefinition:
      'Created from source by a contract adapter, keyed like its sdk-method page. Relate it to the API Endpoint it calls with implements, to the errors it can raise with raises, and to its input and output types with uses-type.',
    notToBeConfusedWith: ['API Endpoint', 'SDK Resource'],
  },
  type: {
    label: { singular: 'Public Type', plural: 'Public Types' },
    definition: 'A type that callers of an API or SDK see in its contract.',
    agentDefinition:
      'Created from source by a contract adapter for exported types that appear in a request, response or method signature. Internal types are not entities.',
    notToBeConfusedWith: ['Data Model'],
  },
  error: {
    label: { singular: 'Error Code', plural: 'Error Codes' },
    definition: 'One error code a caller can receive, with its meaning.',
    agentDefinition:
      'Created from source by a contract adapter from the error catalog, keyed like its error page. Relate endpoints and methods that return it with raises.',
    notToBeConfusedWith: ['Business Rule'],
  },
} satisfies Record<SoftwareEntityKind, SoftwareKindDefinition>

export const SOFTWARE_KIND_FAMILIES = [
  'product',
  'architecture',
  'runtime',
  'contracts',
  'behaviour',
] as const
export type SoftwareKindFamily = (typeof SOFTWARE_KIND_FAMILIES)[number]

const KIND_FAMILY = {
  application: 'product',
  area: 'product',
  feature: 'product',
  'ui-surface': 'product',
  subsystem: 'architecture',
  module: 'architecture',
  component: 'architecture',
  service: 'runtime',
  worker: 'runtime',
  'api-resource': 'contracts',
  'data-model': 'contracts',
  integration: 'contracts',
  package: 'contracts',
  workflow: 'behaviour',
  'business-rule': 'behaviour',
  system: 'product',
  capability: 'product',
  setting: 'behaviour',
  lifecycle: 'behaviour',
  'api-endpoint': 'contracts',
  sdk: 'contracts',
  'sdk-resource': 'contracts',
  'sdk-method': 'contracts',
  type: 'contracts',
  error: 'contracts',
} satisfies Record<SoftwareEntityKind, SoftwareKindFamily>

export function softwareKindFamily(
  kind: SoftwareEntityKind
): SoftwareKindFamily {
  return KIND_FAMILY[kind]
}

export const softwareFamilyVocabulary = {
  product: { label: 'Product', question: 'What can someone do?' },
  architecture: {
    label: 'Architecture',
    question: 'What owns rules, data and code?',
  },
  runtime: { label: 'Runtime', question: 'What runs?' },
  contracts: { label: 'Contracts', question: 'What is promised to others?' },
  behaviour: {
    label: 'Behaviour',
    question: 'What happens, and by which rules?',
  },
} satisfies Record<SoftwareKindFamily, { label: string; question: string }>

export const softwareRelationVocabulary = {
  'depends-on': {
    definition:
      'A cannot work without B. Use when no more specific relation fits.',
  },
  uses: { definition: 'A imports or calls B inside the same process.' },
  calls: {
    definition: 'A calls B across a runtime boundary, such as HTTP or a queue.',
  },
  exposes: {
    definition:
      'A publishes B as an interface others may rely on, such as a Service and its API Resources.',
  },
  consumes: {
    definition:
      'A is a client of an interface that B publishes, such as a Package and the Service it calls.',
  },
  'owns-data': { definition: 'A is the only writer of the Data Model B.' },
  'reads-from': {
    definition: 'A reads the Data Model B, which it does not own.',
  },
  'writes-to': {
    definition: 'A writes the Data Model B, which it does not own.',
  },
  'integrates-with': {
    definition: 'A exchanges data with the External Integration B.',
  },
  related: {
    definition:
      'A and B are connected in a way no other relation describes. Add a note that says how.',
  },
  contains: { definition: 'B is a part of A.' },
  implements: { definition: 'A is the code or module that makes B true.' },
  configures: { definition: 'A is the Setting that changes how B behaves.' },
  authorizes: { definition: 'A decides who may use or change B.' },
  triggers: { definition: 'A starts B when it happens.' },
  handles: { definition: 'A receives and acts on B, such as an event or request.' },
  verifies: { definition: 'A proves B, such as a test for a rule.' },
  documents: { definition: 'A explains B for readers.' },
  replaces: { definition: 'A takes over from B, which is retired.' },
  raises: {
    definition:
      'The API Endpoint or SDK Method A can return the Error Code B.',
  },
  'uses-type': {
    definition:
      'The API Endpoint or SDK Method A takes or returns the Public Type B.',
  },
} satisfies Record<SoftwareRelationType, { definition: string }>

export const SOFTWARE_WORD_TRANSLATIONS: readonly {
  word: string
  means: string
  use: string
}[] = [
  {
    word: 'System',
    means: 'The whole product, or one part of it',
    use: 'Application, or Subsystem',
  },
  {
    word: 'Process',
    means:
      'A sequence the software runs; or a sequence people follow to deliver',
    use: 'Workflow (software); Run and Step (work)',
  },
  {
    word: 'Algorithm, engine, pipeline',
    means: 'A part with its own rules and data that features rely on',
    use: 'Subsystem that owns it, plus one Workflow for its steps and one Business Rule per formula',
  },
  { word: 'Milestone', means: 'A result with a date', use: 'Goal' },
  {
    word: 'Product, app',
    means: 'Something people use under one name',
    use: 'Application',
  },
  {
    word: 'Module',
    means: 'Four different things, see below',
    use: 'Code Module, or Product Area',
  },
  {
    word: 'Scope',
    means: 'Three different things, see below',
    use: 'never the bare word',
  },
  {
    word: 'Feature',
    means: 'A lasting capability; or a type of Issue',
    use: 'Software Feature; Feature Issue',
  },
  {
    word: 'Platform',
    means: 'The shared services under several products',
    use: 'the Services and Packages themselves',
  },
  {
    word: 'Capability SDK, product SDK',
    means: 'A typed client of one service; a typed client of one product host',
    use: 'Package, with a `consumes` relation to that Service or Application',
  },
  {
    word: 'Report',
    means:
      'An account of what an Execution did; or a table of business numbers',
    use: 'Report (work); Analytics Report (page kind)',
  },
]

export function softwareKindLabel(
  kind: SoftwareEntityKind,
  plural = false
): string {
  return plural
    ? softwareVocabulary[kind].label.plural
    : softwareVocabulary[kind].label.singular
}

export function softwareVocabularyBlock(): string {
  const entries = SOFTWARE_ENTITY_KINDS.map((kind) => {
    const entry = softwareVocabulary[kind]
    return `- **${entry.label.singular}:** ${entry.definition} ${entry.agentDefinition}`
  })
  const relations = SOFTWARE_RELATION_TYPES.map(
    (type) => `- **${type}:** ${softwareRelationVocabulary[type].definition}`
  )
  return [
    `## Progressive software understanding

Software Entities describe what the application is. Goals describe observable results pursued through related Issues; Issues describe coherent changes; Plans describe intended work; Runs are implementation attempts; Steps divide Runs; Executions record agent participation; Reports record what Executions did; Verification records evidence; Cycles describe when work is scheduled.

Break software down with five questions. What can someone do: Application, Product Area, Software Feature, UI Surface. What owns rules, data and code: Subsystem, Code Module, Component. What runs: Service, Worker or Job. What is promised to others: API Resource, Data Model, External Integration, Package. What happens, and by which rules: Workflow, Business Rule. Why it is this way is a Decision linked to the entity it governs.`,
    entries.join('\n'),
    ['Relations between entities, read from A to B', ...relations].join('\n'),
    `Rules
1. Interpret the software as it exists. Do not impose a preferred architecture.
2. Search existing Software Entities before creating one and reuse the same durable concept.
3. Create entities for durable product or architectural concepts, not every file, folder, class, component, Issue, Goal, or implementation task.
4. Use behavior and multiple sources of evidence. Folder names alone do not prove an architectural boundary.
5. Create the smallest useful stub for a new durable concept. Enrich it only with reliable evidence discovered during relevant work.
6. Do not scan unrelated repository areas during ordinary implementation. A whole-application baseline is separate explicit work.
7. Keep uncertainty explicit. Inferred knowledge is never confirmed without verification.
8. Qualify Software Feature when a Feature Issue could be confused with the durable application capability.
9. Reconcile only the durable entities, relationships, source bindings, and documentation changed by the work.
10. Explain clearly for people and preserve exact technical truth for engineers.
11. A Project, Goal, Issue or Plan is work and is never a Software Entity. Link work to the entities it changes.
12. Module means Code Module. A product module declared in a catalog is a Product Area.
13. Software that several Applications use is documented once, where it is owned. Relate to it; do not copy it.`,
  ].join('\n\n')
}

export function generateSoftwareVocabularyDocument(): string {
  const families = SOFTWARE_KIND_FAMILIES.map((family) => {
    const kinds = SOFTWARE_ENTITY_KINDS.filter(
      (kind) => softwareKindFamily(kind) === family
    )
      .map((kind) => softwareVocabulary[kind].label.singular)
      .join(', ')
    const { label, question } = softwareFamilyVocabulary[family]
    return `| ${label} | ${question} | ${kinds} |`
  })
  const kinds = SOFTWARE_ENTITY_KINDS.map((kind) => {
    const entry = softwareVocabulary[kind]
    return `| ${entry.label.singular} | \`${kind}\` | ${entry.definition} | ${entry.notToBeConfusedWith.join(', ')} |`
  })
  const relations = SOFTWARE_RELATION_TYPES.map(
    (type) => `| \`${type}\` | ${softwareRelationVocabulary[type].definition} |`
  )
  const words = SOFTWARE_WORD_TRANSLATIONS.map(
    (row) => `| ${row.word} | ${row.means} | ${row.use} |`
  )
  return [
    '## Families',
    '',
    '| Family | Question | Kinds |',
    '| --- | --- | --- |',
    ...families,
    '',
    '## Kinds',
    '',
    '| Kind | Key | Definition | Not to be confused with |',
    '| --- | --- | --- | --- |',
    ...kinds,
    '',
    '## Relations',
    '',
    '| Relation | Definition |',
    '| --- | --- |',
    ...relations,
    '',
    '## Words that are not terms',
    '',
    '| Word | What it means here | Use instead |',
    '| --- | --- | --- |',
    ...words,
  ].join('\n')
}
