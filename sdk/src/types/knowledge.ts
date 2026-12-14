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
export type KnowledgeRisk = z.infer<typeof knowledgeRiskSchema>
export const settingValueTypeSchema = z.enum(SETTING_VALUE_TYPES)
export const settingEffectSchema = z.enum(SETTING_EFFECTS)
export const behaviourCategorySchema = z.enum(BEHAVIOUR_CATEGORIES)
export type BehaviourCategory = z.infer<typeof behaviourCategorySchema>
export const glossaryStatusSchema = z.enum(GLOSSARY_STATUSES)
export const glossarySourceSchema = z.enum(GLOSSARY_SOURCES)
export const knowledgeSourceKindSchema = z.enum(KNOWLEDGE_SOURCE_KINDS)
export type KnowledgeSourceKind = z.infer<typeof knowledgeSourceKindSchema>
export const knowledgeSourceStateSchema = z.enum(KNOWLEDGE_SOURCE_STATES)
export type KnowledgeSourceState = z.infer<typeof knowledgeSourceStateSchema>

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
  entity: ref.describe('Software Entity ID, key or slug.'),
  key: key
    .optional()
    .describe('Stable statement key within the entity; generated if omitted.'),
  kind: statementKindSchema.describe('Statement category.'),
  title: text(300).describe('Short plain-language summary of the statement.'),
  statement: text(8000).describe('Full statement text.'),
  why: optionalText(4000)
    .optional()
    .describe('Rationale or background explaining why the statement exists.'),
  scope: statementScopeSchema
    .optional()
    .describe('Level at which this behaviour applies.'),
  /** `agreed` and `rejected` are refused unless a signed-in person writes. */
  intent: statementIntentSchema
    .optional()
    .describe(
      'Decision intent; only a signed-in person may set agreed or rejected.'
    ),
  observed: statementObservedSchema
    .optional()
    .describe('Whether observed code behaviour matches this statement.'),
  observedText: optionalText(4000)
    .optional()
    .describe('Plain-language note describing what the code currently does.'),
  observedCommit: optionalText(80)
    .optional()
    .describe('Git commit SHA where the behaviour was observed.'),
  risk: knowledgeRiskSchema
    .optional()
    .describe('Risk level if this behaviour breaks or drifts.'),
  /** A question to the owner; it needs `recommendedAnswer`. */
  question: optionalText(2000)
    .optional()
    .describe('Open question for the owner; requires recommendedAnswer.'),
  recommendedAnswer: optionalText(4000)
    .optional()
    .describe('Recommended answer paired with an open question.'),
  decisionId: ref
    .nullable()
    .optional()
    .describe('Linked Decision ID that settled this statement.'),
  /** Required when `observed` is `differs`. */
  issueId: ref
    .nullable()
    .optional()
    .describe('Linked Issue ID; required when observed is differs.'),
})
export type SoftwareStatementInput = z.infer<
  typeof softwareStatementInputSchema
>

