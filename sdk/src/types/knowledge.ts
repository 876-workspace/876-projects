import { z } from 'zod'
import { createListSchema } from '../list-schema.js'

/**
 * Contracts for agreed behaviour: statements, examples, settings, lifecycles,
 * behaviour changes, glossary terms and knowledge sources. Every list below is
 * the one place its values are written; the database CHECK constraints in
 * migration 20261124120000_knowledge_data_model carry the same lists.
 */

export const STATEMENT_KINDS = [
  'rule',
  'invariant',
  'default',
  'permission',
  'failure',
  'limitation',
  'risk',
  'criterion',
  'unknown',
] as const
export const STATEMENT_SCOPES = [
  'platform',
  'organization',
  'user',
  'customer',
  'record',
] as const
/** What people agreed. Only a person sets `agreed` or `rejected`. */
export const STATEMENT_INTENTS = [
  'undecided',
  'proposed',
  'agreed',
  'rejected',
  'retired',
] as const
/** What the code does, as observed. An agent may set it. */
export const STATEMENT_OBSERVATIONS = [
  'unknown',
  'matches',
  'differs',
  'absent',
] as const
export const KNOWLEDGE_RISKS = ['low', 'medium', 'high', 'critical'] as const
export const SETTING_VALUE_TYPES = [
  'boolean',
  'string',
  'number',
  'integer',
  'enum',
  'json',
  'duration',
  'money',
] as const
export const SETTING_EFFECTS = ['none', 'new-only', 'all'] as const
export const BEHAVIOUR_CATEGORIES = [
  'added',
  'changed',
  'fixed',
  'removed',
] as const
export const GLOSSARY_STATUSES = ['proposed', 'agreed', 'retired'] as const
export const GLOSSARY_SOURCES = ['manual', 'git'] as const
export const KNOWLEDGE_SOURCE_KINDS = ['adr', 'glossary', 'glossary-map'] as const
export const KNOWLEDGE_SOURCE_STATES = [
  'current',
  'changed',
  'missing',
  'conflict',
] as const

export const statementKindSchema = z.enum(STATEMENT_KINDS)
export const statementScopeSchema = z.enum(STATEMENT_SCOPES)
export const statementIntentSchema = z.enum(STATEMENT_INTENTS)
export const statementObservedSchema = z.enum(STATEMENT_OBSERVATIONS)
export const knowledgeRiskSchema = z.enum(KNOWLEDGE_RISKS)
export const settingValueTypeSchema = z.enum(SETTING_VALUE_TYPES)
export const settingEffectSchema = z.enum(SETTING_EFFECTS)
export const behaviourCategorySchema = z.enum(BEHAVIOUR_CATEGORIES)
export const glossaryStatusSchema = z.enum(GLOSSARY_STATUSES)
export const glossarySourceSchema = z.enum(GLOSSARY_SOURCES)
export const knowledgeSourceKindSchema = z.enum(KNOWLEDGE_SOURCE_KINDS)
export const knowledgeSourceStateSchema = z.enum(KNOWLEDGE_SOURCE_STATES)

const ref = z.string().trim().min(1).max(200)
const text = (max: number) => z.string().trim().min(1).max(max)
const optionalText = (max: number) => z.string().trim().max(max).nullable()
const key = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(/^[a-z0-9]+(?:[-._][a-z0-9]+)*$/, {
    message: 'A key uses lowercase letters, digits and - . _ only.',
  })
const jsonValue = z.unknown()

// -- Statements -------------------------------------------------------------

/** The four facts of a statement. `verified` is derived and never stored. */
export const statementFactsSchema = z.object({
  agreed: statementIntentSchema,
  observed: statementObservedSchema,
  verified: z.boolean(),
  reviewed: z.boolean(),
})

