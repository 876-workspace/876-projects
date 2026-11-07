import {
  SOFTWARE_ENTITY_KINDS,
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
      'Use for an independently identifiable application, not an arbitrary repository or folder.',
    notToBeConfusedWith: ['Project'],
  },
  area: {
    label: { singular: 'Product Area', plural: 'Product Areas' },
    definition: 'A human-facing grouping of related application capabilities.',
    agentDefinition:
      'Use when product behavior and navigation provide evidence for a coherent grouping; folder names alone are insufficient.',
    notToBeConfusedWith: ['Domain', 'Subsystem'],
  },
  subsystem: {
    label: { singular: 'Subsystem', plural: 'Subsystems' },
    definition:
      'A cohesive architectural responsibility with meaningful boundaries.',
    agentDefinition:
      'Require evidence of owned rules or data and stable interfaces or dependencies.',
    notToBeConfusedWith: ['Product Area', 'Module'],
  },
  feature: {
    label: { singular: 'Software Feature', plural: 'Software Features' },
    definition:
      'A durable capability the application provides to its users or systems.',
    agentDefinition:
      'A Software Feature describes lasting application capability. It is not a Feature Issue or an implementation task.',
    notToBeConfusedWith: ['Feature Issue'],
  },
  module: {
    label: { singular: 'Module', plural: 'Modules' },
    definition:
      'A stable code boundary with a coherent responsibility and imports or exports.',
    agentDefinition:
      'Use for a meaningful code organization boundary, not every source file.',
    notToBeConfusedWith: ['Subsystem', 'Component'],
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
      'Use for an independently operated runtime unit; an in-process helper is not a Service.',
    notToBeConfusedWith: ['Module'],
  },
  'api-resource': {
    label: { singular: 'API Resource', plural: 'API Resources' },
    definition: 'A stable resource exposed through a software interface.',
    agentDefinition:
      'Preserve exact operations, schemas, errors, versions, owners, and consumers in technical reference.',
    notToBeConfusedWith: ['Service'],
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
      'Document states, transitions, guards, side effects, and failure paths when evidence exists.',
    notToBeConfusedWith: ['Run Step'],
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
      'Document purpose, authentication, data crossing the boundary, failure behavior, and ownership from evidence.',
    notToBeConfusedWith: ['Service'],
  },
  package: {
    label: { singular: 'Package', plural: 'Packages' },
    definition:
      'A reusable library or SDK that other applications import, with its own public surface.',
    agentDefinition:
      'Use for a package other code imports through its exports, such as an SDK or shared UI kit. Document its public surface as sdk-resource and sdk-method pages. A folder that only one application imports internally is a Module.',
    notToBeConfusedWith: ['Module', 'Application', 'Service'],
  },
} satisfies Record<SoftwareEntityKind, SoftwareKindDefinition>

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
    const definition = softwareVocabulary[kind]
    return `- **${definition.label.singular}:** ${definition.definition} ${definition.agentDefinition}`
  })

  return `## Progressive software understanding

Software Entities describe what the application is. Goals describe observable results pursued through related Issues; Issues describe coherent changes; Plans describe intended work; Runs are implementation attempts; Steps divide Runs; Executions record agent participation; Reports record what Executions did; Verification records evidence; Cycles describe when work is scheduled.

${entries.join('\n')}

Rules
1. Interpret the software as it exists. Do not impose a preferred architecture.
2. Search existing Software Entities before creating one and reuse the same durable concept.
3. Create entities for durable product or architectural concepts, not every file, folder, class, component, Issue, Goal, or implementation task.
4. Use behavior and multiple sources of evidence. Folder names alone do not prove an architectural boundary.
5. Create the smallest useful stub for a new durable concept. Enrich it only with reliable evidence discovered during relevant work.
6. Do not scan unrelated repository areas during ordinary implementation. A whole-application baseline is separate explicit work.
7. Keep uncertainty explicit. Inferred knowledge is never confirmed without verification.
8. Qualify Software Feature when a Feature Issue could be confused with the durable application capability.
9. Reconcile only the durable entities, relationships, source bindings, and documentation changed by the work.
10. Explain clearly for people and preserve exact technical truth for engineers.`
}