export const softwareStatementPatchSchema = softwareStatementInputSchema
  .omit({ entity: true, key: true })
  .partial()
  .extend({
    expectedRevision: z
      .number()
      .int()
      .positive()
      .describe('Current statement revision for optimistic concurrency.'),
    /** A person marks the statement read and correct. */
    reviewed: z
      .boolean()
      .optional()
      .describe('Mark the statement reviewed (signed-in person only).'),
    note: optionalText(500)
      .optional()
      .describe('Short revision note explaining the update.'),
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
  entity: ref.describe('Software Entity ID, key or slug.'),
  statement: ref
    .nullable()
    .optional()
    .describe('Optional Statement ID illustrated by this example.'),
  title: text(300).describe('Short title naming the scenario.'),
  given: text(4000).describe('Starting context or preconditions (Given).'),
  when: text(4000).describe('Action or trigger under test (When).'),
  then: text(4000).describe('Expected observable outcome (Then).'),
  input: jsonValue
    .nullable()
    .optional()
    .describe('Optional structured input payload for the example.'),
  expected: jsonValue
    .nullable()
    .optional()
    .describe('Optional structured expected output for the example.'),
})
export type SoftwareExampleInput = z.infer<typeof softwareExampleInputSchema>
export const softwareExamplePatchSchema = softwareExampleInputSchema
  .omit({ entity: true })
  .partial()
  .extend({
    expectedRevision: z
      .number()
      .int()
      .positive()
      .describe('Current example revision for optimistic concurrency.'),
    /** A person confirms the example. */
    confirmed: z
      .boolean()
      .optional()
      .describe('Mark the example confirmed (signed-in person only).'),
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
  entity: ref.describe('Software Entity ID, key or slug of kind setting.'),
  scope: statementScopeSchema
    .optional()
    .describe('Scope at which the setting applies.'),
  valueType: settingValueTypeSchema.describe('Data type of the setting value.'),
  defaultValue: jsonValue
    .nullable()
    .optional()
    .describe('Default value when the setting is not configured.'),
  allowedValues: z
    .array(jsonValue)
    .max(200)
    .nullable()
    .optional()
    .describe('Allowed discrete values when constrained.'),
  owningService: optionalText(200)
    .optional()
    .describe('Service that owns and validates this setting.'),
  storageLocation: optionalText(500)
    .optional()
    .describe('Table, column or config location storing the setting.'),
  precedence: z
    .array(text(100))
    .max(10)
    .optional()
    .describe('Override precedence order from highest to lowest.'),
  readPermission: optionalText(200)
    .optional()
    .describe('Permission required to read the setting.'),
  changePermission: optionalText(200)
    .optional()
    .describe('Permission required to modify the setting.'),
  effectOnExisting: settingEffectSchema
    .optional()
    .describe('How changing the setting affects existing records.'),
  expectedRevision: z
    .number()
    .int()
    .positive()
    .optional()
    .describe('Expected setting revision for optimistic concurrency.'),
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
  entity: ref.describe('Software Entity ID, key or slug of kind lifecycle.'),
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
    .max(60)
    .describe('Complete ordered list of states in this lifecycle.'),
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
    .optional()
    .describe('Allowed or disallowed state transitions between lifecycle states.'),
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
  entity: ref
    .nullable()
    .optional()
    .describe('Optional Software Entity ID, key or slug affected by the change.'),
  statement: ref
    .nullable()
    .optional()
    .describe('Optional Statement ID affected by the change.'),
  category: behaviourCategorySchema.describe('Type of behaviour change.'),
  summary: text(1000).describe('Plain-language summary of what changed.'),
  before: optionalText(2000)
    .optional()
    .describe('How the software behaved before the change.'),
  after: optionalText(2000)
    .optional()
    .describe('How the software behaves after the change.'),
  risk: knowledgeRiskSchema
    .optional()
    .describe('Risk level associated with this change.'),
  pullRequest: optionalText(300)
    .optional()
    .describe('Pull request URL or reference introducing the change.'),
  commit: optionalText(80)
    .optional()
    .describe('Git commit SHA introducing the change.'),
  issueId: ref
    .nullable()
    .optional()
    .describe('Linked Issue ID tracking this change.'),
  needsReview: z
    .boolean()
    .optional()
    .describe('Whether the change belongs in the daily review queue.'),
})
export type BehaviourChangeInput = z.infer<typeof behaviourChangeInputSchema>
export const behaviourChangePatchSchema = behaviourChangeInputSchema
  .partial()
  .extend({
    /** A person marks the change reviewed, and whether it surprised them. */
    reviewed: z
      .boolean()
      .optional()
      .describe('Mark the change reviewed (signed-in person only).'),
    surprised: z
      .boolean()
      .optional()
      .describe(
        'Flag that this behaviour change was unexpected (signed-in person only).'
      ),
  })
export type BehaviourChangePatch = z.infer<typeof behaviourChangePatchSchema>