export const softwareStatementSchema = z.object({
  object: z.literal('projects.software-statement'),
  id: z.string(),
  projectId: z.string(),
  entityId: z.string(),
  key: z.string(),
  kind: statementKindSchema,
  title: z.string(),
  statement: z.string(),
  why: z.string().nullable(),
  scope: statementScopeSchema,
  intent: statementIntentSchema,
  observed: statementObservedSchema,
  observedText: z.string().nullable(),
  observedCommit: z.string().nullable(),
  risk: knowledgeRiskSchema,
  question: z.string().nullable(),
  recommendedAnswer: z.string().nullable(),
  answeredByUserId: z.string().nullable(),
  answeredAt: z.number().nullable(),
  reviewedByUserId: z.string().nullable(),
  reviewedAt: z.number().nullable(),
  decisionId: z.string().nullable(),
  issueId: z.string().nullable(),
  revision: z.number().int(),
  facts: statementFactsSchema,
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type SoftwareStatement = z.infer<typeof softwareStatementSchema>
export const softwareStatementListSchema = createListSchema(
  softwareStatementSchema
)

export const softwareStatementInputSchema = z.strictObject({
  entity: ref,
  key: key.optional(),
  kind: statementKindSchema,
  title: text(300),
  statement: text(8000),
  why: optionalText(4000).optional(),
  scope: statementScopeSchema.optional(),
  /** `agreed` and `rejected` are refused unless a signed-in person writes. */
  intent: statementIntentSchema.optional(),
  observed: statementObservedSchema.optional(),
  observedText: optionalText(4000).optional(),
  observedCommit: optionalText(80).optional(),
  risk: knowledgeRiskSchema.optional(),
  /** A question to the owner; it needs `recommendedAnswer`. */
  question: optionalText(2000).optional(),
  recommendedAnswer: optionalText(4000).optional(),
  decisionId: ref.nullable().optional(),
  /** Required when `observed` is `differs`. */
  issueId: ref.nullable().optional(),
})
export type SoftwareStatementInput = z.infer<
  typeof softwareStatementInputSchema
>

export const softwareStatementPatchSchema = softwareStatementInputSchema
  .omit({ entity: true, key: true })
  .partial()
  .extend({
    expectedRevision: z.number().int().positive(),
    /** A person marks the statement read and correct. */
    reviewed: z.boolean().optional(),
    note: optionalText(500).optional(),
  })
export type SoftwareStatementPatch = z.infer<
  typeof softwareStatementPatchSchema
>

export const statementRevisionSchema = z.object({
  id: z.string(),
  statementId: z.string(),
  revision: z.number().int(),
  content: z.record(z.string(), z.unknown()),
  note: z.string().nullable(),
  createdByUserId: z.string().nullable(),
  createdByExecutionId: z.string().nullable(),
  createdAt: z.number(),
})

// -- Examples ---------------------------------------------------------------

export const softwareExampleSchema = z.object({
  object: z.literal('projects.software-example'),
  id: z.string(),
  projectId: z.string(),
  entityId: z.string(),
  statementId: z.string().nullable(),
  title: z.string(),
  given: z.string(),
  when: z.string(),
  then: z.string(),
  input: jsonValue.nullable(),
  expected: jsonValue.nullable(),
  confirmedByUserId: z.string().nullable(),
  confirmedAt: z.number().nullable(),
  revision: z.number().int(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type SoftwareExample = z.infer<typeof softwareExampleSchema>
export const softwareExampleListSchema = createListSchema(softwareExampleSchema)

export const softwareExampleInputSchema = z.strictObject({
  entity: ref,
  statement: ref.nullable().optional(),
  title: text(300),
  given: text(4000),
  when: text(4000),
  then: text(4000),
  input: jsonValue.nullable().optional(),
  expected: jsonValue.nullable().optional(),
})
export type SoftwareExampleInput = z.infer<typeof softwareExampleInputSchema>
export const softwareExamplePatchSchema = softwareExampleInputSchema
  .omit({ entity: true })
  .partial()
  .extend({
    expectedRevision: z.number().int().positive(),
    /** A person confirms the example. */
    confirmed: z.boolean().optional(),
  })
export type SoftwareExamplePatch = z.infer<typeof softwareExamplePatchSchema>

// -- Settings ---------------------------------------------------------------

export const softwareSettingSchema = z.object({
  object: z.literal('projects.software-setting'),
  id: z.string(),
  projectId: z.string(),
  entityId: z.string(),
  scope: statementScopeSchema,
  valueType: settingValueTypeSchema,
  defaultValue: jsonValue.nullable(),
  allowedValues: jsonValue.nullable(),
  owningService: z.string().nullable(),
  storageLocation: z.string().nullable(),
  precedence: z.array(z.string()),
  readPermission: z.string().nullable(),
  changePermission: z.string().nullable(),
  effectOnExisting: settingEffectSchema,
  revision: z.number().int(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type SoftwareSetting = z.infer<typeof softwareSettingSchema>
export const softwareSettingListSchema = createListSchema(softwareSettingSchema)

/** A definition only. A customer's value never belongs here. */
export const softwareSettingInputSchema = z.strictObject({
  entity: ref,
  scope: statementScopeSchema.optional(),
  valueType: settingValueTypeSchema,
  defaultValue: jsonValue.nullable().optional(),
  allowedValues: z.array(jsonValue).max(200).nullable().optional(),
  owningService: optionalText(200).optional(),
  storageLocation: optionalText(500).optional(),
  precedence: z.array(text(100)).max(10).optional(),
  readPermission: optionalText(200).optional(),
  changePermission: optionalText(200).optional(),
  effectOnExisting: settingEffectSchema.optional(),
  expectedRevision: z.number().int().positive().optional(),
})
export type SoftwareSettingInput = z.infer<typeof softwareSettingInputSchema>

// -- Lifecycles -------------------------------------------------------------

export const lifecycleStateSchema = z.object({
  id: z.string(),
  key: z.string(),
  label: z.string(),
  meaning: z.string(),
  terminal: z.boolean(),
  derived: z.boolean(),
  position: z.number().int(),
})
export const lifecycleTransitionSchema = z.object({
  id: z.string(),
  from: z.string(),
  to: z.string(),
  trigger: z.string(),
  guard: z.string().nullable(),
  permission: z.string().nullable(),
  effects: z.array(z.string()),
  allowed: z.boolean(),
})
export const lifecycleDefinitionSchema = z.object({
  object: z.literal('projects.lifecycle-definition'),
  projectId: z.string(),
  entityId: z.string(),
  states: z.array(lifecycleStateSchema),
  transitions: z.array(lifecycleTransitionSchema),
  updatedAt: z.number(),
})
export type LifecycleDefinition = z.infer<typeof lifecycleDefinitionSchema>
export const lifecycleDefinitionListSchema = createListSchema(
  lifecycleDefinitionSchema
)

/** The whole definition replaces the earlier one, so a state and its transitions never disagree. */
export const lifecycleDefinitionInputSchema = z.strictObject({
  entity: ref,
  states: z
    .array(
      z.strictObject({
        key,
        label: text(120),
        meaning: text(2000),
        terminal: z.boolean().optional(),
        derived: z.boolean().optional(),
      })
    )
    .min(1)
    .max(60),
  transitions: z
    .array(
      z.strictObject({
        from: key,
        to: key,
        trigger: text(300),
        guard: optionalText(1000).optional(),
        permission: optionalText(200).optional(),
        effects: z.array(text(300)).max(20).optional(),
        allowed: z.boolean().optional(),
      })
    )
    .max(300)
    .optional(),
})
export type LifecycleDefinitionInput = z.infer<
  typeof lifecycleDefinitionInputSchema
>

// -- Behaviour changes ------------------------------------------------------

export const behaviourChangeSchema = z.object({
  object: z.literal('projects.behaviour-change'),
  id: z.string(),
  projectId: z.string(),
  entityId: z.string().nullable(),
  statementId: z.string().nullable(),
  category: behaviourCategorySchema,
  summary: z.string(),
  before: z.string().nullable(),
  after: z.string().nullable(),
  risk: knowledgeRiskSchema,
  pullRequest: z.string().nullable(),
  commit: z.string().nullable(),
  issueId: z.string().nullable(),
  needsReview: z.boolean(),
  reviewedByUserId: z.string().nullable(),
  reviewedAt: z.number().nullable(),
  surprised: z.boolean(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type BehaviourChange = z.infer<typeof behaviourChangeSchema>
export const behaviourChangeListSchema = createListSchema(behaviourChangeSchema)

export const behaviourChangeInputSchema = z.strictObject({
  entity: ref.nullable().optional(),
  statement: ref.nullable().optional(),
  category: behaviourCategorySchema,
  summary: text(1000),
  before: optionalText(2000).optional(),
  after: optionalText(2000).optional(),
  risk: knowledgeRiskSchema.optional(),
  pullRequest: optionalText(300).optional(),
  commit: optionalText(80).optional(),
  issueId: ref.nullable().optional(),
  needsReview: z.boolean().optional(),
})
export type BehaviourChangeInput = z.infer<typeof behaviourChangeInputSchema>
export const behaviourChangePatchSchema = behaviourChangeInputSchema
  .partial()
  .extend({
    /** A person marks the change reviewed, and whether it surprised them. */
    reviewed: z.boolean().optional(),
    surprised: z.boolean().optional(),
  })
export type BehaviourChangePatch = z.infer<typeof behaviourChangePatchSchema>

// -- Glossary ---------------------------------------------------------------

export const glossaryTermSchema = z.object({
  object: z.literal('projects.glossary-term'),
  id: z.string(),
  projectId: z.string().nullable(),
  context: z.string(),
  term: z.string(),
  definition: z.string(),
  avoid: z.array(z.string()),
  status: glossaryStatusSchema,
  source: glossarySourceSchema,
  knowledgeSourceId: z.string().nullable(),
  revision: z.number().int(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type GlossaryTerm = z.infer<typeof glossaryTermSchema>
export const glossaryTermListSchema = createListSchema(glossaryTermSchema)

export const glossaryTermInputSchema = z.strictObject({
  /** A project ID or key; omit for a term shared by the organization. */
  project: ref.nullable().optional(),
  context: z.string().trim().max(200).optional(),
  term: text(200),
  definition: text(2000),
  avoid: z.array(text(200)).max(20).optional(),
  status: glossaryStatusSchema.optional(),
})
export type GlossaryTermInput = z.infer<typeof glossaryTermInputSchema>
export const glossaryTermPatchSchema = glossaryTermInputSchema
  .omit({ project: true, context: true })
  .partial()
  .extend({
    expectedRevision: z.number().int().positive(),
    note: optionalText(500).optional(),
  })
export type GlossaryTermPatch = z.infer<typeof glossaryTermPatchSchema>

// -- Knowledge sources ------------------------------------------------------

export const knowledgeSourceSchema = z.object({
  object: z.literal('projects.knowledge-source'),
  id: z.string(),
  repositoryId: z.string(),
  path: z.string(),
  kind: knowledgeSourceKindSchema,
  recordType: z.string().nullable(),
  recordId: z.string().nullable(),
  contentHash: z.string(),
  commit: z.string().nullable(),
  state: knowledgeSourceStateSchema,
  lastSeenAt: z.number(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type KnowledgeSource = z.infer<typeof knowledgeSourceSchema>
export const knowledgeSourceListSchema = createListSchema(knowledgeSourceSchema)

export const knowledgeSourceInputSchema = z.strictObject({
  repositoryId: ref,
  path: text(1024),
  kind: knowledgeSourceKindSchema,
  recordType: optionalText(60).optional(),
  recordId: optionalText(200).optional(),
  contentHash: text(200),
  commit: optionalText(80).optional(),
  state: knowledgeSourceStateSchema.optional(),
})
export type KnowledgeSourceInput = z.infer<typeof knowledgeSourceInputSchema>

// -- The derived read model -------------------------------------------------

export const entityUnderstandingSchema = z.object({
  object: z.literal('projects.entity-understanding'),
  entityId: z.string(),
  statements: z.array(softwareStatementSchema),
  examples: z.array(softwareExampleSchema),
  setting: softwareSettingSchema.nullable(),
  lifecycle: lifecycleDefinitionSchema.nullable(),
  relations: z.array(
    z.object({
      id: z.string(),
      type: z.string(),
      confidence: z.string(),
      direction: z.enum(['out', 'in']),
      entityId: z.string(),
      entityKey: z.string(),
      entityName: z.string(),
    })
  ),
  decisions: z.array(
    z.object({
      id: z.string(),
      displayId: z.string().nullable(),
      title: z.string(),
      status: z.string(),
    })
  ),
  issues: z.array(
    z.object({ id: z.string(), identifier: z.string(), title: z.string() })
  ),
  pages: z.array(
    z.object({ id: z.string(), title: z.string(), unitKey: z.string().nullable() })
  ),
  changes: z.array(behaviourChangeSchema),
  /** "8 of 11 rules have a test": counted from the statements, never stored. */
  coverage: z.object({
    statements: z.number().int(),
    agreed: z.number().int(),
    verified: z.number().int(),
    reviewed: z.number().int(),
    differs: z.number().int(),
    undecided: z.number().int(),
  }),
  truncated: z.boolean(),
})
export type EntityUnderstanding = z.infer<typeof entityUnderstandingSchema>