export const behaviourChangeSurpriseInputSchema = z.strictObject({
  title: text(300)
    .optional()
    .describe('Optional Issue title; defaults to a plain summary of the change.'),
  note: optionalText(4000)
    .optional()
    .describe('Optional explanation of why this change was unexpected.'),
})
export type BehaviourChangeSurpriseInput = z.infer<
  typeof behaviourChangeSurpriseInputSchema
>

export const behaviourChangeSurpriseResultSchema = z.object({
  object: z.literal('projects.behaviour-change-surprise'),
  change: behaviourChangeSchema,
  issue: z.object({
    id: z.string(),
    identifier: z.string(),
    title: z.string(),
  }),
  statement: softwareStatementSchema.nullable(),
})
export type BehaviourChangeSurpriseResult = z.infer<
  typeof behaviourChangeSurpriseResultSchema
>

export const PLANNED_BEHAVIOUR_CHANGE_KINDS = [
  'added',
  'changed',
  'removed',
  'unchanged',
] as const
export const plannedBehaviourChangeKindSchema = z.enum(
  PLANNED_BEHAVIOUR_CHANGE_KINDS
)
export type PlannedBehaviourChangeKind = z.infer<
  typeof plannedBehaviourChangeKindSchema
>

export const plannedBehaviourChangeSchema = z.object({
  kind: plannedBehaviourChangeKindSchema,
  entityRef: z.string().nullable(),
  summary: z.string(),
  recommendedAnswer: z.string().nullable(),
})
export type PlannedBehaviourChange = z.infer<
  typeof plannedBehaviourChangeSchema
>

export const behaviourChangeCheckInputSchema = z.strictObject({
  paths: z.array(text(1024)).max(500).default([]),
  repositoryId: ref.optional(),
  runId: ref.optional(),
  issueId: ref.optional(),
  pullRequest: optionalText(300).optional(),
  reportSummary: optionalText(8000).optional(),
  planMarkdown: z.string().max(100_000).optional(),
  declaredNoBehaviourChange: z.boolean().optional(),
  noBehaviourChangeReason: optionalText(2000).optional(),
})
export type BehaviourChangeCheckInput = z.input<
  typeof behaviourChangeCheckInputSchema
>

export const behaviourChangeDraftSchema = z.object({
  entityId: z.string(),
  entityKey: z.string(),
  entityName: z.string(),
  category: behaviourCategorySchema,
  summary: z.string(),
  before: z.string().nullable(),
  after: z.string().nullable(),
  risk: knowledgeRiskSchema,
  needsReview: z.boolean(),
  alwaysForReviewReasons: z.array(z.string()),
})
export type BehaviourChangeDraft = z.infer<typeof behaviourChangeDraftSchema>

export const unexpectedBehaviourChangeSchema = z.object({
  changeId: z.string(),
  entityId: z.string().nullable(),
  entityKey: z.string().nullable(),
  summary: z.string(),
  category: behaviourCategorySchema,
  reason: z.string(),
})
export type UnexpectedBehaviourChange = z.infer<
  typeof unexpectedBehaviourChangeSchema
>

export const behaviourChangeCheckResultSchema = z.object({
  object: z.literal('projects.behaviour-change-check'),
  status: z.enum([
    'recorded',
    'internal-only',
    'needs-behaviour-change',
    'no-bound-entity',
  ]),
  blocksMerge: z.literal(false),
  message: z.string(),
  noBehaviourChangeReason: z.string().nullable(),
  touchedEntities: z.array(
    z.object({
      id: z.string(),
      key: z.string(),
      name: z.string(),
      agreedRuleCount: z.number().int().nonnegative(),
    })
  ),
  recordedChanges: z.array(behaviourChangeSchema),
  drafts: z.array(behaviourChangeDraftSchema),
  plannedChanges: z.array(plannedBehaviourChangeSchema),
  unexpectedChanges: z.array(unexpectedBehaviourChangeSchema),
})
export type BehaviourChangeCheckResult = z.infer<
  typeof behaviourChangeCheckResultSchema
>

export const behaviourPlanCheckInputSchema = z.strictObject({
  markdown: z.string().max(100_000),
  scopePaths: z.array(text(1024)).max(500).default([]),
  entityRefs: z.array(ref).max(100).optional(),
  createQuestions: z.boolean().optional(),
})
export type BehaviourPlanCheckInput = z.input<
  typeof behaviourPlanCheckInputSchema
>

export const behaviourPlanCheckResultSchema = z.object({
  object: z.literal('projects.behaviour-plan-check'),
  status: z.enum(['ok', 'missing-list', 'no-agreed-rules']),
  blocksMerge: z.literal(false),
  message: z.string(),
  modulesWithAgreedRules: z.array(
    z.object({
      entityId: z.string(),
      entityKey: z.string(),
      entityName: z.string(),
      agreedRuleCount: z.number().int().nonnegative(),
    })
  ),
  plannedChanges: z.array(
    plannedBehaviourChangeSchema.extend({
      entityId: z.string().nullable(),
      entityName: z.string().nullable(),
      risk: knowledgeRiskSchema,
      alwaysForReview: z.boolean(),
      reasons: z.array(z.string()),
      needsOwnerQuestion: z.boolean(),
    })
  ),
  createdQuestions: z.array(softwareStatementSchema),
})
export type BehaviourPlanCheckResult = z.infer<
  typeof behaviourPlanCheckResultSchema
>

export const prTestResultInputSchema = z.strictObject({
  statementId: ref.optional(),
  statementKey: ref.optional(),
  name: text(300).optional(),
  status: z.enum(['passed', 'failed', 'pending', 'skipped']),
})
export type PrTestResultInput = z.infer<typeof prTestResultInputSchema>

export const prBehaviourCheckInputSchema = z.strictObject({
  paths: z.array(text(1024)).max(500),
  repositoryId: ref.optional(),
  runId: ref.optional(),
  issueId: ref.optional(),
  pullRequest: optionalText(300).optional(),
  planMarkdown: z.string().max(100_000).optional(),
  declaredNoBehaviourChange: z.boolean().optional(),
  noBehaviourChangeReason: optionalText(2000).optional(),
  testResults: z.array(prTestResultInputSchema).max(200).optional(),
})
export type PrBehaviourCheckInput = z.input<typeof prBehaviourCheckInputSchema>

export const prAffectedRuleSchema = z.object({
  statementId: z.string(),
  entityId: z.string(),
  entityKey: z.string(),
  entityName: z.string(),
  key: z.string(),
  title: z.string(),
  intent: statementIntentSchema,
  risk: knowledgeRiskSchema,
  verified: z.boolean(),
  testStatus: z.enum(['passed', 'failed', 'untested']),
  blocksMerge: z.boolean(),
  matchedPaths: z.array(z.string()),
})
export type PrAffectedRule = z.infer<typeof prAffectedRuleSchema>

export const prAffectedPageSchema = z.object({
  pageId: z.string(),
  key: z.string(),
  unitKey: z.string().nullable(),
  title: z.string(),
  unitStatus: z.string().nullable(),
  matchedPaths: z.array(z.string()),
})
export type PrAffectedPage = z.infer<typeof prAffectedPageSchema>

export const prBehaviourCheckResultSchema = z.object({
  object: z.literal('projects.pr-behaviour-check'),
  conclusion: z.enum(['report', 'blocked']),
  blocksMerge: z.boolean(),
  affectedEntities: z.array(
    z.object({
      id: z.string(),
      key: z.string(),
      name: z.string(),
      matchedPaths: z.array(z.string()),
    })
  ),
  affectedRules: z.array(prAffectedRuleSchema),
  affectedPages: z.array(prAffectedPageSchema),
  failingCriticalAgreedRules: z.array(prAffectedRuleSchema),
  behaviourChangesRecorded: z.number().int().nonnegative(),
  needsBehaviourChangeNote: z.boolean(),
  unexpectedChanges: z.array(unexpectedBehaviourChangeSchema),
  summaryMarkdown: z.string(),
})
export type PrBehaviourCheckResult = z.infer<
  typeof prBehaviourCheckResultSchema
>

// -- Daily review -----------------------------------------------------------

export const dailyReviewChangeSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  projectKey: z.string(),
  projectName: z.string(),
  entityId: z.string().nullable(),
  entityKey: z.string().nullable(),
  entityName: z.string().nullable(),
  statementId: z.string().nullable(),
  statementTitle: z.string().nullable(),
  statementIntent: statementIntentSchema.nullable(),
  statementRevision: z.number().int().nullable(),
  category: behaviourCategorySchema,
  summary: z.string(),
  before: z.string().nullable(),
  after: z.string().nullable(),
  risk: knowledgeRiskSchema,
  pullRequest: z.string().nullable(),
  commit: z.string().nullable(),
  issueId: z.string().nullable(),
  issueIdentifier: z.string().nullable(),
  needsReview: z.boolean(),
  reviewed: z.boolean(),
  reviewedByUserId: z.string().nullable(),
  reviewedAt: z.number().nullable(),
  surprised: z.boolean(),
  testsPassing: z.enum(['passed', 'failed', 'untested']),
  unexpected: z.boolean(),
  alwaysForReviewReasons: z.array(z.string()),
  changeTourHref: z.string().nullable(),
  createdAt: z.number(),
})
export type DailyReviewChange = z.infer<typeof dailyReviewChangeSchema>

export const dailyReviewModuleGroupSchema = z.object({
  groupKey: z.string(),
  projectId: z.string(),
  projectKey: z.string(),
  projectName: z.string(),
  entityId: z.string().nullable(),
  entityKey: z.string().nullable(),
  moduleName: z.string(),
  moduleHref: z.string().nullable(),
  changes: z.array(dailyReviewChangeSchema),
})
export type DailyReviewModuleGroup = z.infer<
  typeof dailyReviewModuleGroupSchema
>

export const dailyReviewQuestionSchema = z.object({
  statementId: z.string(),
  projectId: z.string(),
  projectKey: z.string(),
  projectName: z.string(),
  entityId: z.string(),
  entityKey: z.string(),
  entityName: z.string(),
  title: z.string(),
  question: z.string(),
  recommendedAnswer: z.string(),
  risk: knowledgeRiskSchema,
  intent: statementIntentSchema,
  revision: z.number().int(),
  moduleHref: z.string(),
})
export type DailyReviewQuestion = z.infer<typeof dailyReviewQuestionSchema>

export const dailyReviewDiffersSchema = z.object({
  statementId: z.string(),
  projectId: z.string(),
  projectKey: z.string(),
  projectName: z.string(),
  entityId: z.string(),
  entityKey: z.string(),
  entityName: z.string(),
  title: z.string(),
  agreedText: z.string(),
  observedText: z.string().nullable(),
  observedCommit: z.string().nullable(),
  risk: knowledgeRiskSchema,
  issueId: z.string().nullable(),
  issueIdentifier: z.string().nullable(),
  moduleHref: z.string(),
})
export type DailyReviewDiffers = z.infer<typeof dailyReviewDiffersSchema>

export const dailyReviewLinkSchema = z.object({
  kind: z.enum(['doc-page', 'decision', 'change-tour', 'module']),
  title: z.string(),
  reason: z.string(),
  href: z.string(),
  projectId: z.string(),
  projectKey: z.string(),
})
export type DailyReviewLink = z.infer<typeof dailyReviewLinkSchema>

export const dailyReviewUnreadKindSchema = z.object({
  projectId: z.string(),
  projectKey: z.string(),
  projectName: z.string(),
  kind: z.string(),
  pageCount: z.number().int().nonnegative(),
  stopped: z.boolean(),
})
export type DailyReviewUnreadKind = z.infer<typeof dailyReviewUnreadKindSchema>

export const dailyReviewMergedCloseoutSchema = z.object({
  items: z.array(z.object({
    issueId: z.string(),
    identifier: z.string(),
    title: z.string(),
    number: z.number().int().positive(),
    mergedAt: z.number().int().nonnegative(),
    hasOpenRun: z.boolean(),
  })).max(15),
  more: z.boolean(),
})
export type DailyReviewMergedCloseout = z.infer<typeof dailyReviewMergedCloseoutSchema>

export const dailyReviewSchema = z.object({
  object: z.literal('projects.daily-review'),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  window: z.object({
    startAt: z.number().int().nonnegative(),
    endAt: z.number().int().nonnegative(),
  }),
  project: z
    .object({
      id: z.string(),
      key: z.string(),
      name: z.string(),
    })
    .nullable(),
  empty: z.boolean(),
  emptyMessage: z.string().nullable(),
  changed: z.array(dailyReviewModuleGroupSchema),
  needsYou: z.array(dailyReviewQuestionSchema).max(5),
  differs: z.array(dailyReviewDiffersSchema),
  worthReading: z.array(dailyReviewLinkSchema).max(3),
  mergedCloseout: dailyReviewMergedCloseoutSchema.extend({ available: z.boolean() }).optional(),
  waiting: z.object({
    total: z.number().int().nonnegative(),
    extraQuestions: z.number().int().nonnegative(),
    deferredQuestions: z.number().int().nonnegative(),
    unreviewedLowRiskChanges: z.number().int().nonnegative(),
  }),
  unreadPageKinds: z.object({
    windowDays: z.number().int().positive(),
    kinds: z.array(dailyReviewUnreadKindSchema),
  }),
})
export type DailyReview = z.infer<typeof dailyReviewSchema>

export const dailyReviewDeferResultSchema = z.object({
  object: z.literal('projects.daily-review-deferred'),
  statementId: z.string(),
  date: z.string(),
  deferredUntil: z.number().int().nonnegative(),
})
export type DailyReviewDeferResult = z.infer<
  typeof dailyReviewDeferResultSchema
>

export const dailyReviewNotifyResultSchema = z.object({
  object: z.literal('projects.daily-review-notify'),
  date: z.string(),
  notified: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
})
export type DailyReviewNotifyResult = z.infer<
  typeof dailyReviewNotifyResultSchema
>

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
  sourcePath: z.string().nullable().optional(),
  sourceState: knowledgeSourceStateSchema.nullable().optional(),
  revision: z.number().int(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type GlossaryTerm = z.infer<typeof glossaryTermSchema>
export const glossaryTermListSchema = createListSchema(glossaryTermSchema)

export const glossaryTermInputSchema = z.strictObject({
  /** A project ID or key; omit for a term shared by the organization. */
  project: ref
    .nullable()
    .optional()
    .describe('Project ID or key; omit for a shared organization term.'),
  context: z
    .string()
    .trim()
    .max(200)
    .optional()
    .describe('Domain context disambiguating terms with the same spelling.'),
  term: text(200).describe('Canonical term name.'),
  definition: text(2000).describe('Plain-language definition of the term.'),
  avoid: z
    .array(text(200))
    .max(20)
    .optional()
    .describe('Deprecated or ambiguous synonyms to avoid using.'),
  status: glossaryStatusSchema
    .optional()
    .describe('Term status; only a signed-in person may set agreed.'),
})
export type GlossaryTermInput = z.infer<typeof glossaryTermInputSchema>
export const glossaryTermPatchSchema = glossaryTermInputSchema
  .omit({ project: true, context: true })
  .partial()
  .extend({
    expectedRevision: z
      .number()
      .int()
      .positive()
      .describe('Current glossary term revision for optimistic concurrency.'),
    note: optionalText(500)
      .optional()
      .describe('Short revision note explaining the edit.'),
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
  repositoryId: ref.describe('Repository ID containing the tracked file.'),
  path: text(1024).describe('Repository-relative path of the tracked file.'),
  kind: knowledgeSourceKindSchema.describe(
    'Knowledge source file kind (adr, glossary, or glossary-map).'
  ),
  recordType: z
    .enum(['decision', 'glossary', 'glossary-map'])
    .nullable()
    .optional()
    .describe('Linked Projects record type synced from this file.'),
  recordId: optionalText(200)
    .optional()
    .describe('Linked Projects record ID synced from this file.'),
  contentHash: text(200).describe('Content hash of the last observed file.'),
  commit: optionalText(80)
    .optional()
    .describe('Git commit SHA where the file was last observed.'),
  state: knowledgeSourceStateSchema
    .optional()
    .describe('Current synchronization state of the tracked file.'),
})
export type KnowledgeSourceInput = z.infer<typeof knowledgeSourceInputSchema>

export const knowledgeSourceRebindSchema = z
  .strictObject({
    repositoryId: ref
      .optional()
      .describe('New repository ID owning this knowledge source after a split.'),
    path: text(1024)
      .optional()
      .describe('Updated repository-relative path of the tracked file.'),
  })
  .refine(
    (value) => value.repositoryId !== undefined || value.path !== undefined,
    'Provide repositoryId or path.'
  )
export type KnowledgeSourceRebind = z.infer<typeof knowledgeSourceRebindSchema>

export const knowledgeSyncParseErrorSchema = z.object({
  path: z.string(),
  line: z.number().int().positive(),
  reason: z.string(),
})
export type KnowledgeSyncParseError = z.infer<
  typeof knowledgeSyncParseErrorSchema
>

export const knowledgeSyncFileInputSchema = z.strictObject({
  path: text(1024).describe('Repository-relative path of the knowledge file.'),
  kind: knowledgeSourceKindSchema.describe('Knowledge file kind.'),
  contentHash: text(200).describe('SHA-256 content hash of the file.'),
  content: z
    .string()
    .max(256_000)
    .optional()
    .describe(
      'Raw UTF-8 markdown content from the default branch. The server parses it and checks it against contentHash.'
    ),
  parseErrors: z
    .array(
      z.strictObject({
        line: z.number().int().positive(),
        reason: text(500),
      })
    )
    .max(50)
    .optional()
    .describe('Parse errors already observed by the CLI.'),
})
export type KnowledgeSyncFileInput = z.infer<
  typeof knowledgeSyncFileInputSchema
>

export const knowledgeSyncSplitFromSchema = z.strictObject({
  repository: ref.describe(
    'Previous repository ID, remote URL, or name before the split.'
  ),
  stripPrefix: z
    .string()
    .trim()
    .max(512)
    .optional()
    .describe(
      'Path prefix removed from old paths during the split (e.g. "apps/invoice/").'
    ),
  addPrefix: z
    .string()
    .trim()
    .max(512)
    .optional()
    .describe('Optional path prefix added in the new repository.'),
})
export type KnowledgeSyncSplitFrom = z.infer<
  typeof knowledgeSyncSplitFromSchema
>

export const knowledgeSyncInputSchema = z.strictObject({
  repository: ref.describe('Repository ID, remote URL, or repository name.'),
  commit: optionalText(80)
    .optional()
    .describe('Commit SHA on the default branch.'),
  defaultBranch: optionalText(120)
    .optional()
    .describe('Default branch name read during sync.'),
  project: ref
    .nullable()
    .optional()
    .describe('Fallback project ID or key for repository files.'),
  splitFrom: knowledgeSyncSplitFromSchema
    .optional()
    .describe(
      'Transfer matching knowledge sources from an earlier repository on split.'
    ),
  complete: z
    .boolean()
    .optional()
    .describe(
      'True when files lists every ADR and glossary file in the repository on the default branch. Only then are tracked files absent from the list marked missing, and only in projects the caller may write.'
    ),
  files: z
    .array(knowledgeSyncFileInputSchema)
    .max(500)
    .describe('ADR and glossary files read from the default branch.'),
})
export type KnowledgeSyncInput = z.infer<typeof knowledgeSyncInputSchema>

export const knowledgeSyncItemOutcomeSchema = z.object({
  sourceId: z.string().nullable(),
  path: z.string(),
  previousPath: z.string().nullable(),
  previousRepositoryId: z.string().nullable(),
  kind: knowledgeSourceKindSchema,
  action: z.enum([
    'created',
    'updated',
    'renamed',
    'moved-repository',
    'unchanged',
    'missing',
    'error',
  ]),
  recordType: z.string().nullable(),
  recordId: z.string().nullable(),
})
export type KnowledgeSyncItemOutcome = z.infer<
  typeof knowledgeSyncItemOutcomeSchema
>

export const knowledgeSyncResultSchema = z.object({
  object: z.literal('projects.knowledge-sync-result'),
  repositoryId: z.string(),
  commit: z.string().nullable(),
  summary: z.object({
    created: z.number().int().nonnegative(),
    updated: z.number().int().nonnegative(),
    renamed: z.number().int().nonnegative(),
    movedRepository: z.number().int().nonnegative(),
    markedMissing: z.number().int().nonnegative(),
    unchanged: z.number().int().nonnegative(),
    errors: z.number().int().nonnegative(),
  }),
  items: z.array(knowledgeSyncItemOutcomeSchema),
  sources: z.array(knowledgeSourceSchema),
  errors: z.array(knowledgeSyncParseErrorSchema),
})
export type KnowledgeSyncResult = z.infer<typeof knowledgeSyncResultSchema>

// -- Walkthroughs -----------------------------------------------------------

export const walkthroughStepSchema = z.object({
  id: z.string(),
  position: z.number().int().nonnegative(),
  instruction: z.string(),
  expected: z.string(),
  attachmentId: z.string().nullable(),
})
export type WalkthroughStep = z.infer<typeof walkthroughStepSchema>

export const walkthroughSchema = z.object({
  object: z.literal('projects.walkthrough'),
  id: z.string(),
  projectId: z.string(),
  entityId: z.string(),
  title: z.string(),
  demoOrganizationNote: z.string().nullable(),
  steps: z.array(walkthroughStepSchema),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type Walkthrough = z.infer<typeof walkthroughSchema>
export const walkthroughListSchema = createListSchema(walkthroughSchema)

export const walkthroughStepInputSchema = z.strictObject({
  instruction: text(2000).describe(
    'Plain-language instruction for the person running this step.'
  ),
  expected: text(2000).describe(
    'Expected visible outcome after carrying out the instruction.'
  ),
  attachmentId: ref
    .nullable()
    .optional()
    .describe('Optional AttachmentLink ID in the same Project for this step.'),
})
export type WalkthroughStepInput = z.infer<typeof walkthroughStepInputSchema>

export const walkthroughInputSchema = z.strictObject({
  entity: ref.describe('Software Entity ID, key or slug.'),
  title: text(300).describe('Short title naming the walkthrough.'),
  demoOrganizationNote: optionalText(2000)
    .optional()
    .describe('Optional note describing the demo organization or setup.'),
  steps: z
    .array(walkthroughStepInputSchema)
    .min(1)
    .max(50)
    .describe('Ordered steps of the walkthrough.'),
})
export type WalkthroughInput = z.infer<typeof walkthroughInputSchema>

export const walkthroughPatchSchema = z
  .strictObject({
    title: text(300)
      .optional()
      .describe('Updated short title naming the walkthrough.'),
    demoOrganizationNote: optionalText(2000)
      .optional()
      .describe('Updated demo organization or setup note.'),
    steps: z
      .array(walkthroughStepInputSchema)
      .min(1)
      .max(50)
      .optional()
      .describe('Complete replacement ordered steps of the walkthrough.'),
  })
  .refine(
    (value) =>
      value.title !== undefined ||
      value.demoOrganizationNote !== undefined ||
      value.steps !== undefined,
    'Provide at least one field to update.'
  )
export type WalkthroughPatch = z.infer<typeof walkthroughPatchSchema>

export const walkthroughDeletedSchema = z.object({
  object: z.literal('projects.walkthrough'),
  id: z.string(),
  deleted: z.literal(true),
})
export type WalkthroughDeleted = z.infer<typeof walkthroughDeletedSchema>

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
