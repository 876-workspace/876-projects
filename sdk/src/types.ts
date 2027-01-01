import { externalExecutionEvidenceSchema } from './external-execution.js'
import { customRecordDetailLayoutSchema } from './types/custom-record-detail-layout.js'
export * from './types/agent-sessions.js'
export * from './delegations.js'
export * from './accounts.js'
export * from './route-health.js'
export * from './notices.js'
export * from './delivery-capabilities.js'
export * from './usage-ledger.js'
import { accountKindSchema, accountStatusSchema } from './accounts.js'
import {
  limitConfidenceSchema,
  limitProvenanceSchema,
  limitStateSchema,
  usageLimitReadingSchema,
  usageUnreadableReasonSchema,
} from './usage-ledger.js'
import {
  briefPhaseContextSchema,
  briefScopeOverlapSchema,
} from './work-context.js'
import { phaseNoteKindSchema } from './plan-phases.js'
export {
  briefScopeOverlapSchema,
  type BriefScopeOverlap,
} from './work-context.js'
import { initiativeSummarySchema } from './initiatives.js'
import { reactionsFieldSchema } from './reactions.js'
import type { AgentSessionOutcome } from './types/agent-sessions.js'
import { runMilestoneSchema } from './run-milestones.js'
import { closedRunSchema } from './run-closure.js'
import {
  briefKindSchema,
  reportContractSchema,
  type BriefKind,
} from './brief-kind.js'
import { briefSizeSchema, type BriefSize } from './preferences/catalog.js'
import {
  dataLevelSchema,
  executionRulesSchema,
  type DataLevel,
} from './execution-policy.js'
export { briefSizeSchema, type BriefSize } from './preferences/catalog.js'
import { resolvedPreferenceSchema } from './types/preferences.js'
export type { ResolvedPreference } from './types/preferences.js'
import { resolvedGuidanceSchema } from './types/guidance.js'
export {
  reportFindingSchema,
  type ReportFinding,
} from './guidance/contracts.js'
import { externalTrackingReferenceSchema } from './types/external-work-item.js'
import {
  projectIdentitySchema,
  type ManualProjectIdentity,
  type ProjectIdentityObservation,
  type ProjectLogoUpload,
} from './project-identity.js'
import { runDocumentationEvidenceSchema } from './documentation-evidence.js'
import { TAP_LEVELS } from './runtime/tap.js'
export { runDocumentationEvidenceSchema } from './documentation-evidence.js'
export type { RunDocumentationEvidence } from './documentation-evidence.js'
import type { ResourceViewListParams } from './list-views.js'
import { SOFTWARE_ENTITY_KINDS } from './types/software.js'
import { DOCS_UNIT_KINDS } from './docs-templates.js'
import type { ServiceCredential } from './shared/core/service-auth/client.js'
import { z } from 'zod'

import type { ActivityFilterQuery } from './activity-kinds.js'
import {
  ISSUE_DEPENDENCY_SATISFIED_WHEN,
  ISSUE_DEPENDENCY_TYPES,
  dependencyOrderWarningSchema,
  type DependencyOrderMode,
} from './types/dependency-order.js'
export {
  ISSUE_DEPENDENCY_SATISFIED_WHEN,
  ISSUE_DEPENDENCY_TYPES,
} from './types/dependency-order.js'

import type { ClientIdentity } from './client-compat.js'
import {
  runStatusSchema,
  runStrategySchema,
  executionPatternSchema,
  runResultSchema,
  stepStatusSchema,
  stepKindSchema,
  taskClassSchema,
  taskStatusSchema,
  briefStatusSchema,
  dependencyNodeTypeSchema,
  decisionStatusSchema,
  decisionCategorySchema,
  executionRoleSchema,
  executionRoleReadSchema,
  reasoningEffortSchema,
  canonicalReasoningEffortSchema,
  executionStatusSchema,
  reportResultSchema,
  checkKindSchema,
  verificationSubjectTypeSchema,
  checkLevelSchema,
  checkStatusSchema,
  criterionStatusSchema,
  usageCashStateSchema,
} from './delivery-enums.js'
import { createListSchema } from './list-schema.js'
import { projectProgressSchema } from './project-progress.js'
import type {
  RuntimeSelectionInput,
  ExecutionUsageInput,
} from './ai-execution-runtime.js'
import {
  aiHarnessKindSchema,
  aiHarnessStatusSchema,
  AI_MODEL_KEY_MAX,
  aiLifecycleSchema,
  aiOrganizationSchema,
  catalogRecordClassSchema,
  executionConfigurationSchema,
  verificationStatusSchema,
} from './ai-runtime.js'
import {
  completionBlockerSchema,
  executionAttributionResolutionSchema,
  trackingHealthResultSchema,
  type CompletionBlocker,
} from './delivery-provenance-types.js'

export * from './delivery-enums.js'
export * from './delivery-provenance-types.js'
export * from './ai-runtime.js'
export { createListSchema } from './list-schema.js'

export interface ClientError {
  param?: string
  retryable?: boolean
  blocking?: boolean
  description?: string
  nextAction?: string
  code: string
  message: string
  blockers?: CompletionBlocker[]
  /**
   * Caller-safe machine-readable error metadata. Conflict errors carry
   * `{ expectedRevisionId, currentRevisionId }` (IDs only, never bodies).
   */
  details?: unknown
}

export type Result<T> =
  { data: T; error: null } | { data: null; error: ClientError }

export interface ClientOptions {
  baseUrl: string
  /** First-party service credential for the `projects` audience. Server-only. */
  credential?: ServiceCredential
  fetch?: typeof fetch
  /**
   * Agent session to credit with activity (`x-876-agent-session`). A getter
   * lets long-lived hosts such as the MCP switch sessions without rebuilding.
   */
  agentSessionId?: string | (() => string | undefined)
  requestId?: string
  /** Calling client metadata (`x-projects-client-version`); defaults to this SDK build. */
  client?: ClientIdentity
}

export interface RequestOptions {
  signal?: AbortSignal
}

/** Service callers attest the acting user; the API rejects a missing one. */
export interface ActorRequestOptions extends RequestOptions {
  actorUserId?: string
}

export const ISSUE_STATUSES = [
  'backlog',
  'todo',
  'in-progress',
  'in-review',
  'done',
  'canceled',
] as const
/**
 * Legacy software-development preset values. Workflow-state keys themselves
 * are tenant-extensible and must not be parsed with this enum at API/client
 * boundaries.
 */
export const issueStatusSchema = z.enum(ISSUE_STATUSES)
export type IssueStatus = z.infer<typeof issueStatusSchema>
export const workflowStateKeySchema = z.string().trim().min(1)
export type WorkflowStateKey = z.infer<typeof workflowStateKeySchema>

export const ISSUE_PRIORITIES = [
  'urgent',
  'high',
  'medium',
  'low',
  'none',
] as const
export const issuePrioritySchema = z.enum(ISSUE_PRIORITIES)
export type IssuePriority = z.infer<typeof issuePrioritySchema>

export const ISSUE_ORDERS = [
  'manual',
  'updated',
  'created',
  'priority',
  'completed',
] as const
export const issueOrderSchema = z.enum(ISSUE_ORDERS)
export type IssueOrder = z.infer<typeof issueOrderSchema>

export const WORK_KINDS = [
  'cleanup',
  'refactor',
  'documentation',
  'testing',
  'performance',
  'security',
  'infrastructure',
  'migration',
  'design',
  'investigation',
] as const
export const workKindSchema = z.enum(WORK_KINDS)
export type WorkKind = z.infer<typeof workKindSchema>

export const PROJECT_STATUSES = [
  'planned',
  'active',
  'paused',
  'completed',
  'canceled',
] as const
export const projectStatusSchema = z.enum(PROJECT_STATUSES)
export type ProjectStatus = z.infer<typeof projectStatusSchema>

export const PROJECT_HEALTHS = [
  'no-signal',
  'on-track',
  'at-risk',
  'off-track',
] as const
export const projectHealthSchema = z.enum(PROJECT_HEALTHS)
export type ProjectHealth = z.infer<typeof projectHealthSchema>

export const PROJECT_PRIORITIES = [
  'none',
  'low',
  'medium',
  'high',
  'urgent',
] as const
export const projectPrioritySchema = z.enum(PROJECT_PRIORITIES)
export type ProjectPriority = z.infer<typeof projectPrioritySchema>

export const DATE_PRECISIONS = [
  'year',
  'half',
  'quarter',
  'month',
  'day',
] as const
export const datePrecisionSchema = z.enum(DATE_PRECISIONS)
export type DatePrecision = z.infer<typeof datePrecisionSchema>

export const PROJECT_VISIBILITIES = ['organization', 'private'] as const
export const projectVisibilitySchema = z.enum(PROJECT_VISIBILITIES)
export type ProjectVisibility = z.infer<typeof projectVisibilitySchema>

export const PROJECT_MEMBER_ROLES = [
  'lead',
  'editor',
  'member',
  'viewer',
] as const
export const projectMemberRoleSchema = z.enum(PROJECT_MEMBER_ROLES)
export type ProjectMemberRole = z.infer<typeof projectMemberRoleSchema>

export const tenantSchema = z.object({
  object: z.literal('projects.tenant'),
  id: z.string(),
  organizationId: z.string(),
  triageProjectId: z.string().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type Tenant = z.infer<typeof tenantSchema>

export const labelSchema = z.object({
  object: z.literal('projects.label'),
  id: z.string(),
  tenantId: z.string(),
  name: z.string(),
  color: z.string(),
  description: z.string().nullable(),
  /** The group this label belongs to; null for top-level labels and groups. */
  parentId: z.string().nullable().optional(),
  /** Groups hold child labels, cannot be applied to items themselves. */
  isGroup: z.boolean().optional(),
  position: z.number().int().optional(),
  archivedAt: z.number().nullable().optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type Label = z.infer<typeof labelSchema>

export const CAPTURE_STATUSES = ['inbox', 'promoted', 'discarded'] as const
export const CAPTURE_SOURCES = ['mcp', 'web', 'mobile'] as const
export const captureStatusSchema = z.enum(CAPTURE_STATUSES)
export const captureSourceSchema = z.enum(CAPTURE_SOURCES)
export const captureSchema = z.object({
  object: z.literal('capture'),
  id: z.string(),
  tenantId: z.string(),
  title: z.string(),
  body: z.string().nullable(),
  status: captureStatusSchema,
  source: captureSourceSchema.nullable(),
  createdBy: z.string(),
  projectId: z.string().nullable(),
  promotedIssueId: z.string().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type Capture = z.infer<typeof captureSchema>

export const projectMemberSchema = z.object({
  object: z.literal('projects.project-member'),
  id: z.string(),
  projectId: z.string(),
  userId: z.string(),
  role: projectMemberRoleSchema,
  createdAt: z.number(),
})
export type ProjectMember = z.infer<typeof projectMemberSchema>

export const workItemTypeSchema = z.object({
  object: z.literal('projects.work-item-type'),
  id: z.string(),
  tenantId: z.string(),
  key: z.string(),
  name: z.string(),
  iconKey: z.string(),
  color: z.string(),
  hierarchyLevel: z.number(),
  description: z.string().nullable(),
  isDefault: z.boolean(),
  position: z.number(),
  archivedAt: z.number().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type WorkItemType = z.infer<typeof workItemTypeSchema>

export const workflowStateSchema = z.object({
  object: z.literal('projects.workflow-state'),
  id: z.string(),
  tenantId: z.string(),
  key: z.string(),
  name: z.string(),
  category: z.string(),
  color: z.string(),
  description: z.string().nullable(),
  isDefault: z.boolean(),
  position: z.number(),
  archivedAt: z.number().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
  /** Set on `scope: 'visible'` lists: the owning Team, null for tenant defaults. */
  team: z.object({ id: z.string(), name: z.string() }).nullable().optional(),
})
export type WorkflowState = z.infer<typeof workflowStateSchema>

export const goalSchema = z.object({
  object: z.literal('projects.goal'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  parentGoalId: z.string().nullable(),
  key: z.string(),
  name: z.string(),
  writingWarnings: z.array(z.string()).optional(),
  summary: z.string().max(280).nullable().optional(),
  description: z.string().nullable(),
  status: z.string(),
  ownerUserId: z.string().nullable().optional(),
  teamId: z.string().nullable().optional(),
  startDate: z.number().nullable(),
  targetDate: z.number().nullable(),
  completedAt: z.number().nullable(),
  position: z.number(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type Goal = z.infer<typeof goalSchema>

export const taskListProgressSchema = z.object({
  total: z.number(),
  completed: z.number(),
})
export type TaskListProgress = z.infer<typeof taskListProgressSchema>

export const taskListSchema = z.object({
  object: z.literal('task-list'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  goalId: z.string().nullable(),
  name: z.string(),
  description: z.string().nullable(),
  ownerUserId: z.string().nullable(),
  startDate: z.number().nullable(),
  targetDate: z.number().nullable(),
  position: z.number(),
  archivedAt: z.number().nullable(),
  progress: taskListProgressSchema,
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type TaskList = z.infer<typeof taskListSchema>

export const cycleProgressSchema = z.object({
  total: z.number(),
  started: z.number().default(0),
  completed: z.number(),
  estimatePoints: z.number(),
  startedEstimatePoints: z.number().default(0),
  completedEstimatePoints: z.number(),
  scopeAdded: z.number().default(0),
  scopeRemoved: z.number().default(0),
})
export type CycleProgress = z.infer<typeof cycleProgressSchema>

export const cycleThroughputSchema = z.object({
  completedInWindow: z.number(),
  windowStart: z.number(),
  windowEnd: z.number(),
})
export type CycleThroughput = z.infer<typeof cycleThroughputSchema>

export const cycleSchema = z.object({
  object: z.literal('cycle'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string().nullable(),
  teamId: z.string().nullable(),
  number: z.number(),
  name: z.string(),
  description: z.string().nullable(),
  focus: z.string().nullable(),
  startsAt: z.number(),
  endsAt: z.number(),
  completedAt: z.number().nullable(),
  status: z.enum(['upcoming', 'active', 'completed']),
  progress: cycleProgressSchema,
  throughput: cycleThroughputSchema,
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type Cycle = z.infer<typeof cycleSchema>

export const releaseStatusSchema = z.enum([
  'draft',
  'candidate',
  'released',
  'withdrawn',
])
export type ReleaseStatus = z.infer<typeof releaseStatusSchema>

export const releaseChannelSchema = z.enum(['alpha', 'beta', 'stable'])
export type ReleaseChannel = z.infer<typeof releaseChannelSchema>

export const releaseArtifactSchema = z.object({
  kind: z.enum(['tarball', 'commit', 'build']),
  location: z.string(),
  sha256: z.string(),
  builtAt: z.number(),
  builder: z.object({ machine: z.string(), actor: z.string() }),
  migrations: z.array(z.string()).optional(),
})
export type ReleaseArtifact = z.infer<typeof releaseArtifactSchema>

export const billOfMaterialsSchema = z.array(
  z.object({
    package: z.string(),
    version: z.string(),
    source: z.enum(['workspace', 'registry']),
    commit: z.string().nullable().optional(),
  })
)
export type BillOfMaterials = z.infer<typeof billOfMaterialsSchema>

export const releaseSchema = z.object({
  object: z.literal('projects.release'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  releaseUnitId: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  version: z.string(),
  channel: releaseChannelSchema,
  status: releaseStatusSchema,
  commitSha: z.string().nullable(),
  tag: z.string().nullable(),
  buildNumber: z.number().nullable(),
  artifact: releaseArtifactSchema.nullable(),
  billOfMaterials: billOfMaterialsSchema.nullable(),
  standardsSnapshot: z.record(z.string(), z.unknown()).nullable(),
  notes: z.record(z.string(), z.unknown()).nullable(),
  approvedByUserId: z.string().nullable(),
  approvedAt: z.number().nullable(),
  publishedAt: z.number().nullable(),
  startDate: z.number().nullable(),
  releaseDate: z.number().nullable(),
  releasedAt: z.number().nullable(),
  revision: z.number(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type Release = z.infer<typeof releaseSchema>

export const releaseDistributionSchema = z.enum([
  'npm',
  'tarball',
  'netlify',
  'vercel',
  'container',
  'store',
  'none',
])
export type ReleaseDistribution = z.infer<typeof releaseDistributionSchema>

export const releaseUnitSchema = z.object({
  object: z.literal('projects.release_unit'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  softwareEntityId: z.string(),
  packageName: z.string().nullable(),
  repositoryId: z.string().nullable(),
  sourcePath: z.string().nullable(),
  distribution: releaseDistributionSchema,
  tagPrefix: z.string(),
  releasePolicy: z.enum(['manual', 'train']),
  deployConfig: z.record(z.string(), z.unknown()).nullable(),
  notesTemplate: z.string().nullable(),
  publicChangelog: z.boolean().default(false),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type ReleaseUnit = z.infer<typeof releaseUnitSchema>

export const changeEntrySchema = z.object({
  object: z.literal('projects.change_entry'),
  id: z.string(),
  releaseUnitId: z.string(),
  releaseId: z.string().nullable(),
  bump: z.enum(['patch', 'minor']),
  category: z.enum([
    'added',
    'changed',
    'deprecated',
    'removed',
    'fixed',
    'security',
  ]),
  summary: z.string(),
  userVisible: z.boolean(),
  breaking: z.boolean(),
  migration: z.string().nullable(),
  source: z.string(),
  commitSha: z.string().nullable(),
  pullRequestUrl: z.string().nullable(),
  issueId: z.string().nullable(),
  executionId: z.string().nullable(),
  createdByUserId: z.string().nullable(),
  createdByExecutionId: z.string().nullable(),
  createdAt: z.number(),
  warnings: z
    .array(
      z.object({
        view: z.string(),
        locale: z.string().optional(),
        code: z.string(),
        message: z.string(),
      })
    )
    .optional(),
})
export type ChangeEntry = z.infer<typeof changeEntrySchema>

export const releaseNotesWarningSchema = z.object({
  view: z.string(),
  locale: z.string().optional(),
  code: z.string(),
  message: z.string(),
})
export type ReleaseNotesWarning = z.infer<typeof releaseNotesWarningSchema>

export const releaseNoteViewSchema = z.enum([
  'changelog',
  'internal',
  'public',
  'upgrade',
  'store',
])
export type ReleaseNoteView = z.infer<typeof releaseNoteViewSchema>

export const releaseNotesContextEntrySchema = z.object({
  id: z.string(),
  category: z.string(),
  bump: z.string(),
  summary: z.string(),
  userVisible: z.boolean(),
  breaking: z.boolean(),
  migration: z.string().nullable(),
  source: z.string(),
  commitSha: z.string().nullable(),
  pullRequestUrl: z.string().nullable(),
  issue: z
    .object({
      id: z.string(),
      key: z.string(),
      title: z.string(),
      summary: z.string().nullable(),
      goal: z
        .object({
          id: z.string(),
          key: z.string(),
          name: z.string(),
          summary: z.string().nullable(),
        })
        .nullable(),
    })
    .nullable(),
  executionReport: z
    .object({
      id: z.string(),
      title: z.string(),
      summary: z.string(),
      status: z.string(),
      result: z.string().nullable(),
    })
    .nullable(),
  decisions: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      status: z.string(),
    })
  ),
  entities: z.array(
    z.object({
      id: z.string(),
      key: z.string(),
      name: z.string(),
      kind: z.string(),
      summary: z.string().nullable(),
    })
  ),
})

export const releaseNotesContextSchema = z.object({
  object: z.literal('projects.release-notes-context'),
  views: z.array(releaseNoteViewSchema),
  groupBy: z.enum(['capability', 'flat']),
  release: z.object({
    id: z.string(),
    projectId: z.string(),
    releaseUnitId: z.string(),
    unitKey: z.string(),
    unitName: z.string(),
    version: z.string(),
    channel: z.string(),
    status: z.string(),
    revision: z.number(),
    previousReleasedVersion: z.string().nullable(),
    hasSucceededProductionDeployment: z.boolean(),
  }),
  notesTemplate: z.string().nullable(),
  changeEntries: z.array(releaseNotesContextEntrySchema),
  capabilityGroups: z
    .array(
      z.object({
        entity: z
          .object({
            id: z.string(),
            key: z.string(),
            name: z.string(),
            kind: z.string(),
            summary: z.string().nullable(),
          })
          .nullable(),
        goals: z.array(
          z.object({
            goal: z
              .object({
                id: z.string(),
                key: z.string(),
                name: z.string(),
                summary: z.string().nullable(),
              })
              .nullable(),
            entries: z.array(releaseNotesContextEntrySchema),
          })
        ),
      })
    )
    .optional(),
  why: z.object({
    approvalDecision: z
      .object({
        id: z.string(),
        title: z.string(),
        status: z.string(),
        bodyMarkdown: z.string(),
      })
      .nullable(),
    waiverNote: z.string().nullable(),
  }),
  verification: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      kind: z.string(),
      level: z.string(),
      command: z.string(),
      status: z.string(),
      result: z.string(),
      summary: z.string(),
      verifiedAt: z.number().nullable(),
    })
  ),
  billOfMaterialsDiff: z.array(
    z.object({
      package: z.string(),
      change: z.enum(['added', 'removed', 'version-changed']),
      from: z.string().nullable(),
      to: z.string().nullable(),
    })
  ),
  previousNotes: z.record(z.string(), z.unknown()).nullable(),
  settings: z.object({
    style: z.enum(['plain', 'detailed', 'technical']),
    locales: z.array(z.string()),
    approval: z.enum(['none', 'public', 'all']),
    genericStoreText: z.string(),
    lintMode: z.enum(['off', 'warn', 'block']),
  }),
})
export type ReleaseNotesContext = z.infer<typeof releaseNotesContextSchema>

export const releaseWithNotesWarningsSchema = releaseSchema.extend({
  warnings: z.array(releaseNotesWarningSchema),
})
export type ReleaseWithNotesWarnings = z.infer<
  typeof releaseWithNotesWarningsSchema
>

export interface UpdateReleaseNotesInput {
  expectedRevision: number
  genericStoreText?: boolean
  notes: Record<string, unknown>
}

export const deploymentEnvironmentSchema = z.enum([
  'preview',
  'staging',
  'production',
])
export type DeploymentEnvironment = z.infer<typeof deploymentEnvironmentSchema>
export const deploymentEditionSchema = z.enum(['community', 'cloud', 'none'])
export type DeploymentEdition = z.infer<typeof deploymentEditionSchema>
export const deploymentProviderSchema = z.enum(['netlify', 'vercel', 'other'])
export type DeploymentProvider = z.infer<typeof deploymentProviderSchema>
export const deploymentStatusSchema = z.enum([
  'started',
  'succeeded',
  'failed',
  'rolled-back',
])
export type DeploymentStatus = z.infer<typeof deploymentStatusSchema>

export const deploymentSchema = z.object({
  object: z.literal('projects.deployment'),
  id: z.string(),
  releaseId: z.string(),
  environment: deploymentEnvironmentSchema,
  edition: deploymentEditionSchema,
  provider: deploymentProviderSchema,
  providerDeployId: z.string().nullable(),
  url: z.string().nullable(),
  status: deploymentStatusSchema,
  actorUserId: z.string().nullable(),
  actorExecutionId: z.string().nullable(),
  replacesDeploymentId: z.string().nullable(),
  startedAt: z.number(),
  finishedAt: z.number().nullable(),
  verificationId: z.string().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type Deployment = z.infer<typeof deploymentSchema>

export const releaseReadinessCheckKeySchema = z.enum([
  'changes',
  'issues',
  'verification',
  'findings',
  'docs',
  'standards',
  'notes',
  'migrations',
  'freeze',
])
export const releaseReadinessSchema = z.object({
  state: z.enum(['ready', 'advisories', 'blocked']),
  items: z.array(
    z.object({
      check: releaseReadinessCheckKeySchema,
      label: z.string(),
      state: z.enum(['ok', 'advisory', 'blocked']),
      detail: z.string(),
    })
  ),
})
export type ReleaseReadiness = z.infer<typeof releaseReadinessSchema>

export const releaseImpactSchema = z.object({
  unitId: z.string(),
  unit: z.string(),
  consumers: z.array(
    z.object({
      unitId: z.string(),
      unit: z.string(),
      packageName: z.string().nullable(),
      projectId: z.string(),
      projectName: z.string(),
      depth: z.number().int(),
      productionVersion: z.string().nullable(),
      source: z.enum(['workspace', 'registry']).nullable(),
    })
  ),
})
export type ReleaseImpact = z.infer<typeof releaseImpactSchema>

export const coordinatedGoalSchema = z.object({
  goalId: z.string(),
  issues: z.array(
    z.object({
      issueId: z.string(),
      identifier: z.string(),
      unit: z.string(),
      projectId: z.string(),
      step: z.number().int(),
      of: z.number().int(),
    })
  ),
})
export type CoordinatedGoal = z.infer<typeof coordinatedGoalSchema>

const compareEntrySchema = z.object({
  version: z.string(),
  category: z.string(),
  summary: z.string(),
  breaking: z.boolean(),
  userVisible: z.boolean(),
})
export const releaseCompareSchema = z.object({
  unit: z.string(),
  from: z.string(),
  to: z.string(),
  entries: z.array(compareEntrySchema),
  breaking: z.array(compareEntrySchema),
  migrations: z.array(z.string()),
  billOfMaterials: z.array(
    z.object({
      package: z.string(),
      change: z.enum(['added', 'removed', 'version-changed']),
      from: z.string().nullable(),
      to: z.string().nullable(),
    })
  ),
})
export type ReleaseCompare = z.infer<typeof releaseCompareSchema>

export const shippedReportSchema = z.object({
  projects: z.array(
    z.object({
      projectId: z.string(),
      projectName: z.string(),
      releases: z.array(
        z.object({
          releaseId: z.string(),
          unit: z.string(),
          version: z.string(),
          edition: z.string(),
          shippedAt: z.number(),
          entries: z.array(
            z.object({
              category: z.string(),
              summary: z.string(),
              breaking: z.boolean(),
            })
          ),
          highlight: z.string().nullable(),
        })
      ),
    })
  ),
})
export type ShippedReport = z.infer<typeof shippedReportSchema>

export interface ShippedReportQuery {
  from: number
  to: number
  edition?: 'community' | 'cloud'
  projectIds?: string[]
}

export const releaseDetailSchema = releaseSchema.extend({
  readiness: releaseReadinessSchema,
  changeEntries: z.array(changeEntrySchema),
  deployments: z.array(deploymentSchema),
})
export type ReleaseDetail = z.infer<typeof releaseDetailSchema>

export const releaseUnitConsumerSchema = z.object({
  unit: releaseUnitSchema,
  installedVersion: z.string().nullable(),
  behind: z.number().nullable(),
  breakingAvailable: z.boolean(),
})
export type ReleaseUnitConsumer = z.infer<typeof releaseUnitConsumerSchema>

export const releaseUnitListSchema = z.object({
  items: z.array(releaseUnitSchema),
})
export type ReleaseUnitList = z.infer<typeof releaseUnitListSchema>

export const whatsNewItemSchema = z.object({
  id: z.string(),
  version: z.string(),
  date: z.number(),
  headline: z.string(),
  body: z.string(),
})
export type WhatsNewItem = z.infer<typeof whatsNewItemSchema>

export const whatsNewResponseSchema = z.object({
  unitId: z.string(),
  unitKey: z.string(),
  projectName: z.string(),
  items: z.array(whatsNewItemSchema),
  hasMore: z.boolean(),
})
export type WhatsNewResponse = z.infer<typeof whatsNewResponseSchema>

export const publicChangelogEntrySchema = z.object({
  version: z.string(),
  date: z.number(),
  headline: z.string(),
  body: z.string(),
})
export type PublicChangelogEntry = z.infer<typeof publicChangelogEntrySchema>

export const publicChangelogSchema = z.object({
  object: z.literal('projects.public_changelog'),
  organizationSlug: z.string(),
  unitKey: z.string(),
  projectName: z.string(),
  items: z.array(publicChangelogEntrySchema),
})
export type PublicChangelog = z.infer<typeof publicChangelogSchema>

export const releaseUnitStatusSchema = z.object({
  unit: releaseUnitSchema,
  readiness: releaseReadinessSchema.nullable(),
  pending: z.array(changeEntrySchema),
  proposedVersion: z.string().nullable(),
  consumers: z.array(releaseUnitConsumerSchema),
  current: z.array(
    z.object({
      environment: deploymentEnvironmentSchema,
      edition: deploymentEditionSchema,
      version: z.string(),
      releaseId: z.string(),
      deployment: deploymentSchema,
    })
  ),
})
export type ReleaseUnitStatus = z.infer<typeof releaseUnitStatusSchema>

export const changeEntryListSchema = z.array(changeEntrySchema)

export const rollbackResultSchema = z.object({
  deployment: deploymentSchema,
  fromVersion: z.string(),
  toVersion: z.string(),
  rolledBackDeploymentId: z.string(),
  withdrawn: z.boolean(),
})
export type RollbackResult = z.infer<typeof rollbackResultSchema>

export const currentDeploymentsSchema = z.object({
  items: z.array(
    z.object({
      projectId: z.string(),
      releaseUnitId: z.string(),
      unit: z.string(),
      packageName: z.string().nullable(),
      version: z.string(),
      releaseId: z.string(),
      deployment: deploymentSchema,
    })
  ),
})
export type CurrentDeployments = z.infer<typeof currentDeploymentsSchema>

export const workBreakdownIssueSchema = z.object({
  id: z.string(),
  identifier: z.string(),
  title: z.string(),
  status: z.string(),
  taskListId: z.string().nullable(),
  goalId: z.string().nullable(),
  parentIssueId: z.string().nullable(),
  subIssueCount: z.number(),
})
export type WorkBreakdownIssue = z.infer<typeof workBreakdownIssueSchema>

export const workBreakdownTaskListSchema = z.object({
  taskList: taskListSchema,
  issues: z.array(workBreakdownIssueSchema),
})
export type WorkBreakdownTaskList = z.infer<typeof workBreakdownTaskListSchema>

export const workBreakdownGoalSchema = z.object({
  goal: goalSchema,
  taskLists: z.array(workBreakdownTaskListSchema),
  unlistedIssues: z.array(workBreakdownIssueSchema),
})
export type WorkBreakdownGoal = z.infer<typeof workBreakdownGoalSchema>

export const workBreakdownSchema = z.object({
  object: z.literal('work-breakdown'),
  projectId: z.string(),
  goals: z.array(workBreakdownGoalSchema),
  ungroupedTaskLists: z.array(workBreakdownTaskListSchema),
  unlistedIssues: z.array(workBreakdownIssueSchema),
})
export type WorkBreakdown = z.infer<typeof workBreakdownSchema>

export const customFieldSchema = z.object({
  object: z.literal('projects.custom-field'),
  id: z.string(),
  tenantId: z.string(),
  key: z.string(),
  label: z.string(),
  fieldType: z.string(),
  options: z.unknown(),
  required: z.boolean(),
  description: z.string().nullable(),
  position: z.number(),
  typeIds: z.array(z.string()),
  archivedAt: z.number().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type CustomField = z.infer<typeof customFieldSchema>

export const customFieldValueSchema = z.object({
  object: z.literal('projects.custom-field-value'),
  id: z.string(),
  tenantId: z.string(),
  issueId: z.string(),
  fieldId: z.string(),
  fieldKey: z.string(),
  fieldType: z.string(),
  value: z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.array(z.string()),
    z.null(),
  ]),
  updatedBy: z.string().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type CustomFieldValue = z.infer<typeof customFieldValueSchema>

export const projectCustomFieldSchema = z.object({
  object: z.literal('projects.project-custom-field'),
  id: z.string(),
  tenantId: z.string(),
  key: z.string(),
  label: z.string(),
  fieldType: z.string(),
  options: z.unknown(),
  required: z.boolean(),
  description: z.string().nullable(),
  position: z.number(),
  archivedAt: z.number().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type ProjectCustomField = z.infer<typeof projectCustomFieldSchema>

export const projectCustomFieldValueSchema = z.object({
  object: z.literal('projects.project-custom-field-value'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  fieldId: z.string(),
  fieldKey: z.string(),
  fieldType: z.string(),
  value: z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.array(z.string()),
    z.null(),
  ]),
  updatedBy: z.string().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type ProjectCustomFieldValue = z.infer<
  typeof projectCustomFieldValueSchema
>

const baseLayoutEntitySchema = z.enum(['project', 'goal', 'work-item'])
const customModuleLayoutEntitySchema = z
  .string()
  .regex(/^custom-module:[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/)
export type LayoutEntity =
  'project' | 'goal' | 'work-item' | `custom-module:${string}`
export const layoutEntitySchema = z.union([
  baseLayoutEntitySchema,
  customModuleLayoutEntitySchema,
]) as z.ZodType<LayoutEntity>

export function isCustomModuleLayoutEntity(entity: string): boolean {
  return entity.startsWith('custom-module:')
}

export function customModuleKeyFromLayoutEntity(entity: string): string | null {
  if (!isCustomModuleLayoutEntity(entity)) return null
  const key = entity.slice('custom-module:'.length)
  return key.length > 0 ? key : null
}

export const layoutFieldSchema = z.object({
  fieldKey: z.string(),
  width: z.union([z.literal(1), z.literal(2)]),
  visible: z.boolean(),
})
export type LayoutField = z.infer<typeof layoutFieldSchema>

export const layoutSectionSchema = z.object({
  key: z.string(),
  title: z.string(),
  columns: z.union([z.literal(1), z.literal(2)]),
  fields: z.array(layoutFieldSchema),
})
export type LayoutSection = z.infer<typeof layoutSectionSchema>

export const layoutConditionSchema = z.object({
  fieldKey: z.string(),
  op: z.enum(['equals', 'not-equals', 'in', 'is-empty', 'is-not-empty']),
  value: z.union([z.string(), z.array(z.string())]).optional(),
})
export type LayoutCondition = z.infer<typeof layoutConditionSchema>

export const layoutEffectSchema = z.object({
  fieldKey: z.string(),
  effect: z.enum(['show', 'hide', 'require', 'disable']),
})
export type LayoutEffect = z.infer<typeof layoutEffectSchema>

export const layoutRuleSchema = z.object({
  key: z.string(),
  when: z.array(layoutConditionSchema),
  then: z.array(layoutEffectSchema),
})
export type LayoutRule = z.infer<typeof layoutRuleSchema>

export const layoutSchema = z.object({
  object: z.literal('projects.layout'),
  id: z.string().nullable(),
  entity: layoutEntitySchema,
  workItemTypeId: z.string().nullable(),
  name: z.string(),
  version: z.number(),
  isDefault: z.boolean(),
  builtIn: z.boolean(),
  sections: z.array(layoutSectionSchema),
  rules: z.array(layoutRuleSchema),
})
export type Layout = z.infer<typeof layoutSchema>

export type DependencyConflictMode = 'off' | 'advisory' | 'strict'

export const projectSchema = z.object({
  identity: projectIdentitySchema.optional(),
  object: z.literal('projects.project'),
  id: z.string(),
  tenantId: z.string(),
  name: z.string(),
  key: z.string(),
  slug: z.string(),
  description: z.string().nullable(),
  leadUserId: z.string().nullable(),
  leadMembershipId: z.string().nullable(),
  visibility: projectVisibilitySchema.default('organization'),
  status: projectStatusSchema,
  health: projectHealthSchema,
  priority: projectPrioritySchema,
  dependencyConflictMode: z.enum(['off', 'advisory', 'strict']).optional(),
  defaultDependencySatisfiedWhen: z
    .enum(['completed', 'merged', 'deployed', 'accepted'])
    .optional(),
  updateCadence: z
    .enum(['off', 'weekly', 'biweekly', 'monthly'])
    .default('off'),
  updateStale: z.boolean().default(false),
  nextUpdateDue: z.number().nullable().default(null),
  startDate: z.number().nullable(),
  targetDate: z.number().nullable(),
  startDatePrecision: datePrecisionSchema,
  targetDatePrecision: datePrecisionSchema,
  revision: z.number().int().nonnegative(),
  nextIssueNumber: z.number(),
  customerId: z.string().nullable(),
  defaultWorkItemTypeId: z.string().nullable(),
  position: z.number(),
  archivedAt: z.number().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
  memberCount: z.number(),
  customFields: z.array(projectCustomFieldValueSchema),
})
export type Project = z.infer<typeof projectSchema>

export const projectOverviewSchema = z.object({
  object: z.literal('projects.project-overview'),
  schemaVersion: z.literal(1),
  project: projectSchema,
  teams: z.array(
    z.object({
      teamId: z.string(),
      key: z.string(),
      name: z.string(),
      role: z.enum(['lead', 'contributor']),
    })
  ),
  members: z.array(z.object({ userId: z.string(), role: z.string() })),
  collaborators: z.array(
    z.object({ membershipId: z.string(), role: z.string() })
  ),
  labels: z.array(labelSchema),
  progress: projectProgressSchema,
  initiatives: z.array(initiativeSummarySchema).default([]),
  blockers: z
    .array(
      z.object({
        id: z.string(),
        projectId: z.string(),
        blockedByProjectId: z.string(),
        createdAt: z.number(),
        blockedBy: z.object({
          id: z.string(),
          key: z.string(),
          name: z.string(),
          slug: z.string().optional(),
          status: z.string(),
          health: z.string(),
        }),
      })
    )
    .default([]),
  recentActivity: z.array(
    z.object({
      id: z.string(),
      eventType: z.string(),
      actorType: z.string(),
      actorId: z.string().nullable(),
      metadata: z.record(z.string(), z.unknown()),
      createdAt: z.number(),
    })
  ),
  /** Total records behind each bounded array, so callers can show "+N more". */
  totals: z.object({
    teams: z.number(),
    members: z.number(),
    collaborators: z.number(),
    labels: z.number(),
    initiatives: z.number().default(0),
    blockedIssues: z.number().default(0),
    blockers: z.number().default(0),
  }),
})
export type ProjectOverview = z.infer<typeof projectOverviewSchema>

export const projectLabelListSchema = createListSchema(labelSchema)
export interface SetProjectLabelsInput {
  labelIds: string[]
  expectedRevision?: number
}

export { shippedStateSchema, type ShippedState } from './types/shipped.js'
export * from './types/issue-claims.js'
import { issueClaimSchema } from './types/issue-claims.js'
import { shippedStateSchema } from './types/shipped.js'

export const issueSchema = z.object({
  /** Closing writes: the sessions that keep running on the Issue's Runs. */
  runningSessions: z
    .array(
      z.object({
        executionId: z.string(),
        runId: z.string(),
        role: z.string().nullable(),
        title: z.string().nullable(),
      })
    )
    .optional(),
  /** Closing writes: the Runs that had nothing left to do and closed with it. */
  closedRuns: z.array(closedRunSchema).optional(),
  scheduleWarning: z.literal('dependency-date-conflict').optional(),
  /** Status writes: the change went against dependency order; the open predecessors by type. */
  dependencyWarning: dependencyOrderWarningSchema.optional(),
  writingWarnings: z.array(z.string()).optional(),
  /** Single-Issue reads: live agent claims on this Issue. */
  claims: z.array(issueClaimSchema).optional(),
  /** Single-Issue reads: the branch name in the project's configured format. */
  branchName: z.string().optional(),
  /** Single-Issue reads: whether the work reached staging or production. */
  shipped: shippedStateSchema.optional(),
  externalWorkItems: z.array(externalTrackingReferenceSchema).optional(),
  object: z.literal('projects.issue'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string().nullable(),
  teamId: z.string().optional(),
  projectKey: z.string(),
  number: z.number(),
  identifier: z.string(),
  title: z.string(),
  summary: z.string().max(280).nullable().optional(),
  description: z.string().nullable(),
  status: workflowStateKeySchema,
  typeKey: z.string(),
  workKind: workKindSchema.nullable().optional(),
  type: workItemTypeSchema.nullable(),
  state: workflowStateSchema.nullable(),
  goal: goalSchema.nullable(),
  taskListId: z.string().nullable(),
  cycleId: z.string().nullable(),
  releaseId: z.string().nullable().optional(),
  introducedInReleaseId: z.string().nullable().optional(),
  customFields: z.array(customFieldValueSchema),
  priority: issuePrioritySchema,
  assigneeUserId: z.string().nullable(),
  creatorUserId: z.string().nullable(),
  parentIssueId: z.string().nullable(),
  estimate: z.number().nullable(),
  dueDate: z.number().nullable(),
  plannedStartDate: z.number().nullable(),
  plannedFinishDate: z.number().nullable(),
  plannedDurationMinutes: z.number().nullable(),
  percentComplete: z.number().int().min(0).max(100).nullable(),
  blocked: z.boolean(),
  relationCount: z.number(),
  dependencyCount: z.number(),
  position: z.number(),
  revision: z.number().int().default(0),
  labels: z.array(labelSchema),
  commentCount: z.number(),
  subIssueCount: z.number(),
  startedAt: z.number().nullable(),
  completedAt: z.number().nullable(),
  canceledAt: z.number().nullable(),
  archivedAt: z.number().nullable().optional(),
  creatorActorType: z.enum(['user', 'agent', 'system']).optional(),
  descriptionProvenance: z.enum(['untrusted-external']).nullable().optional(),
  creatorActorId: z.string().nullable().optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type Issue = z.infer<typeof issueSchema>

export const DEVELOPMENT_LINK_KINDS = [
  'branch',
  'pull-request',
  'commit',
  'deploy',
  'deployment',
] as const
export const developmentLinkKindSchema = z.enum(DEVELOPMENT_LINK_KINDS)
export const DEVELOPMENT_LINK_STATES = [
  'open',
  'merged',
  'closed',
  'succeeded',
  'failed',
] as const
export const developmentLinkStateSchema = z.enum(DEVELOPMENT_LINK_STATES)
export const developmentLinkSchema = z.object({
  object: z.literal('development-link'),
  id: z.string(),
  tenantId: z.string(),
  workItemId: z.string(),
  kind: developmentLinkKindSchema,
  url: z.url(),
  label: z.string().nullable(),
  externalId: z.string().nullable(),
  state: developmentLinkStateSchema.nullable(),
  runId: z.string().nullable(),
  executionId: z.string().nullable().default(null),
  repositoryId: z.string().nullable(),
  codePullRequestId: z.string().nullable().default(null),
  tier: z.enum(['closing', 'non-closing', 'relation']).nullable().default(null),
  referenceSource: z.string().nullable().default(null),
  metadata: z.record(z.string(), z.unknown()).nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export const developmentLinkListSchema = createListSchema(developmentLinkSchema)
export type DevelopmentLink = z.infer<typeof developmentLinkSchema>
export type CreateDevelopmentLinkInput = {
  executionId?: string | null
  kind: z.infer<typeof developmentLinkKindSchema>
  url: string
  label?: string | null
  externalId?: string | null
  state?: z.infer<typeof developmentLinkStateSchema> | null
  runId?: string | null
  repositoryId?: string | null
  metadata?: Record<string, unknown> | null
  /** Manual links default to relation, which never fires automations. */
  tier?: 'closing' | 'non-closing' | 'relation'
}
export type UpdateDevelopmentLinkInput = {
  executionId?: string | null
  label?: string | null
  state?: z.infer<typeof developmentLinkStateSchema> | null
  runId?: string | null
  repositoryId?: string | null
  metadata?: Record<string, unknown> | null
  tier?: 'closing' | 'non-closing' | 'relation'
}

export type IssueActor = {
  type: 'user' | 'agent' | 'system'
  id?: string | null
}
export const issueEventSchema = z.object({
  actorType: z.enum(['user', 'agent', 'system']).optional(),
  actorId: z.string().nullable().optional(),
  object: z.literal('projects.issue-event'),
  id: z.string(),
  issueId: z.string(),
  actorUserId: z.string().nullable(),
  type: z.string(),
  fromValue: z.string().nullable(),
  toValue: z.string().nullable(),
  /** Names of the records `fromValue` and `toValue` point at, on filtered reads. */
  fromName: z.string().nullable().optional(),
  toName: z.string().nullable().optional(),
  metadata: z.record(z.string(), z.unknown()).nullable().optional(),
  createdAt: z.number(),
})
export type IssueEvent = z.infer<typeof issueEventSchema>

export const ISSUE_RELATION_TYPES = ['relates-to', 'duplicates'] as const
export const issueRelationTypeSchema = z.enum(ISSUE_RELATION_TYPES)
export type IssueRelationType = z.infer<typeof issueRelationTypeSchema>

export const issueDependencyTypeSchema = z.enum(ISSUE_DEPENDENCY_TYPES)
export type IssueDependencyType = z.infer<typeof issueDependencyTypeSchema>

export const issueDependencySatisfiedWhenSchema = z.enum(
  ISSUE_DEPENDENCY_SATISFIED_WHEN
)
export type IssueDependencySatisfiedWhen = z.infer<
  typeof issueDependencySatisfiedWhenSchema
>

export const issueRelationSchema = z.object({
  object: z.literal('issue-relation'),
  id: z.string(),
  tenantId: z.string(),
  sourceIssueId: z.string(),
  targetIssueId: z.string(),
  type: issueRelationTypeSchema,
  directed: z.boolean(),
  createdBy: z.string().nullable(),
  createdAt: z.number(),
})
export type IssueRelation = z.infer<typeof issueRelationSchema>

export const issueDependencySchema = z.object({
  object: z.literal('issue-dependency'),
  id: z.string(),
  tenantId: z.string(),
  predecessorIssueId: z.string(),
  successorIssueId: z.string(),
  type: issueDependencyTypeSchema,
  lagMinutes: z.number(),
  satisfiedWhen: issueDependencySatisfiedWhenSchema,
  createdBy: z.string().nullable(),
  createdAt: z.number(),
})
export type IssueDependency = z.infer<typeof issueDependencySchema>

export const issueDependencyViewSchema = z.object({
  predecessors: z.array(issueDependencySchema),
  successors: z.array(issueDependencySchema),
})
export type IssueDependencyView = z.infer<typeof issueDependencyViewSchema>

export const projectDependencySummarySchema = z.object({
  id: z.string(),
  key: z.string(),
  name: z.string(),
  slug: z.string().optional(),
  status: z.string(),
  health: z.string(),
})
export type ProjectDependencySummary = z.infer<
  typeof projectDependencySummarySchema
>

export const projectDependencySchema = z.object({
  object: z.literal('projects.project-dependency'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  blockedByProjectId: z.string(),
  createdByUserId: z.string().nullable().optional(),
  createdAt: z.number(),
  blockedByProject: projectDependencySummarySchema.optional(),
  project: projectDependencySummarySchema.optional(),
})
export type ProjectDependency = z.infer<typeof projectDependencySchema>

export const projectDependencyListSchema = z.object({
  object: z.literal('projects.project-dependency-list'),
  items: z.array(projectDependencySchema),
  blockers: z.array(projectDependencySchema).optional(),
  blocking: z.array(projectDependencySchema).optional(),
  total: z.number(),
})
export type ProjectDependencyList = z.infer<typeof projectDependencyListSchema>

export const addProjectDependencyInputSchema = z.object({
  blockedByProjectId: z.string(),
})
export type AddProjectDependencyInput = z.infer<
  typeof addProjectDependencyInputSchema
>

export const scheduleConstraintSchema = z.object({
  issueId: z.string(),
  identifier: z.string(),
  type: issueDependencyTypeSchema,
  lagMinutes: z.number(),
})
export type ScheduleConstraint = z.infer<typeof scheduleConstraintSchema>

export const scheduleSuggestionSchema = z.object({
  earliestStart: z.number().nullable(),
  earliestFinish: z.number().nullable(),
  constrainedBy: z.array(scheduleConstraintSchema),
})
export type ScheduleSuggestion = z.infer<typeof scheduleSuggestionSchema>

export const GANTT_ZOOMS = ['day', 'week', 'month'] as const
export const ganttZoomSchema = z.enum(GANTT_ZOOMS)
export type GanttZoom = z.infer<typeof ganttZoomSchema>

export const GANTT_ROW_KINDS = [
  'goal',
  'task-list',
  'work-item',
  'sub-item',
] as const
export const ganttRowKindSchema = z.enum(GANTT_ROW_KINDS)
export type GanttRowKind = z.infer<typeof ganttRowKindSchema>

export const ganttRowSchema = z.object({
  object: z.literal('gantt-row'),
  id: z.string(),
  kind: ganttRowKindSchema,
  parentRowId: z.string().nullable(),
  issueId: z.string().nullable(),
  name: z.string(),
  plannedStart: z.number().nullable(),
  plannedFinish: z.number().nullable(),
  actualStart: z.number().nullable(),
  actualFinish: z.number().nullable(),
  percentComplete: z.number(),
  isCritical: z.boolean(),
})
export type GanttRow = z.infer<typeof ganttRowSchema>

export const ganttEdgeSchema = z.object({
  object: z.literal('gantt-edge'),
  id: z.string(),
  predecessorIssueId: z.string(),
  successorIssueId: z.string(),
  type: issueDependencyTypeSchema,
  lagMinutes: z.number(),
})
export type GanttEdge = z.infer<typeof ganttEdgeSchema>

export const ganttSchema = z.object({
  object: z.literal('gantt'),
  rows: z.array(ganttRowSchema),
  edges: z.array(ganttEdgeSchema),
  criticalIssueIds: z.array(z.string()),
  holidayDates: z.array(z.iso.date()),
  range: z.object({
    start: z.number().nullable(),
    end: z.number().nullable(),
  }),
  slack: z.array(
    z.object({
      issueId: z.string(),
      earliestFinish: z.number(),
      latestFinish: z.number(),
    })
  ),
})
export type Gantt = z.infer<typeof ganttSchema>

export const baselineSchema = z.object({
  object: z.literal('projects.baseline'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  name: z.string(),
  capturedBy: z.string().nullable(),
  capturedAt: z.number(),
  note: z.string().nullable(),
  itemCount: z.number(),
})
export type Baseline = z.infer<typeof baselineSchema>

export const baselineItemSchema = z.object({
  object: z.literal('projects.baseline-item'),
  id: z.string(),
  baselineId: z.string(),
  issueId: z.string(),
  plannedStartDate: z.number().nullable(),
  plannedFinishDate: z.number().nullable(),
  plannedDurationMinutes: z.number().nullable(),
  status: z.string(),
})
export type BaselineItem = z.infer<typeof baselineItemSchema>

export const baselineDetailSchema = baselineSchema.extend({
  items: z.array(baselineItemSchema),
})
export type BaselineDetail = z.infer<typeof baselineDetailSchema>

export const baselineComparisonItemSchema = z.object({
  object: z.literal('baseline-comparison-item'),
  issueId: z.string(),
  identifier: z.string(),
  baselineStart: z.number().nullable(),
  baselineFinish: z.number().nullable(),
  currentStart: z.number().nullable(),
  currentFinish: z.number().nullable(),
  startVarianceMinutes: z.number().nullable(),
  finishVarianceMinutes: z.number().nullable(),
})
export type BaselineComparisonItem = z.infer<
  typeof baselineComparisonItemSchema
>

export const baselineComparisonSchema = z.object({
  object: z.literal('baseline-comparison'),
  baselineId: z.string(),
  projectId: z.string(),
  items: z.array(baselineComparisonItemSchema),
})
export type BaselineComparison = z.infer<typeof baselineComparisonSchema>

export const commentSchema = z.object({
  object: z.literal('projects.comment'),
  id: z.string(),
  tenantId: z.string(),
  issueId: z.string(),
  authorUserId: z.string().nullable(),
  actorType: z.string().nullable().optional(),
  actorId: z.string().nullable().optional(),
  body: z.string(),
  contentFormat: z.string().optional(),
  content: z.unknown().optional(),
  contentSchemaVersion: z.number().nullable().optional(),
  reactions: reactionsFieldSchema,
  /** Set on comments imported from another tool: historical author and time, never a 876 user. */
  importedFrom: z
    .object({
      provider: z.string(),
      label: z.string(),
      authorName: z.string().nullable(),
      authorEmail: z.string().nullable(),
      matchedUserId: z.string().nullable(),
      originalCreatedAt: z.number().nullable(),
    })
    .nullable()
    .optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type Comment = z.infer<typeof commentSchema>

export const presetSchema = z.object({
  key: z.enum(['software-development', 'business-operations', 'general']),
  name: z.string(),
  workItemTypes: z.array(
    z.object({
      key: z.string(),
      name: z.string(),
      iconKey: z.string(),
      color: z.string(),
      hierarchyLevel: z.number(),
      isDefault: z.boolean(),
      position: z.number(),
    })
  ),
  workflowStates: z.array(
    z.object({
      key: z.string(),
      name: z.string(),
      category: z.string(),
      color: z.string(),
      isDefault: z.boolean(),
      position: z.number(),
    })
  ),
  customFields: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      fieldType: z.string(),
      position: z.number(),
    })
  ),
})
export type Preset = z.infer<typeof presetSchema>

export const deletedSchema = z.object({
  object: z.string(),
  id: z.string(),
  deleted: z.literal(true),
})
export type Deleted = z.infer<typeof deletedSchema>

export const listEnvelopeSchema = z.object({
  object: z.literal('list'),
  data: z.array(z.unknown()),
  has_more: z.boolean(),
  total_count: z.number().nullable(),
  url: z.string(),
})

export const tenantListSchema = createListSchema(tenantSchema)
export type TenantList = z.infer<typeof tenantListSchema>

export const projectListSchema = createListSchema(projectSchema)
export type ProjectList = z.infer<typeof projectListSchema>

export const projectMemberListSchema = createListSchema(projectMemberSchema)
export type ProjectMemberList = z.infer<typeof projectMemberListSchema>

export const issueListSchema = createListSchema(issueSchema)
export type IssueList = z.infer<typeof issueListSchema>
export const bulkIssueListSchema = z.object({
  object: z.literal('list'),
  data: z.array(issueSchema),
})

export const issueEventListSchema = createListSchema(issueEventSchema)
export type IssueEventList = z.infer<typeof issueEventListSchema>

export const issueRelationListSchema = createListSchema(issueRelationSchema)
export type IssueRelationList = z.infer<typeof issueRelationListSchema>

export const markDuplicateResultSchema = z.object({
  relation: issueRelationSchema,
  duplicate: z.object({
    id: z.string(),
    identifier: z.string(),
    status: z.string(),
    revision: z.number(),
  }),
  canonical: z.object({
    id: z.string(),
    identifier: z.string(),
  }),
  statusChanged: z.boolean(),
  canceledStateKey: z.string().nullable(),
})
export type MarkDuplicateResult = z.infer<typeof markDuplicateResultSchema>

export const issueCheckSchema = z.object({
  object: z.literal('issue.check'),
  valid: z.literal(true),
})
export type IssueCheck = z.infer<typeof issueCheckSchema>

export const reorderIssueResultSchema = z.object({
  issue: issueSchema,
  renumbered: z.boolean(),
})
export type ReorderIssueResult = z.infer<typeof reorderIssueResultSchema>

export const commentListSchema = createListSchema(commentSchema)
export type CommentList = z.infer<typeof commentListSchema>

export const labelListSchema = createListSchema(labelSchema)
export type LabelList = z.infer<typeof labelListSchema>
export const captureListSchema = createListSchema(captureSchema)
export type CaptureList = z.infer<typeof captureListSchema>

export const workItemTypeListSchema = createListSchema(workItemTypeSchema)
export type WorkItemTypeList = z.infer<typeof workItemTypeListSchema>

export const workflowStateListSchema = createListSchema(workflowStateSchema)
export type WorkflowStateList = z.infer<typeof workflowStateListSchema>

export const goalListSchema = createListSchema(goalSchema)
export type GoalList = z.infer<typeof goalListSchema>

export const taskListListSchema = createListSchema(taskListSchema)
export type TaskListList = z.infer<typeof taskListListSchema>

export const cycleListSchema = createListSchema(cycleSchema)
export type CycleList = z.infer<typeof cycleListSchema>

export const releaseListSchema = createListSchema(releaseSchema)
export type ReleaseList = z.infer<typeof releaseListSchema>

export const customFieldListSchema = createListSchema(customFieldSchema)
export type CustomFieldList = z.infer<typeof customFieldListSchema>

export const customFieldValueListSchema = createListSchema(
  customFieldValueSchema
)
export type CustomFieldValueList = z.infer<typeof customFieldValueListSchema>

export const projectCustomFieldListSchema = createListSchema(
  projectCustomFieldSchema
)
export type ProjectCustomFieldList = z.infer<
  typeof projectCustomFieldListSchema
>

export const projectCustomFieldValueListSchema = createListSchema(
  projectCustomFieldValueSchema
)
export type ProjectCustomFieldValueList = z.infer<
  typeof projectCustomFieldValueListSchema
>

export const layoutListSchema = createListSchema(layoutSchema)
export type LayoutList = z.infer<typeof layoutListSchema>

export const baselineListSchema = createListSchema(baselineSchema)
export type BaselineList = z.infer<typeof baselineListSchema>

export const workflowTransitionSchema = z.object({
  object: z.literal('projects.workflow-transition'),
  id: z.string(),
  workItemTypeId: z.string().nullable(),
  fromStateKey: z.string().nullable(),
  toStateKey: z.string(),
  name: z.string(),
  requiredPermission: z.string().nullable(),
  requiredFieldKeys: z.array(z.string()),
  fieldCriteria: z.array(layoutConditionSchema).optional(),
  requiresComment: z.boolean(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type WorkflowTransition = z.infer<typeof workflowTransitionSchema>

export const workflowBlueprintSchema = z.object({
  object: z.literal('projects.workflow-blueprint'),
  workItemTypeId: z.string(),
  updatedAt: z.number().nullable(),
  transitions: z.array(workflowTransitionSchema),
})
export type WorkflowBlueprint = z.infer<typeof workflowBlueprintSchema>

export const automationDateFieldSchema = z.enum([
  'issue.dueDate',
  'issue.plannedStartDate',
  'issue.plannedFinishDate',
  'goal.startDate',
  'goal.targetDate',
  'project.startDate',
  'project.targetDate',
])
export const automationDateOffsetSchema = z.strictObject({
  field: automationDateFieldSchema,
  days: z.number().int().min(-365).max(365),
})
export type AutomationDateOffset = z.infer<typeof automationDateOffsetSchema>

export const automationTriggerSchema = z.enum([
  'work-item.created',
  'work-item.updated',
  'work-item.property-changed',
  'work-item.state-changed',
  'development.branch.created',
  'development.branch.copied',
  'development.pull-request.drafted',
  'development.pull-request.opened',
  'development.pull-request.ready',
  'development.pull-request.review-requested',
  'development.pull-request.approved',
  'development.pull-request.changes-requested',
  'development.pull-request.ready-for-merge',
  'development.pull-request.checks-passed',
  'development.pull-request.checks-failed',
  'development.pull-request.merged',
  'development.pull-request.closed',
  'development.commit.default-branch',
  'delivery.finalized',
  'run.completed',
  'execution.started',
  'execution.completed',
  'execution.failed',
  'execution.canceled',
  'execution.interrupted',
  'execution.quota-exhausted',
  'execution.killed',
  'goal.completed',
  'due-date.approaching',
  'date-offset',
  'time-entry.submitted',
  'budget.threshold-reached',
  'custom-record.created',
  'custom-record.updated',
  'custom-record.property-changed',
  'custom-record.button-pressed',
  'custom-record.status-changed',
])
export type AutomationTrigger = z.infer<typeof automationTriggerSchema>

export const automationActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('no-action') }),
  z.object({
    type: z.literal('assign-github-actor'),
    overwrite: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('set-field'),
    fieldKey: z.string(),
    value: z.union([
      z.string(),
      z.array(z.string()),
      z.number(),
      z.boolean(),
      z.null(),
    ]),
  }),
  z.object({ type: z.literal('assign'), userId: z.string() }),
  z.object({ type: z.literal('add-label'), label: z.string() }),
  z.object({ type: z.literal('remove-label'), label: z.string() }),
  z.object({
    type: z.literal('create-reminder'),
    title: z.string().optional(),
    remindAt: z.number().optional(),
    offsetMinutesBeforeDue: z.number().optional(),
  }),
  z
    .object({
      type: z.literal('create-event'),
      title: z.string(),
      description: z.string().nullable().optional(),
      startsAt: z.number().int().nonnegative().optional(),
      daysFromNow: z.number().int().nonnegative().max(100000).optional(),
      endsAt: z.number().int().nonnegative().nullable().optional(),
    })
    .refine(
      (action) =>
        (action.startsAt === undefined) !== (action.daysFromNow === undefined),
      { message: 'Specify exactly one of startsAt or daysFromNow' }
    ),
  z.object({
    type: z.literal('notify'),
    userId: z.string(),
    kind: z.string().optional(),
    title: z.string(),
  }),
  z.object({ type: z.literal('call-webhook'), url: z.string() }),
  z.object({
    type: z.literal('create-sub-item'),
    title: z.string(),
    typeKey: z.string().optional(),
    assigneeUserId: z.string().nullable().optional(),
  }),
])
export type AutomationAction = z.infer<typeof automationActionSchema>

export const branchMatcherSchema = z.object({
  type: z.enum(['exact', 'regex']),
  value: z.string(),
})
export const developmentConditionsSchema = z.object({
  targetBranch: branchMatcherSchema.optional(),
  sourceBranch: branchMatcherSchema.optional(),
  repositoryId: z.string().optional(),
  draft: z.boolean().optional(),
})
export type DevelopmentConditions = z.infer<typeof developmentConditionsSchema>
export const automationRuleModeSchema = z.enum(['active', 'shadow'])

export const automationRuleSchema = z.object({
  object: z.literal('projects.automation-rule'),
  id: z.string(),
  projectId: z.string().nullable(),
  name: z.string(),
  enabled: z.boolean(),
  trigger: automationTriggerSchema,
  dateOffset: automationDateOffsetSchema.nullable().optional(),
  conditions: z.array(layoutConditionSchema),
  actions: z.array(automationActionSchema),
  hasWebhookSecret: z.boolean(),
  mode: automationRuleModeSchema.default('active'),
  priority: z.number().default(0),
  teamId: z.string().nullable().default(null),
  developmentConditions: developmentConditionsSchema.default({}),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type AutomationRule = z.infer<typeof automationRuleSchema>

export const automationRuleListSchema = createListSchema(automationRuleSchema)
export type AutomationRuleList = z.infer<typeof automationRuleListSchema>

export const automationRunSchema = z.object({
  object: z.literal('projects.automation-run'),
  id: z.string(),
  ruleId: z.string(),
  eventId: z.string(),
  status: z.enum(['succeeded', 'failed', 'skipped', 'SHADOW_ONLY']),
  errorCode: z.string().nullable(),
  attempt: z.number(),
  responseCode: z.number().nullable(),
  deliveryId: z.string().nullable().default(null),
  issueId: z.string().nullable().default(null),
  selectedReason: z.string().nullable().default(null),
  skipReason: z.string().nullable().default(null),
  startedAt: z.number(),
  finishedAt: z.number(),
  durationMs: z.number(),
})
export type AutomationRun = z.infer<typeof automationRunSchema>

export const automationRunListSchema = createListSchema(automationRunSchema)
export type AutomationRunList = z.infer<typeof automationRunListSchema>

export const automationTestSchema = z.object({
  object: z.literal('projects.automation-test'),
  ruleId: z.string(),
  subjectType: z.string(),
  subjectId: z.string(),
  matched: z.boolean(),
  scheduledAt: z.number().int().nullable().optional(),
  conditions: z.array(
    z.object({ fieldKey: z.string(), op: z.string(), matched: z.boolean() })
  ),
  plannedActions: z.array(z.object({ type: z.string() })),
})
export type AutomationTest = z.infer<typeof automationTestSchema>

const ruleSelectionSchema = z.object({
  selectedRuleId: z.string().nullable(),
  noAction: z.boolean(),
  reason: z.string(),
  candidates: z.array(
    z.object({
      ruleId: z.string(),
      rank: z.number().nullable(),
      matched: z.boolean(),
      reason: z.string(),
    })
  ),
})
/** Result of evaluating a sample event against saved rules; nothing is written. */
export const automationPreviewSchema = z.object({
  object: z.literal('projects.automation-preview'),
  trigger: automationTriggerSchema,
  active: ruleSelectionSchema,
  shadow: ruleSelectionSchema,
})
export type AutomationPreview = z.infer<typeof automationPreviewSchema>

/** Why a person got an Inbox item. One reason per item. */
export const NOTIFICATION_REASONS = [
  'mention',
  'assigned',
  'review-requested',
  'comment-on-followed',
  'status-on-followed',
  'due-soon',
  'decision-waiting',
  'agent-needs-you',
  'agent-failed',
  'agent-review',
  'triage',
  'request',
  'automation',
  'system',
] as const
export const notificationReasonSchema = z.enum(NOTIFICATION_REASONS)
export type NotificationReason = z.infer<typeof notificationReasonSchema>

export const NOTIFICATION_STATES = ['inbox', 'done', 'snoozed'] as const
export const notificationStateSchema = z.enum(NOTIFICATION_STATES)
export type NotificationState = z.infer<typeof notificationStateSchema>

export const notificationSchema = z.object({
  href: z.string().optional(),
  object: z.literal('projects.notification'),
  id: z.string(),
  userId: z.string(),
  kind: z.string(),
  category: z.enum(['code', 'activity']).optional(),
  reason: notificationReasonSchema,
  /** Who caused it: a person, an agent Execution or an automation rule. */
  actorType: z.enum(['user', 'agent', 'automation']).nullable(),
  actorId: z.string().nullable(),
  groupKey: z.string().nullable(),
  title: z.string(),
  subjectType: z.string().nullable(),
  subjectId: z.string().nullable(),
  /** Null again once a snooze has run out. */
  readAt: z.number().nullable(),
  /** Set when the item is done; it then leaves the Inbox. */
  archivedAt: z.number().nullable(),
  snoozedUntil: z.number().nullable(),
  createdAt: z.number(),
})
export type Notification = z.infer<typeof notificationSchema>

/** One Inbox row: the latest item of a group, with how many items the group holds. */
export const notificationGroupSchema = notificationSchema.extend({
  count: z.number().int().positive(),
  unreadCount: z.number().int().nonnegative(),
})
export type NotificationGroup = z.infer<typeof notificationGroupSchema>

export const notificationListSchema = createListSchema(notificationGroupSchema)
export type NotificationList = z.infer<typeof notificationListSchema>

export const notificationCountsSchema = z.object({
  object: z.literal('projects.notification-counts'),
  /** Inbox items that ask the person to act. */
  needsAction: z.number().int().nonnegative(),
  unread: z.number().int().nonnegative(),
})
export type NotificationCounts = z.infer<typeof notificationCountsSchema>

export const notificationBulkResultSchema = z.object({
  object: z.literal('projects.notification-bulk-result'),
  updated: z.number().int().nonnegative(),
})
export type NotificationBulkResult = z.infer<
  typeof notificationBulkResultSchema
>

export interface ListNotificationsQuery {
  /** Defaults to the Inbox. */
  state?: NotificationState
  reason?: NotificationReason
  /** The id of the last row of the previous page. */
  cursor?: string
  limit?: number
}

export interface MarkNotificationsDoneInput {
  reason?: NotificationReason
  kind?: string
  groupKey?: string
}

export const presetListSchema = z.array(presetSchema)
export type PresetList = z.infer<typeof presetListSchema>

export interface EnsureTenantInput {
  organizationId: string
}

export interface ListProjectsQuery {
  status?: ProjectStatus
  visibility?: ProjectVisibility
  lead?: string
  q?: string
  includeArchived?: boolean
  limit?: number
  startingAfter?: string
  endingBefore?: string
}

export interface CreateProjectInput {
  dependencyConflictMode?: DependencyConflictMode
  defaultDependencySatisfiedWhen?: IssueDependencySatisfiedWhen
  identity?: ManualProjectIdentity | null
  leadTeamId?: string
  name: string
  key?: string
  description?: string | null
  leadUserId?: string | null
  visibility?: ProjectVisibility
  status?: ProjectStatus
  health?: ProjectHealth
  priority?: ProjectPriority
  startDate?: number | null
  targetDate?: number | null
  startDatePrecision?: DatePrecision
  targetDatePrecision?: DatePrecision
  customerId?: string | null
  defaultWorkItemTypeId?: string | null
  position?: number
}

export interface UpdateProjectInput {
  /** Archive (true) or restore (false) without deleting any records. */
  archived?: boolean
  dependencyConflictMode?: DependencyConflictMode
  defaultDependencySatisfiedWhen?: IssueDependencySatisfiedWhen
  /** Rejected with 409 `projects/project-revision-conflict` when stale. */
  expectedRevision?: number
  identity?: ManualProjectIdentity | null
  /** Upload a logo or pass null to remove it. Omit to keep the current logo. */
  logo?: ProjectLogoUpload | null
  identityObservation?: ProjectIdentityObservation
  refreshIdentity?: true
  name?: string
  key?: string
  description?: string | null
  leadUserId?: string | null
  visibility?: ProjectVisibility
  status?: ProjectStatus
  health?: ProjectHealth
  priority?: ProjectPriority
  startDate?: number | null
  targetDate?: number | null
  startDatePrecision?: DatePrecision
  targetDatePrecision?: DatePrecision
  customerId?: string | null
  defaultWorkItemTypeId?: string | null
  position?: number
}

export interface AddProjectMemberInput {
  userId: string
  role?: ProjectMemberRole
}

export interface ListIssuesQuery extends ResourceViewListParams {
  /** true: `filter` narrows a saved view instead of replacing its conditions. */
  keepViewFilter?: boolean
  statusIds?: string[]
  github?: 'linked' | 'not-linked' | 'open' | 'closed'
  project?: string
  teamId?: string
  goalId?: string
  cycleId?: string
  releaseId?: string
  workKind?: WorkKind | WorkKind[]
  status?: WorkflowStateKey | WorkflowStateKey[]
  priority?: IssuePriority | IssuePriority[] | string | string[]
  assignee?: string
  label?: string | string[]
  parent?: string
  q?: string
  updatedSince?: number
  includeDeleted?: boolean
  includeArchived?: boolean
  creator?: string
  /** true: only Issues with a live agent claim; false: only unclaimed Issues. */
  claimed?: boolean
  order?: IssueOrder
  limit?: number
  startingAfter?: string
  endingBefore?: string
}

export type IssueSelectionSource = {
  issueRef: string
  relationship: 'related' | 'child'
  draftId: string
}

export interface CreateIssueInput {
  selectionSource?: IssueSelectionSource
  /** Consume a private Issue draft using its currently reviewed revision. */
  savedDraft?: { id: string; revision: number }
  actor?: IssueActor
  /** Apply an Issue template; omitted uses the Team's opt-in default template. */
  templateId?: string
  projectId?: string | null
  teamId?: string
  title: string
  summary?: string | null
  description?: string | null
  status?: WorkflowStateKey
  typeKey?: string
  workKind?: WorkKind | null
  goalId?: string | null
  taskListId?: string | null
  cycleId?: string | null
  releaseId?: string | null
  introducedInReleaseId?: string | null
  priority?: IssuePriority
  assigneeUserId?: string | null
  creatorUserId?: string | null
  parentIssueId?: string | null
  estimate?: number | null
  dueDate?: number | null
  plannedStartDate?: number | null
  plannedFinishDate?: number | null
  plannedDurationMinutes?: number | null
  percentComplete?: number | null
  labelIds?: string[]
  customFields?: SetCustomFieldValueInput[]
  position?: number
}

export interface UpdateIssueInput {
  actor?: IssueActor
  projectId?: string | null
  teamId?: string
  title?: string
  summary?: string | null
  description?: string | null
  status?: WorkflowStateKey
  typeKey?: string
  workKind?: WorkKind | null
  goalId?: string | null
  taskListId?: string | null
  cycleId?: string | null
  releaseId?: string | null
  introducedInReleaseId?: string | null
  priority?: IssuePriority
  assigneeUserId?: string | null
  creatorUserId?: string | null
  parentIssueId?: string | null
  estimate?: number | null
  dueDate?: number | null
  plannedStartDate?: number | null
  plannedFinishDate?: number | null
  plannedDurationMinutes?: number | null
  percentComplete?: number | null
  labelIds?: string[]
  customFields?: SetCustomFieldValueInput[]
  position?: number
  expectedRevision?: number
  actorUserId?: string | null
  /** Status changes against dependency order: ask refuses them for confirmation; proceed (default) saves and warns. */
  dependencyOrder?: DependencyOrderMode
}

export const bulkIssueOperationSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('set-status'),
    value: workflowStateKeySchema,
  }),
  z.strictObject({
    type: z.literal('set-priority'),
    value: issuePrioritySchema,
  }),
  z.strictObject({
    type: z.literal('set-assignee'),
    userId: z.string().trim().min(1).nullable(),
  }),
  z.strictObject({
    type: z.literal('set-project'),
    projectId: z.string().trim().min(1).nullable(),
  }),
  z.strictObject({
    type: z.literal('set-cycle'),
    cycleId: z.string().trim().min(1).nullable(),
  }),
  z.strictObject({
    type: z.literal('set-goal'),
    goalId: z.string().trim().min(1).nullable(),
  }),
  z.strictObject({
    type: z.literal('set-estimate'),
    estimate: z.number().int().min(0).max(100).nullable(),
  }),
  z.strictObject({
    type: z.literal('set-due-date'),
    dueDate: z.number().int().nullable(),
  }),
  z.strictObject({
    type: z.literal('add-label'),
    labelId: z.string().trim().min(1),
  }),
  z.strictObject({
    type: z.literal('remove-label'),
    labelId: z.string().trim().min(1),
  }),
  z.strictObject({
    type: z.literal('set-parent'),
    parentIssueId: z.string().trim().min(1).nullable(),
  }),
  z.strictObject({ type: z.literal('archive') }),
])

export const bulkUpdateIssuesInputSchema = z
  .strictObject({
    issueIds: z
      .array(z.string().trim().min(1))
      .min(1)
      .max(250)
      .refine(
        (ids) => new Set(ids).size === ids.length,
        'Issue IDs must be unique.'
      ),
    operations: z.array(bulkIssueOperationSchema).min(1).max(10),
    operationsByIssue: z
      .record(z.string(), z.array(bulkIssueOperationSchema).min(1).max(10))
      .optional(),
    expectedRevisions: z.record(z.string(), z.number().int().min(0)).optional(),
  })
  .refine(
    (body) =>
      !body.operationsByIssue ||
      (Object.keys(body.operationsByIssue).length === body.issueIds.length &&
        body.issueIds.every(
          (id) =>
            body.operationsByIssue?.[id] &&
            body.expectedRevisions?.[id] !== undefined
        )),
    'Per-issue operations require an operation and expected revision for every issue.'
  )

export type BulkIssueOperation = z.infer<typeof bulkIssueOperationSchema>
export type BulkUpdateIssuesInput = z.infer<typeof bulkUpdateIssuesInputSchema>

export interface CreateSubIssuesInput {
  titles: string[]
}

export interface ReorderIssueInput {
  beforeIssueRef?: string
  afterIssueRef?: string
}

export interface MarkDuplicateInput {
  canonicalIssueRef: string
  expectedRevision?: number
  actorUserId?: string | null
}

export interface CreateIssueRelationInput {
  targetIssueId: string
  type: IssueRelationType
  actorUserId?: string | null
}

export interface CreateIssueDependencyInput {
  predecessorIssueId: string
  successorIssueId: string
  type?: IssueDependencyType
  lagMinutes?: number
  satisfiedWhen?: IssueDependencySatisfiedWhen
  actorUserId?: string | null
}

export interface UpdateIssueDependencyInput {
  type?: IssueDependencyType
  lagMinutes?: number
  satisfiedWhen?: IssueDependencySatisfiedWhen
}

export interface CreateLabelInput {
  name: string
  color?: string
  description?: string | null
  parentId?: string | null
  isGroup?: boolean
}

export interface UpdateLabelInput {
  position?: number
  archived?: boolean
  name?: string
  color?: string
  description?: string | null
  /** Move into a group (or out with null). 409 when items would carry two children. */
  parentId?: string | null
  isGroup?: boolean
}

export interface UpdateLabelOptions extends RequestOptions {
  /** `keep-latest` removes older duplicate group children, with events. */
  resolve?: 'keep-latest'
}

export interface CreateCaptureInput {
  title: string
  body?: string | null
  projectId?: string | null
  source?: Capture['source']
  createdBy: string
}
export interface UpdateCaptureInput {
  title?: string
  body?: string | null
  projectId?: string | null
}
export interface PromoteCaptureInput {
  projectId: string
  typeKey?: string
  status?: string
  creatorUserId?: string | null
}

export interface ListCommentsQuery {
  order?: 'oldest' | 'newest'
  limit?: number
  startingAfter?: string
  endingBefore?: string
}

export interface CreateCommentInput {
  body?: string
  contentFormat?: 'markdown' | 'richdoc'
  content?: unknown
  authorUserId?: string
}

export interface UpdateCommentInput {
  body?: string
  contentFormat?: 'markdown' | 'richdoc'
  content?: unknown
}

export interface CreateWorkItemTypeInput {
  key: string
  name: string
  iconKey: string
  color: string
  hierarchyLevel?: number
  description?: string | null
  isDefault?: boolean
  position?: number
}

export interface UpdateWorkItemTypeInput {
  name?: string
  iconKey?: string
  color?: string
  hierarchyLevel?: number
  description?: string | null
  isDefault?: boolean
  position?: number
}

export interface CreateWorkflowStateInput {
  key: string
  name: string
  category:
    'triage' | 'backlog' | 'unstarted' | 'started' | 'completed' | 'canceled'
  color: string
  description?: string | null
  isDefault?: boolean
  position?: number
}

export interface UpdateWorkflowStateInput {
  name?: string
  category?:
    'triage' | 'backlog' | 'unstarted' | 'started' | 'completed' | 'canceled'
  color?: string
  description?: string | null
  isDefault?: boolean
  position?: number
}

export type CreateTeamWorkflowStateInput = CreateWorkflowStateInput
export type UpdateTeamWorkflowStateInput = Omit<
  UpdateWorkflowStateInput,
  'category'
>
export interface ArchiveTeamWorkflowStateInput {
  /** Required when Issues still hold the state; they move to it in one transaction. */
  replacementStateId?: string
}
export const archivedTeamWorkflowStateSchema = z.object({
  object: z.literal('projects.workflow-state'),
  id: z.string(),
  archived: z.literal(true),
  movedIssueCount: z.number().int(),
})
export type ArchivedTeamWorkflowState = z.infer<
  typeof archivedTeamWorkflowStateSchema
>

export interface CreateGoalInput {
  teamId?: string | null
  ownerUserId?: string | null
  projectId: string
  parentGoalId?: string | null
  key: string
  name: string
  summary?: string | null
  description?: string | null
  status?: 'open' | 'completed' | 'canceled'
  startDate?: number | null
  targetDate?: number | null
  position?: number
}

export interface UpdateGoalInput {
  teamId?: string | null
  ownerUserId?: string | null
  parentGoalId?: string | null
  name?: string
  summary?: string | null
  description?: string | null
  status?: 'open' | 'completed' | 'canceled'
  startDate?: number | null
  targetDate?: number | null
  position?: number
}

export interface GoalListParams {
  projectId: string
  status?: 'open' | 'completed' | 'canceled'
  teamId?: string
  ownerUserId?: string
  q?: string
  limit?: number
  after?: string
}

export interface TaskListListParams {
  includeArchived?: boolean
}

export interface CreateTaskListInput {
  name: string
  description?: string | null
  goalId?: string | null
  ownerUserId?: string | null
  startDate?: number | null
  targetDate?: number | null
  position?: number
  actorUserId?: string | null
}

export interface UpdateTaskListInput {
  name?: string
  description?: string | null
  goalId?: string | null
  ownerUserId?: string | null
  startDate?: number | null
  targetDate?: number | null
  position?: number
  actorUserId?: string | null
}

export interface ReorderTaskListsInput {
  orderedIds: string[]
  actorUserId?: string | null
}

export interface MoveTaskListIssuesInput {
  issueIds: string[]
  actorUserId?: string | null
}

export interface ListCyclesQuery {
  projectId?: string
  teamId?: string
  status?: 'upcoming' | 'active' | 'completed'
}

export interface CreateCycleInput {
  projectId?: string | null
  number?: number
  name: string
  description?: string | null
  focus?: string | null
  startsAt: number
  endsAt: number
  actorUserId?: string | null
}

export interface UpdateCycleInput {
  projectId?: string | null
  name?: string
  description?: string | null
  focus?: string | null
  startsAt?: number
  endsAt?: number
  completedAt?: number | null
  actorUserId?: string | null
}

export interface AssignCycleIssuesInput {
  issueIds: string[]
  actorUserId?: string | null
}

export interface PrepareReleaseInput {
  pre?: 'alpha' | 'beta'
}

export interface UpdateReleaseInput {
  expectedRevision: number
  status?: ReleaseStatus
  version?: string
  name?: string
  description?: string | null
  startDate?: number | null
  releaseDate?: number | null
  commitSha?: string | null
  tag?: string | null
  buildNumber?: number | null
  artifact?: ReleaseArtifact | null
  billOfMaterials?: BillOfMaterials | null
  standardsSnapshot?: Record<string, unknown> | null
  notes?: Record<string, unknown> | null
  /** With status `released`: the Decision that approves a risky release. */
  decisionId?: string
  waiverNote?: string
}

export interface ListReleasesQuery {
  status?: ReleaseStatus
  /** Release unit id, tag prefix or package name. */
  unit?: string
  limit?: number
  startingAfter?: string
}

export interface CreateReleaseUnitInput {
  softwareEntityId?: string
  name?: string
  key?: string
  packageName?: string | null
  repositoryId?: string | null
  sourcePath?: string | null
  distribution?: ReleaseDistribution
  tagPrefix: string
  releasePolicy?: 'manual' | 'train'
  deployConfig?: Record<string, unknown> | null
  notesTemplate?: string | null
  publicChangelog?: boolean
}

export interface WhatsNewQuery {
  limit?: number
}

export type UpdateReleaseUnitInput = Partial<
  Omit<CreateReleaseUnitInput, 'softwareEntityId' | 'name' | 'key'>
>

export interface CreateChangeEntryInput {
  summary: string
  bump?: 'patch' | 'minor'
  category: ChangeEntry['category']
  userVisible?: boolean
  breaking?: boolean
  migration?: string | null
  source?: string
  commitSha?: string | null
  pullRequestUrl?: string | null
  issueId?: string | null
  executionId?: string | null
}

export interface RecordDeploymentInput {
  environment: DeploymentEnvironment
  edition?: DeploymentEdition
  provider: DeploymentProvider
  providerDeployId?: string | null
  url?: string | null
  status?: DeploymentStatus
  replacesDeploymentId?: string | null
  verificationId?: string | null
  startedAt?: number
  finishedAt?: number | null
  /** Overrides a blocking deploy freeze; needs deployments.promote. */
  overrideReason?: string
}

export interface UpdateDeploymentInput {
  status?: DeploymentStatus
  providerDeployId?: string | null
  url?: string | null
  verificationId?: string | null
  finishedAt?: number | null
}

export interface RollbackInput {
  environment: DeploymentEnvironment
  toVersion?: string
  reason: string
  withdraw?: boolean
}

export interface CurrentDeploymentsQuery {
  environment?: DeploymentEnvironment
  edition?: DeploymentEdition
}

export interface CustomFieldOption {
  key: string
  label: string
}

export interface CreateCustomFieldInput {
  key: string
  label: string
  fieldType:
    | 'text'
    | 'textarea'
    | 'number'
    | 'decimal'
    | 'boolean'
    | 'date'
    | 'select'
    | 'multi-select'
    | 'user'
    | 'url'
  options?: CustomFieldOption[]
  required?: boolean
  description?: string | null
  position?: number
  typeIds?: string[]
}

export interface UpdateCustomFieldInput {
  label?: string
  fieldType?: CreateCustomFieldInput['fieldType']
  options?: CustomFieldOption[]
  required?: boolean
  description?: string | null
  position?: number
  typeIds?: string[]
}

export interface SetCustomFieldValueInput {
  fieldId: string
  value: string | number | boolean | string[] | null
}

export type CustomFieldType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'decimal'
  | 'boolean'
  | 'date'
  | 'select'
  | 'multi-select'
  | 'user'
  | 'url'

export interface CreateProjectCustomFieldInput {
  key: string
  label: string
  fieldType: CustomFieldType
  options?: CustomFieldOption[]
  required?: boolean
  description?: string | null
  position?: number
}

export interface UpdateProjectCustomFieldInput {
  label?: string
  fieldType?: CustomFieldType
  options?: CustomFieldOption[]
  required?: boolean
  description?: string | null
  position?: number
}

export interface SetProjectCustomFieldValuesInput {
  customFields: SetCustomFieldValueInput[]
  updatedBy?: string | null
}

export interface LayoutFieldInput {
  fieldKey: string
  width: 1 | 2
  visible: boolean
}

export interface LayoutSectionInput {
  key: string
  title: string
  columns: 1 | 2
  fields: LayoutFieldInput[]
}

export interface LayoutConditionInput {
  fieldKey: string
  op: 'equals' | 'not-equals' | 'in' | 'is-empty' | 'is-not-empty'
  value?: string | string[]
}

export interface LayoutEffectInput {
  fieldKey: string
  effect: 'show' | 'hide' | 'require' | 'disable'
}

export interface LayoutRuleInput {
  key: string
  when: LayoutConditionInput[]
  then: LayoutEffectInput[]
}

export interface CreateLayoutInput {
  entity: LayoutEntity
  workItemTypeId?: string | null
  name: string
  sections: LayoutSectionInput[]
  rules?: LayoutRuleInput[]
  isDefault?: boolean
}

export interface UpdateLayoutInput {
  name?: string
  sections?: LayoutSectionInput[]
  rules?: LayoutRuleInput[]
}

export interface ListLayoutsQuery {
  entity?: LayoutEntity
  workItemTypeId?: string
}

export interface ResolveLayoutQuery {
  entity: LayoutEntity
  workItemTypeId?: string
}

export interface ApplyPresetInput {
  key: 'software-development' | 'business-operations' | 'general'
}

export interface GetGanttQuery {
  zoom?: GanttZoom
  includeSubItems?: boolean
}

export interface CreateBaselineInput {
  name: string
  note?: string | null
  capturedBy?: string | null
}

export const EVENT_KINDS = ['event', 'meeting'] as const
export const eventKindSchema = z.enum(EVENT_KINDS)
export type EventKind = z.infer<typeof eventKindSchema>

export const ATTENDEE_RESPONSES = [
  'invited',
  'accepted',
  'declined',
  'tentative',
] as const
export const attendeeResponseSchema = z.enum(ATTENDEE_RESPONSES)
export type AttendeeResponse = z.infer<typeof attendeeResponseSchema>

export const RECURRENCE_FREQUENCIES = [
  'daily',
  'weekly',
  'monthly',
  'yearly',
] as const
export const recurrenceFrequencySchema = z.enum(RECURRENCE_FREQUENCIES)
export type RecurrenceFrequency = z.infer<typeof recurrenceFrequencySchema>

export const recurrenceRuleSchema = z.object({
  freq: recurrenceFrequencySchema,
  interval: z.number(),
  byWeekday: z.array(z.number()),
  until: z.number().nullable(),
  count: z.number().nullable(),
})
export type RecurrenceRule = z.infer<typeof recurrenceRuleSchema>

export const eventAttendeeSchema = z.object({
  object: z.literal('projects.event-attendee'),
  id: z.string(),
  eventId: z.string(),
  userId: z.string(),
  response: z.string(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type EventAttendee = z.infer<typeof eventAttendeeSchema>

export const projectEventSchema = z.object({
  object: z.literal('projects.event'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  goalId: z.string().nullable(),
  issueId: z.string().nullable(),
  kind: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  startsAt: z.number(),
  endsAt: z.number().nullable(),
  allDay: z.boolean(),
  location: z.string().nullable(),
  meetingUrl: z.string().nullable(),
  createdBy: z.string().nullable(),
  recurrence: recurrenceRuleSchema.nullable(),
  attendees: z.array(eventAttendeeSchema),
})
export type ProjectEvent = z.infer<typeof projectEventSchema>

export const reminderSchema = z.object({
  object: z.literal('projects.reminder'),
  id: z.string(),
  tenantId: z.string(),
  issueId: z.string().nullable(),
  goalId: z.string().nullable(),
  eventId: z.string().nullable(),
  remindAt: z.number().nullable(),
  offsetMinutesBeforeDue: z.number().nullable(),
  recurrence: recurrenceRuleSchema.nullable(),
  channel: z.string(),
  createdBy: z.string(),
  active: z.boolean(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type Reminder = z.infer<typeof reminderSchema>

export const dueReminderSchema = reminderSchema.extend({
  dueAt: z.number(),
})
export type DueReminder = z.infer<typeof dueReminderSchema>

export const CALENDAR_ENTRY_KINDS = [
  'project',
  'goal',
  'work-item',
  'event',
  'meeting',
] as const
export const calendarEntryKindSchema = z.enum(CALENDAR_ENTRY_KINDS)
export type CalendarEntryKind = z.infer<typeof calendarEntryKindSchema>

export const calendarEntrySchema = z.object({
  object: z.literal('calendar-entry'),
  kind: calendarEntryKindSchema,
  id: z.string(),
  occurrenceStart: z.number(),
  occurrenceEnd: z.number().nullable(),
  allDay: z.boolean(),
  title: z.string(),
  projectId: z.string(),
  issueIdentifier: z.string().optional(),
})
export type CalendarEntry = z.infer<typeof calendarEntrySchema>

export const calendarSchema = z.object({
  object: z.literal('calendar'),
  entries: z.array(calendarEntrySchema),
})
export type Calendar = z.infer<typeof calendarSchema>

export const MY_WORK_STATUS_CATEGORIES = [
  'backlog',
  'unstarted',
  'started',
] as const
export const myWorkStatusCategorySchema = z.enum(MY_WORK_STATUS_CATEGORIES)
export type MyWorkStatusCategory = z.infer<typeof myWorkStatusCategorySchema>

export const myWorkIssueSchema = z.object({
  object: z.literal('projects.my-work-issue'),
  id: z.string(),
  projectId: z.string().nullable(),
  projectKey: z.string().nullable(),
  identifier: z.string(),
  title: z.string(),
  status: z.string(),
  statusCategory: myWorkStatusCategorySchema,
  priority: z.string(),
  dueDate: z.number().nullable(),
  plannedStartDate: z.number().nullable(),
  plannedFinishDate: z.number().nullable(),
  updatedAt: z.number(),
})
export type MyWorkIssue = z.infer<typeof myWorkIssueSchema>

export const myWorkAgentIssueSchema = myWorkIssueSchema.extend({
  execution: z.object({
    id: z.string(),
    status: z.string(),
    startedAt: z.number().nullable(),
  }),
})
export type MyWorkAgentIssue = z.infer<typeof myWorkAgentIssueSchema>

function myWorkSectionSchema<T extends z.ZodType>(item: T) {
  return z.object({
    items: z.array(item),
    totalCount: z.number().int().nonnegative(),
    hasMore: z.boolean(),
  })
}

export const myWorkIssueListSchema = myWorkSectionSchema(myWorkIssueSchema)
export type MyWorkIssueSection = z.infer<typeof myWorkIssueListSchema>

export const myWorkAgentIssueListSchema = myWorkSectionSchema(
  myWorkAgentIssueSchema
)
export type MyWorkAgentIssueSection = z.infer<typeof myWorkAgentIssueListSchema>

const myWorkSectionErrorSchema = z.object({
  code: z.string(),
  message: z.string(),
})

export const MY_WORK_SECTION_STATES = [
  'ok',
  'empty',
  'not_configured',
  'unavailable',
] as const
export const myWorkSectionStateSchema = z.enum(MY_WORK_SECTION_STATES)
export type MyWorkSectionState = z.infer<typeof myWorkSectionStateSchema>

export const MY_WORK_SECTION_KEYS = [
  'assigned',
  'teamIssues',
  'assignedGoals',
  'created',
  'agentWork',
  'upcomingEvents',
  'dueReminders',
  'needsYou',
  'inProgress',
  'delegated',
  'due',
  'agenda',
  'completedToday',
] as const
export const myWorkSectionKeySchema = z.enum(MY_WORK_SECTION_KEYS)
export type MyWorkSectionKey = z.infer<typeof myWorkSectionKeySchema>

export const MY_WORK_AGENT_STATES = [
  'running',
  'needs-input',
  'needs-approval',
  'failed',
  'stale',
  'ready-for-review',
  'canceled',
] as const
export const myWorkAgentStateSchema = z.enum(MY_WORK_AGENT_STATES)
export type MyWorkAgentState = z.infer<typeof myWorkAgentStateSchema>

/** Delegated and completed Issues can be closed, so they carry every category. */
export const myWorkTodayStatusCategorySchema = z.enum([
  ...MY_WORK_STATUS_CATEGORIES,
  'completed',
  'canceled',
])
export type MyWorkTodayStatusCategory = z.infer<
  typeof myWorkTodayStatusCategorySchema
>

const myWorkTodayIssueSchema = myWorkIssueSchema.extend({
  statusCategory: myWorkTodayStatusCategorySchema,
})

export const myWorkDelegatedIssueSchema = myWorkTodayIssueSchema.extend({
  runId: z.string(),
  agentState: myWorkAgentStateSchema,
  execution: z
    .object({
      id: z.string(),
      status: z.string(),
      startedAt: z.number().nullable(),
    })
    .nullable(),
})
export type MyWorkDelegatedIssue = z.infer<typeof myWorkDelegatedIssueSchema>

export const MY_WORK_DUE_BUCKETS = ['overdue', 'soon'] as const
export const myWorkDueIssueSchema = myWorkIssueSchema.extend({
  dueBucket: z.enum(MY_WORK_DUE_BUCKETS),
})
export type MyWorkDueIssue = z.infer<typeof myWorkDueIssueSchema>

export const myWorkCompletedIssueSchema = myWorkTodayIssueSchema.extend({
  completedAt: z.number(),
  completedBy: z.enum(['me', 'agent']),
})
export type MyWorkCompletedIssue = z.infer<typeof myWorkCompletedIssueSchema>

export const myWorkAgendaItemSchema = z.object({
  object: z.literal('projects.my-work-agenda-item'),
  kind: z.enum(['event', 'reminder']),
  id: z.string(),
  title: z.string().nullable(),
  startsAt: z.number(),
  endsAt: z.number().nullable(),
  allDay: z.boolean(),
  projectId: z.string().nullable(),
  issueId: z.string().nullable(),
})
export type MyWorkAgendaItem = z.infer<typeof myWorkAgendaItemSchema>

export const myWorkSchema = z.object({
  object: z.literal('my-work'),
  /** The person the sections describe. Only the caller until Teams and roles exist. */
  userId: z.string(),
  scope: z.literal('user'),
  assigned: myWorkIssueListSchema,
  teamIssues: myWorkIssueListSchema.optional(),
  assignedGoals: z
    .object({
      items: z.array(
        z.object({
          id: z.string(),
          projectId: z.string(),
          name: z.string(),
          targetDate: z.number().nullable(),
          assignment: z.enum(['personal', 'team', 'both']),
        })
      ),
      totalCount: z.number().int().nonnegative(),
      hasMore: z.boolean(),
    })
    .optional(),
  created: myWorkIssueListSchema,
  agentWork: myWorkAgentIssueListSchema,
  upcomingEvents: z.array(projectEventSchema),
  dueReminders: z.array(dueReminderSchema),
  /** Count only. The Inbox view fills the items. */
  needsYou: z.object({ count: z.number().int().nonnegative() }),
  inProgress: myWorkIssueListSchema,
  delegated: myWorkSectionSchema(myWorkDelegatedIssueSchema),
  due: myWorkSectionSchema(myWorkDueIssueSchema),
  agenda: myWorkSectionSchema(myWorkAgendaItemSchema),
  completedToday: myWorkSectionSchema(myWorkCompletedIssueSchema),
  /** One state for every section, including the bare lists above. */
  sectionStates: z.record(myWorkSectionKeySchema, myWorkSectionStateSchema),
  modules: z.object({
    issues: z.boolean(),
    calendar: z.boolean(),
    goals: z.boolean().optional(),
  }),
  sectionErrors: z.object({
    assigned: myWorkSectionErrorSchema.optional(),
    teamIssues: myWorkSectionErrorSchema.optional(),
    assignedGoals: myWorkSectionErrorSchema.optional(),
    created: myWorkSectionErrorSchema.optional(),
    agentWork: myWorkSectionErrorSchema.optional(),
    upcomingEvents: myWorkSectionErrorSchema.optional(),
    dueReminders: myWorkSectionErrorSchema.optional(),
    needsYou: myWorkSectionErrorSchema.optional(),
    inProgress: myWorkSectionErrorSchema.optional(),
    delegated: myWorkSectionErrorSchema.optional(),
    due: myWorkSectionErrorSchema.optional(),
    agenda: myWorkSectionErrorSchema.optional(),
    completedToday: myWorkSectionErrorSchema.optional(),
  }),
})
export type MyWork = z.infer<typeof myWorkSchema>

export const eventListSchema = createListSchema(projectEventSchema)
export type EventList = z.infer<typeof eventListSchema>

export const reminderListSchema = createListSchema(reminderSchema)
export type ReminderList = z.infer<typeof reminderListSchema>

export const dueReminderListSchema = createListSchema(dueReminderSchema)
export type DueReminderList = z.infer<typeof dueReminderListSchema>

export interface RecurrenceInput {
  freq: RecurrenceFrequency
  interval?: number
  byWeekday?: number[]
  until?: number
  count?: number
}

export interface ListEventsQuery {
  projectId?: string
}

export interface CreateEventInput {
  projectId: string
  goalId?: string | null
  issueId?: string | null
  kind?: EventKind
  title: string
  description?: string | null
  startsAt: number
  endsAt?: number | null
  allDay?: boolean
  location?: string | null
  meetingUrl?: string | null
  recurrence?: RecurrenceInput | null
}

export interface UpdateEventInput {
  goalId?: string | null
  issueId?: string | null
  kind?: EventKind
  title?: string
  description?: string | null
  startsAt?: number
  endsAt?: number | null
  allDay?: boolean
  location?: string | null
  meetingUrl?: string | null
  recurrence?: RecurrenceInput | null
}

export interface AddEventAttendeeInput {
  userId: string
  response?: AttendeeResponse
}

export interface RespondEventAttendeeInput {
  response: AttendeeResponse
}

export interface CreateReminderInput {
  issueId?: string | null
  goalId?: string | null
  eventId?: string | null
  remindAt?: number | null
  offsetMinutesBeforeDue?: number | null
  recurrence?: RecurrenceInput | null
  channel?: 'in-app'
  createdBy: string
  active?: boolean
}

export interface UpdateReminderInput {
  issueId?: string | null
  goalId?: string | null
  eventId?: string | null
  remindAt?: number | null
  offsetMinutesBeforeDue?: number | null
  recurrence?: RecurrenceInput | null
  active?: boolean
}

export interface ListDueRemindersQuery {
  at?: number
  createdBy?: string
}

export interface GetCalendarQuery {
  from: number
  to: number
  projectId?: string
  kinds?: CalendarEntryKind[]
}

export const TIME_APPROVAL_STATUSES = [
  'draft',
  'submitted',
  'approved',
  'rejected',
] as const
export const timeApprovalStatusSchema = z.enum(TIME_APPROVAL_STATUSES)
export type TimeApprovalStatus = z.infer<typeof timeApprovalStatusSchema>

export const TIMESHEET_STATUSES = [
  'draft',
  'submitted',
  'approved',
  'rejected',
] as const
export const timesheetStatusSchema = z.enum(TIMESHEET_STATUSES)
export type TimesheetStatus = z.infer<typeof timesheetStatusSchema>

export const TIME_SUMMARY_GROUPS = ['project', 'user', 'issue', 'day'] as const
export const timeSummaryGroupBySchema = z.enum(TIME_SUMMARY_GROUPS)
export type TimeSummaryGroupBy = z.infer<typeof timeSummaryGroupBySchema>

export const timeEntrySchema = z.object({
  object: z.literal('projects.time-entry'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  issueId: z.string().nullable(),
  goalId: z.string().nullable(),
  taskListId: z.string().nullable(),
  userId: z.string(),
  startedAt: z.number(),
  endedAt: z.number().nullable(),
  durationMinutes: z.number().nullable(),
  billable: z.boolean(),
  note: z.string().nullable(),
  approvalStatus: z.string(),
  timesheetId: z.string().nullable(),
  createdBy: z.string().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type TimeEntry = z.infer<typeof timeEntrySchema>

export const timerStartResultSchema = z.object({
  stopped: timeEntrySchema.nullable(),
  started: timeEntrySchema,
})
export type TimerStartResult = z.infer<typeof timerStartResultSchema>

export const timeTotalsSchema = z.object({
  totalMinutes: z.number(),
  billableMinutes: z.number(),
  nonBillableMinutes: z.number(),
  entryCount: z.number(),
})
export type TimeTotals = z.infer<typeof timeTotalsSchema>

export const timesheetSchema = z.object({
  object: z.literal('projects.timesheet'),
  id: z.string(),
  tenantId: z.string(),
  userId: z.string(),
  periodStart: z.number(),
  periodEnd: z.number(),
  status: z.string(),
  submittedAt: z.number().nullable(),
  decidedAt: z.number().nullable(),
  decidedBy: z.string().nullable(),
  note: z.string().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type Timesheet = z.infer<typeof timesheetSchema>

export const timesheetDetailSchema = timesheetSchema.extend({
  entries: z.array(timeEntrySchema),
  totals: timeTotalsSchema,
})
export type TimesheetDetail = z.infer<typeof timesheetDetailSchema>

export const timesheetEventSchema = z.object({
  object: z.literal('projects.timesheet-event'),
  id: z.string(),
  tenantId: z.string(),
  timesheetId: z.string(),
  actorUserId: z.string(),
  from: z.string(),
  to: z.string(),
  note: z.string().nullable(),
  createdAt: z.number(),
})
export type TimesheetEvent = z.infer<typeof timesheetEventSchema>

export const timeSummaryGroupSchema = z.object({
  key: z.string().nullable(),
  totalMinutes: z.number(),
  billableMinutes: z.number(),
  nonBillableMinutes: z.number(),
  entryCount: z.number(),
})
export type TimeSummaryGroupResult = z.infer<typeof timeSummaryGroupSchema>

export const timeSummarySchema = z.object({
  object: z.literal('projects.time-summary'),
  groupBy: z.string(),
  from: z.number(),
  to: z.number(),
  groups: z.array(timeSummaryGroupSchema),
  totals: timeTotalsSchema,
})
export type TimeSummary = z.infer<typeof timeSummarySchema>

export const timeEntryListSchema = createListSchema(timeEntrySchema)
export type TimeEntryList = z.infer<typeof timeEntryListSchema>

export const timesheetListSchema = createListSchema(timesheetSchema)
export type TimesheetList = z.infer<typeof timesheetListSchema>

export const timesheetEventListSchema = createListSchema(timesheetEventSchema)
export type TimesheetEventList = z.infer<typeof timesheetEventListSchema>

export interface ListTimeEntriesQuery {
  userId?: string
  projectId?: string
  issueId?: string
  from?: number
  to?: number
  billable?: boolean
  approvalStatus?: TimeApprovalStatus
}

export interface CreateTimeEntryInput {
  userId: string
  projectId: string
  issueId?: string | null
  goalId?: string | null
  taskListId?: string | null
  startedAt: number
  endedAt: number
  durationMinutes?: number
  billable?: boolean
  note?: string | null
  createdBy?: string | null
}

export interface UpdateTimeEntryInput {
  projectId?: string
  issueId?: string | null
  goalId?: string | null
  taskListId?: string | null
  startedAt?: number
  endedAt?: number | null
  durationMinutes?: number | null
  billable?: boolean
  note?: string | null
}

export interface StartTimerInput {
  userId: string
  projectId: string
  issueId?: string | null
  goalId?: string | null
  taskListId?: string | null
  note?: string | null
  billable?: boolean
  startedAt?: number
}

export interface StopTimerInput {
  userId: string
  endedAt?: number
}

export interface GetTimeSummaryQuery {
  groupBy: TimeSummaryGroupBy
  from: number
  to: number
  userId?: string
  projectId?: string
  issueId?: string
}

export interface CreateTimesheetInput {
  userId: string
  periodStart: number
  periodEnd: number
  note?: string | null
  entryIds?: string[]
}

export interface ListTimesheetsQuery {
  userId?: string
  status?: TimesheetStatus
}

export interface ApproveTimesheetInput {
  decidedBy: string
  note?: string | null
}

export interface RejectTimesheetInput {
  decidedBy: string
  note: string
}

export const BILLING_METHODS = [
  'non-billable',
  'fixed-fee',
  'time-and-materials',
  'hourly',
  'goal-based',
] as const
export const billingMethodSchema = z.enum(BILLING_METHODS)
export type BillingMethod = z.infer<typeof billingMethodSchema>

export const BUDGET_SCOPES = ['project', 'goal', 'user'] as const
export const budgetScopeSchema = z.enum(BUDGET_SCOPES)
export type BudgetScope = z.infer<typeof budgetScopeSchema>

export const RATE_SCOPES = ['project', 'user', 'project-user'] as const
export const rateScopeSchema = z.enum(RATE_SCOPES)
export type RateScope = z.infer<typeof rateScopeSchema>

export const projectBillingSchema = z.object({
  object: z.literal('projects.project-billing'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  billingMethod: billingMethodSchema,
  currency: z.string(),
  billingCustomerId: z.string().nullable(),
  fixedFeeAmount: z.number().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type ProjectBilling = z.infer<typeof projectBillingSchema>

export const budgetSchema = z.object({
  object: z.literal('projects.budget'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  scope: budgetScopeSchema,
  goalId: z.string().nullable(),
  userId: z.string().nullable(),
  amountMinor: z.number().nullable(),
  hours: z.number().nullable(),
  thresholdPercent: z.number(),
  periodStart: z.number().nullable(),
  periodEnd: z.number().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type Budget = z.infer<typeof budgetSchema>

export const budgetListSchema = createListSchema(budgetSchema)
export type BudgetList = z.infer<typeof budgetListSchema>

export const rateSchema = z.object({
  object: z.literal('projects.rate'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string().nullable(),
  userId: z.string().nullable(),
  scope: rateScopeSchema,
  billRateMinor: z.number(),
  costRateMinor: z.number(),
  currency: z.string(),
  effectiveFrom: z.number().nullable(),
  effectiveTo: z.number().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type Rate = z.infer<typeof rateSchema>

export const rateListSchema = createListSchema(rateSchema)
export type RateList = z.infer<typeof rateListSchema>

export const moneyPlannedActualSchema = z.object({
  plannedMinor: z.number().nullable(),
  actualMinor: z.number(),
  varianceMinor: z.number().nullable(),
})
export type MoneyPlannedActual = z.infer<typeof moneyPlannedActualSchema>

export const minutesPlannedActualSchema = z.object({
  plannedMinutes: z.number(),
  actualMinutes: z.number(),
  varianceMinutes: z.number(),
})
export type MinutesPlannedActual = z.infer<typeof minutesPlannedActualSchema>

export const budgetConsumptionSchema = z.object({
  budgetId: z.string(),
  scope: z.string(),
  kind: z.enum(['amount', 'hours']),
  spent: z.number(),
  budget: z.number(),
  percent: z.number(),
  overThreshold: z.boolean(),
  overBudget: z.boolean(),
  remaining: z.number(),
})
export type BudgetConsumption = z.infer<typeof budgetConsumptionSchema>

export const financialSummarySchema = z.object({
  object: z.literal('projects.financial-summary'),
  tenantId: z.string(),
  projectId: z.string(),
  from: z.number(),
  to: z.number(),
  minutes: minutesPlannedActualSchema,
  cost: moneyPlannedActualSchema,
  revenue: moneyPlannedActualSchema,
  unpricedMinutes: z.number(),
  budgets: z.array(budgetConsumptionSchema),
})
export type FinancialSummary = z.infer<typeof financialSummarySchema>

export const invoiceDraftSchema = z.object({
  object: z.literal('projects.invoice-draft'),
  invoiceId: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  from: z.number(),
  to: z.number(),
  idempotencyKey: z.string(),
  billedEntryIds: z.array(z.string()),
  billedCount: z.number(),
  billedAmountMinor: z.number(),
})
export type InvoiceDraft = z.infer<typeof invoiceDraftSchema>

export interface PutProjectBillingInput {
  billingMethod: BillingMethod
  currency?: string
  billingCustomerId?: string | null
  fixedFeeAmount?: number | null
}

export interface CreateBudgetInput {
  scope: BudgetScope
  goalId?: string | null
  userId?: string | null
  amountMinor?: number | null
  hours?: number | null
  thresholdPercent?: number
  periodStart?: number | null
  periodEnd?: number | null
}

export interface UpdateBudgetInput {
  amountMinor?: number | null
  hours?: number | null
  thresholdPercent?: number
  periodStart?: number | null
  periodEnd?: number | null
  goalId?: string | null
  userId?: string | null
}

export interface CreateRateInput {
  scope: RateScope
  userId?: string | null
  billRateMinor: number
  costRateMinor: number
  currency?: string
  effectiveFrom?: number | null
  effectiveTo?: number | null
}

export interface UpdateRateInput {
  userId?: string | null
  billRateMinor?: number
  costRateMinor?: number
  currency?: string
  effectiveFrom?: number | null
  effectiveTo?: number | null
}

export interface GetFinancialSummaryQuery {
  from: number
  to: number
}

export interface CreateInvoiceDraftInput {
  from: number
  to: number
}

export const reportPeriodSchema = z.object({
  from: z.number(),
  to: z.number(),
})
export type ReportPeriod = z.infer<typeof reportPeriodSchema>

export const countRowSchema = z.object({
  key: z.string(),
  label: z.string(),
  count: z.number(),
})
export type CountRow = z.infer<typeof countRowSchema>

export const workReportSchema = z.object({
  object: z.literal('projects.work-report'),
  period: reportPeriodSchema,
  byState: z.array(countRowSchema),
  byType: z.array(countRowSchema),
  byAssignee: z.array(countRowSchema),
  overdue: z.number(),
  total: z.number(),
})
export type WorkReport = z.infer<typeof workReportSchema>

export const PROJECT_HEALTH_STATES = [
  'on-track',
  'at-risk',
  'off-track',
  'unknown',
] as const
export const projectHealthStateSchema = z.enum(PROJECT_HEALTH_STATES)
export type ProjectHealthState = z.infer<typeof projectHealthStateSchema>

export const projectHealthRowSchema = z.object({
  projectId: z.string(),
  name: z.string(),
  health: projectHealthStateSchema,
  progressPercent: z.number().nullable(),
  overdue: z.number(),
  openItems: z.number(),
  budgetConsumedPercent: z.number().nullable(),
})
export type ProjectHealthRow = z.infer<typeof projectHealthRowSchema>

export const healthReportSchema = z.object({
  object: z.literal('projects.health-report'),
  data: z.array(projectHealthRowSchema),
})
export type HealthReport = z.infer<typeof healthReportSchema>

export const TIME_REPORT_GROUPS = ['project', 'user', 'issue'] as const
export const timeReportGroupSchema = z.enum(TIME_REPORT_GROUPS)
export type TimeReportGroup = z.infer<typeof timeReportGroupSchema>

export const timeReportRowSchema = z.object({
  key: z.string(),
  label: z.string(),
  billableMinutes: z.number(),
  nonBillableMinutes: z.number(),
})
export type TimeReportRow = z.infer<typeof timeReportRowSchema>

export const timeReportSchema = z.object({
  object: z.literal('projects.time-report'),
  groupBy: timeReportGroupSchema,
  period: reportPeriodSchema,
  data: z.array(timeReportRowSchema),
})
export type TimeReport = z.infer<typeof timeReportSchema>

export const budgetVarianceRowSchema = z.object({
  projectId: z.string(),
  name: z.string(),
  currency: z.string().nullable(),
  budgetMinor: z.string().nullable(),
  actualCostMinor: z.string().nullable(),
  varianceMinor: z.string().nullable(),
  budgetMinutes: z.number().nullable(),
  actualMinutes: z.number(),
})
export type BudgetVarianceRow = z.infer<typeof budgetVarianceRowSchema>

export const budgetVarianceReportSchema = z.object({
  object: z.literal('projects.budget-variance-report'),
  period: reportPeriodSchema,
  data: z.array(budgetVarianceRowSchema),
})
export type BudgetVarianceReport = z.infer<typeof budgetVarianceReportSchema>

export const workloadRowSchema = z.object({
  userId: z.string(),
  label: z.string(),
  assignedOpenItems: z.number(),
  /** `null` while Issue estimates are points rather than durations. */
  plannedMinutes: z.number().nullable(),
  loggedMinutes: z.number(),
  capacityMinutes: z.number().nullable(),
  utilisationPercent: z.number().nullable(),
})
export type WorkloadRow = z.infer<typeof workloadRowSchema>

export const workloadReportSchema = z.object({
  object: z.literal('projects.workload-report'),
  period: reportPeriodSchema,
  data: z.array(workloadRowSchema),
})
export type WorkloadReport = z.infer<typeof workloadReportSchema>

export const deliveryMetricFigureSchema = z.object({
  value: z.number().nullable(),
  sampleSize: z.number().int(),
  reason: z.string().nullable(),
})
export type DeliveryMetricFigure = z.infer<typeof deliveryMetricFigureSchema>

export const deliveryWeeklyPointSchema = z.object({
  weekStart: z.number(),
  deployments: z.number().int(),
  failures: z.number().int(),
})
export type DeliveryWeeklyPoint = z.infer<typeof deliveryWeeklyPointSchema>

export const deliveryReportSchema = z.object({
  object: z.literal('projects.delivery-report'),
  period: reportPeriodSchema,
  deploymentFrequency: deliveryMetricFigureSchema,
  leadTimeSeconds: deliveryMetricFigureSchema,
  changeFailureRate: deliveryMetricFigureSchema,
  timeToRestoreSeconds: deliveryMetricFigureSchema,
  weeklySeries: z.array(deliveryWeeklyPointSchema),
})
export type DeliveryReport = z.infer<typeof deliveryReportSchema>

export const memberCapacitySchema = z.object({
  object: z.literal('projects.member-capacity'),
  id: z.string(),
  tenantId: z.string(),
  userId: z.string(),
  minutesPerWeek: z.number(),
  effectiveFrom: z.number(),
  effectiveTo: z.number().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type MemberCapacity = z.infer<typeof memberCapacitySchema>

export const memberCapacityListSchema = createListSchema(memberCapacitySchema)
export type MemberCapacityList = z.infer<typeof memberCapacityListSchema>

export interface ListCapacitiesQuery {
  userId?: string
}

export interface CreateCapacityInput {
  userId: string
  minutesPerWeek: number
  effectiveFrom: number
  effectiveTo?: number | null
}

export interface UpdateCapacityInput {
  minutesPerWeek?: number
  effectiveFrom?: number
  effectiveTo?: number | null
}

export const templatePinnedResourceSchema = z.object({
  kind: z.literal('external-link').optional(),
  url: z.string(),
  title: z.string().optional(),
  position: z.number().optional(),
})
export type TemplatePinnedResource = z.infer<
  typeof templatePinnedResourceSchema
>

export const templateSavedViewSchema = z.object({
  name: z.string(),
  description: z.string().nullable().optional(),
  subjectType: z.enum(['issue', 'project', 'initiative']).optional(),
  filters: z.unknown().optional(),
  display: z.record(z.string(), z.unknown()).optional(),
  position: z.number().optional(),
})
export type TemplateSavedView = z.infer<typeof templateSavedViewSchema>

export const templateDefinitionSchema = z.object({
  schemaVersion: z.literal(1),
  project: z
    .object({
      description: z.string().nullable().optional(),
      memberMembershipIds: z.array(z.string()).max(50).optional(),
      status: projectStatusSchema.optional(),
      health: projectHealthSchema.optional(),
      updateCadence: z
        .enum(['off', 'weekly', 'biweekly', 'monthly'])
        .optional(),
      labels: z.array(z.string()).optional(),
      pinnedResources: z.array(templatePinnedResourceSchema).optional(),
      defaultSavedViews: z.array(templateSavedViewSchema).optional(),
      billingMethod: z.string().optional(),
      currency: z.string().optional(),
      fixedFeeAmount: z.number().nullable().optional(),
    })
    .optional(),
  goals: z
    .array(
      z.object({
        ref: z.string(),
        key: z.string(),
        name: z.string(),
        description: z.string().nullable().optional(),
        startOffsetDays: z.number().optional(),
        durationDays: z.number().nullable().optional(),
        position: z.number().optional(),
      })
    )
    .optional(),
  taskLists: z
    .array(
      z.object({
        ref: z.string(),
        name: z.string(),
        description: z.string().nullable().optional(),
        goalRef: z.string().nullable().optional(),
        startOffsetDays: z.number().optional(),
        durationDays: z.number().nullable().optional(),
        position: z.number().optional(),
      })
    )
    .optional(),
  workItems: z
    .array(
      z.object({
        ref: z.string(),
        title: z.string(),
        description: z.string().nullable().optional(),
        typeKey: z.string(),
        stateKey: z.string(),
        priority: issuePrioritySchema.optional(),
        estimate: z.number().nullable().optional(),
        labels: z.array(z.string()).optional(),
        goalRef: z.string().nullable().optional(),
        taskListRef: z.string().nullable().optional(),
        parentRef: z.string().nullable().optional(),
        startOffsetDays: z.number().optional(),
        dueOffsetDays: z.number().optional(),
        durationDays: z.number().nullable().optional(),
      })
    )
    .optional(),
  dependencies: z
    .array(
      z.object({
        fromRef: z.string(),
        toRef: z.string(),
        type: issueDependencyTypeSchema.optional(),
        lagDays: z.number().optional(),
      })
    )
    .optional(),
  customFieldDefinitions: z
    .array(
      z.object({
        key: z.string(),
        label: z.string(),
        fieldType: z.string(),
        options: z
          .array(z.object({ key: z.string(), label: z.string() }))
          .optional(),
        required: z.boolean().optional(),
        description: z.string().nullable().optional(),
        typeKeys: z.array(z.string()).optional(),
      })
    )
    .optional(),
  budgetDefaults: z
    .array(
      z.object({
        scope: z.string(),
        goalRef: z.string().nullable().optional(),
        amountMinor: z.number().nullable().optional(),
        hours: z.number().nullable().optional(),
        thresholdPercent: z.number().optional(),
        periodStartOffsetDays: z.number().nullable().optional(),
        periodEndOffsetDays: z.number().nullable().optional(),
      })
    )
    .optional(),
  pinnedResources: z.array(templatePinnedResourceSchema).optional(),
  defaultSavedViews: z.array(templateSavedViewSchema).optional(),
})
export type TemplateDefinition = z.infer<typeof templateDefinitionSchema>

export const templateCountsSchema = z.object({
  goals: z.number(),
  taskLists: z.number(),
  workItems: z.number(),
  dependencies: z.number(),
})
export type TemplateCounts = z.infer<typeof templateCountsSchema>

export const projectTemplateSchema = z.object({
  object: z.literal('projects.project-template'),
  teamId: z.string().nullable(),
  id: z.string(),
  key: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  currentVersion: z.number(),
  sourceProjectId: z.string().nullable(),
  counts: templateCountsSchema,
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type ProjectTemplate = z.infer<typeof projectTemplateSchema>

export const projectTemplateListSchema = createListSchema(projectTemplateSchema)
export type ProjectTemplateList = z.infer<typeof projectTemplateListSchema>

export const projectTemplateVersionSchema = z.object({
  object: z.literal('projects.project-template-version'),
  id: z.string(),
  templateId: z.string(),
  version: z.number(),
  createdAt: z.number(),
})
export type ProjectTemplateVersion = z.infer<
  typeof projectTemplateVersionSchema
>

export const projectTemplateVersionListSchema = createListSchema(
  projectTemplateVersionSchema
)
export type ProjectTemplateVersionList = z.infer<
  typeof projectTemplateVersionListSchema
>

export const issueTemplateFieldSchema = z.enum([
  'description',
  'typeKey',
  'labelIds',
  'assigneeUserId',
])
export type IssueTemplateField = z.infer<typeof issueTemplateFieldSchema>
export const ISSUE_TEMPLATE_FIELD_LABELS: Record<IssueTemplateField, string> = {
  description: 'Description',
  typeKey: 'Type',
  labelIds: 'Labels',
  assigneeUserId: 'Assignee',
}

export const issueTemplateDefaultsSchema = z.strictObject({
  titlePrefix: z.string().trim().max(300).optional(),
  description: z.string().max(10000).nullable().optional(),
  typeKey: z
    .string()
    .regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/)
    .optional(),
  stateKey: z
    .string()
    .regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/)
    .optional(),
  priority: issuePrioritySchema.optional(),
  estimate: z.number().int().min(0).max(100).nullable().optional(),
  labelIds: z.array(z.string().trim().min(1)).max(50).optional(),
  assigneeUserId: z.string().trim().min(1).nullable().optional(),
  projectId: z.string().trim().min(1).nullable().optional(),
})
export type IssueTemplateDefaults = z.infer<typeof issueTemplateDefaultsSchema>

export const issueTemplateDefinitionSchema = z.strictObject({
  schemaVersion: z.literal(1),
  defaults: issueTemplateDefaultsSchema,
  requiredFields: z.array(issueTemplateFieldSchema).max(4).optional(),
  subIssues: z
    .array(
      z.strictObject({
        title: z.string().trim().min(1).max(300),
        defaults: issueTemplateDefaultsSchema
          .omit({ titlePrefix: true })
          .optional(),
      })
    )
    .max(20)
    .optional(),
})
export type IssueTemplateDefinition = z.infer<
  typeof issueTemplateDefinitionSchema
>

export function missingIssueTemplateFields(
  required: readonly IssueTemplateField[] | undefined,
  value: Pick<IssueTemplateDefaults, IssueTemplateField>
): IssueTemplateField[] {
  return [...new Set(required)].filter((field) =>
    field === 'labelIds'
      ? !value.labelIds?.some((label) => label.trim())
      : !value[field]?.trim()
  )
}

export const issueTemplateSchema = z.object({
  object: z.literal('projects.issue-template'),
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  teamId: z.string().nullable(),
  currentVersion: z.number(),
  definition: issueTemplateDefinitionSchema,
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type IssueTemplate = z.infer<typeof issueTemplateSchema>

export const issueTemplateListSchema = createListSchema(issueTemplateSchema)
export type IssueTemplateList = z.infer<typeof issueTemplateListSchema>

export const teamIssueTemplateDefaultsSchema = z.object({
  object: z.literal('projects.team-issue-template-defaults'),
  teamId: z.string(),
  enabled: z.boolean(),
  memberTemplateId: z.string().nullable(),
  nonMemberTemplateId: z.string().nullable(),
  updatedAt: z.number().nullable(),
})
export type TeamIssueTemplateDefaults = z.infer<
  typeof teamIssueTemplateDefaultsSchema
>

export interface CreateIssueTemplateInput {
  name: string
  description?: string | null
  /** Omit for a tenant-wide template. */
  teamId?: string | null
  definition: IssueTemplateDefinition
}

export interface UpdateIssueTemplateInput {
  name?: string
  description?: string | null
  definition?: IssueTemplateDefinition
}

export interface UpdateTeamIssueTemplateDefaultsInput {
  enabled: boolean
  memberTemplateId?: string | null
  nonMemberTemplateId?: string | null
}

export type CreateIssueFromTemplateInput = Omit<
  CreateIssueInput,
  'templateId'
> & {
  /** Pin an immutable template version; defaults to the current version. */
  version?: number
}

export const templatePreviewSchema = z.object({
  object: z.literal('projects.template-preview'),
  startDate: z.number(),
  goals: z.array(
    z.object({
      ref: z.string(),
      name: z.string(),
      start: z.number().nullable(),
      end: z.number().nullable(),
    })
  ),
  workItems: z.array(
    z.object({
      ref: z.string(),
      title: z.string(),
      start: z.number().nullable(),
      due: z.number().nullable(),
    })
  ),
  missing: z.object({
    workItemTypes: z.array(z.string()),
    workflowStates: z.array(z.string()),
    labels: z.array(z.string()),
  }),
})
export type TemplatePreview = z.infer<typeof templatePreviewSchema>

export interface CreateProjectTemplateInput {
  teamId?: string | null
  key: string
  name: string
  description?: string | null
  definition: TemplateDefinition
  sourceProjectId?: string | null
}

export interface UpdateProjectTemplateInput {
  name?: string
  description?: string | null
  definition?: TemplateDefinition
}

export interface SaveAsTemplateInput {
  teamId?: string | null
  key: string
  name?: string
  description?: string | null
}

export interface TemplateIncludeFlags {
  includeWorkItems?: boolean
  includeDependencies?: boolean
  includeBudgets?: boolean
}

export interface PreviewTemplateInput extends TemplateIncludeFlags {
  startDate: number
}

export interface InstantiateTemplateInput extends TemplateIncludeFlags {
  name: string
  key?: string
  startDate: number
  idempotencyKey?: string
}

export interface CloneProjectInput {
  name: string
  key?: string
  startDate?: number | null
}

export const followerSchema = z.object({
  object: z.literal('projects.follower'),
  id: z.string(),
  tenantId: z.string(),
  subjectType: z.string(),
  subjectId: z.string(),
  userId: z.string(),
  createdAt: z.number(),
})
export type Follower = z.infer<typeof followerSchema>
export const followerListSchema = createListSchema(followerSchema)
export type FollowerList = z.infer<typeof followerListSchema>

export const activityItemSchema = z.object({
  href: z.string().optional(),
  subjectLabel: z.string().optional(),
  actor: z
    .object({
      kind: z.enum(['human', 'agent']),
      label: z.string().optional(),
      ownerUserId: z.string().nullable().optional(),
      executionId: z.string().optional(),
    })
    .optional(),
  object: z.literal('projects.activity-item'),
  id: z.string(),
  kind: z.string(),
  subjectType: z.string(),
  subjectId: z.string(),
  actorUserId: z.string().nullable(),
  type: z.string(),
  fromValue: z.string().nullable(),
  toValue: z.string().nullable(),
  /** Names of the records `fromValue` and `toValue` point at, on filtered reads. */
  fromName: z.string().nullable().optional(),
  toName: z.string().nullable().optional(),
  createdAt: z.number(),
})
export type ActivityItem = z.infer<typeof activityItemSchema>

export const activityFeedSchema = z.object({
  object: z.literal('projects.activity-feed'),
  items: z.array(activityItemSchema),
  nextCursor: z.string().nullable(),
  hasMore: z.boolean(),
})
export type ActivityFeed = z.infer<typeof activityFeedSchema>

export const discussionIssueLinkSchema = z.object({
  object: z.literal('projects.discussion-issue-link'),
  discussionId: z.string(),
  issueId: z.string(),
  linked: z.boolean(),
})

export const postActorSchema = z.object({
  kind: z.enum(['human', 'agent']),
  userId: z.string().nullable(),
  ownerUserId: z.string().nullable().optional(),
  executionId: z.string().nullable().optional(),
  agentIdentityId: z.string().nullable().optional(),
  label: z.string().optional(),
  avatarUrl: z.string().nullable().optional(),
})
export const discussionSchema = z.object({
  object: z.literal('projects.discussion'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  title: z.string().nullable(),
  body: z.string(),
  pinned: z.boolean(),
  locked: z.boolean(),
  clientVisible: z.boolean(),
  authorUserId: z.string().nullable(),
  actor: postActorSchema.optional(),
  postCount: z.number(),
  lastReplyAt: z.number().nullable().optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type Discussion = z.infer<typeof discussionSchema>
export const discussionListSchema = createListSchema(discussionSchema)
export type DiscussionList = z.infer<typeof discussionListSchema>

export const discussionPostSchema = z.object({
  object: z.literal('projects.discussion-post'),
  id: z.string(),
  tenantId: z.string(),
  discussionId: z.string(),
  authorUserId: z.string().nullable(),
  actor: postActorSchema.optional(),
  body: z.string(),
  contentFormat: z.string().optional(),
  content: z.unknown().optional(),
  contentSchemaVersion: z.number().nullable().optional(),
  editCount: z.number(),
  reactions: reactionsFieldSchema,
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type DiscussionPost = z.infer<typeof discussionPostSchema>
export const discussionPostListSchema = createListSchema(discussionPostSchema)
export type DiscussionPostList = z.infer<typeof discussionPostListSchema>

export const clientGrantSchema = z.object({
  object: z.literal('projects.client-grant'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  userId: z.string(),
  allowComments: z.boolean(),
  allowDiscussions: z.boolean(),
  allowFiles: z.boolean(),
  allowTime: z.boolean(),
  allowInvoices: z.boolean(),
  invitedBy: z.string().nullable(),
  revokedAt: z.number().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type ClientGrant = z.infer<typeof clientGrantSchema>
export const clientGrantListSchema = createListSchema(clientGrantSchema)
export type ClientGrantList = z.infer<typeof clientGrantListSchema>

export const attachmentLinkSchema = z.object({
  object: z.literal('projects.attachment-link'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  issueId: z.string().nullable(),
  goalId: z.string().nullable(),
  url: z.string(),
  name: z.string().nullable(),
  clientVisible: z.boolean(),
  createdBy: z.string().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type AttachmentLink = z.infer<typeof attachmentLinkSchema>
export const attachmentLinkListSchema = createListSchema(attachmentLinkSchema)
export type AttachmentLinkList = z.infer<typeof attachmentLinkListSchema>

export const visibilityResultSchema = z.object({
  object: z.string(),
  id: z.string(),
  clientVisible: z.boolean(),
})
export type VisibilityResult = z.infer<typeof visibilityResultSchema>

export interface FollowInput {
  subjectType: 'project' | 'goal' | 'work-item'
  subjectId: string
  userId: string
}

export interface ListFollowersQuery {
  subjectType: 'project' | 'goal' | 'work-item'
  subjectId: string
  userId?: string
  limit?: number
  startingAfter?: string
}

export interface UnfollowInput {
  subjectType: 'project' | 'goal' | 'work-item'
  subjectId: string
  userId: string
}

export interface ListDiscussionsQuery {
  issueRef?: string
  limit?: number
  startingAfter?: string
}

export interface CreateDiscussionInput {
  requestId?: string
  authorExecutionId?: string
  agentRootAuthorized?: boolean
  title?: string | null
  body: string
  authorUserId?: string
  pinned?: boolean
}

export interface UpdateDiscussionInput {
  title?: string
  body?: string
  pinned?: boolean
  locked?: boolean
}

export interface CreateDiscussionPostInput {
  requestId?: string
  authorExecutionId?: string
  body?: string
  contentFormat?: 'markdown' | 'richdoc'
  content?: unknown
  authorUserId?: string
}

export interface UpdateDiscussionPostInput {
  body?: string
  contentFormat?: 'markdown' | 'richdoc'
  content?: unknown
  authorUserId: string
}

export interface InviteClientGrantInput {
  userId: string
  invitedBy?: string
  allowComments?: boolean
  allowDiscussions?: boolean
  allowFiles?: boolean
  allowTime?: boolean
  allowInvoices?: boolean
}

export interface UpdateClientGrantInput {
  allowComments?: boolean
  allowDiscussions?: boolean
  allowFiles?: boolean
  allowTime?: boolean
  allowInvoices?: boolean
}

export interface CreateAttachmentLinkInput {
  url: string
  name?: string
  issueId?: string | null
  goalId?: string | null
  createdBy?: string
}

export interface UpdateAttachmentLinkInput {
  url?: string
  name?: string | null
}

export const portalIssueSchema = z.object({
  object: z.literal('portal.issue'),
  id: z.string(),
  projectId: z.string(),
  identifier: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  status: z.string(),
  priority: z.string(),
  goalId: z.string().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type PortalIssue = z.infer<typeof portalIssueSchema>
export const portalIssueListSchema = createListSchema(portalIssueSchema)
export type PortalIssueList = z.infer<typeof portalIssueListSchema>

export const portalGoalSchema = z.object({
  object: z.literal('portal.goal'),
  id: z.string(),
  projectId: z.string(),
  key: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  status: z.string(),
  startDate: z.number().nullable(),
  targetDate: z.number().nullable(),
  completedAt: z.number().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type PortalGoal = z.infer<typeof portalGoalSchema>
export const portalGoalListSchema = createListSchema(portalGoalSchema)
export type PortalGoalList = z.infer<typeof portalGoalListSchema>

export const portalCommentSchema = z.object({
  object: z.literal('portal.comment'),
  id: z.string(),
  issueId: z.string(),
  authorUserId: z.string().nullable(),
  body: z.string(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type PortalComment = z.infer<typeof portalCommentSchema>
export const portalCommentListSchema = createListSchema(portalCommentSchema)
export type PortalCommentList = z.infer<typeof portalCommentListSchema>

export const portalGoalCommentSchema = z.object({
  object: z.literal('portal.goal-comment'),
  id: z.string(),
  goalId: z.string(),
  authorUserId: z.string().nullable(),
  body: z.string(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type PortalGoalComment = z.infer<typeof portalGoalCommentSchema>
export const portalGoalCommentListSchema = createListSchema(
  portalGoalCommentSchema
)
export type PortalGoalCommentList = z.infer<typeof portalGoalCommentListSchema>

export const portalDiscussionSchema = z.object({
  legacyTitle: z.string().nullable().optional(),
  locked: z.boolean().optional(),
  authorUserId: z.string().nullable().optional(),
  actor: postActorSchema.optional(),
  object: z.literal('portal.discussion'),
  id: z.string(),
  projectId: z.string(),
  title: z.string(),
  body: z.string(),
  pinned: z.boolean(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type PortalDiscussion = z.infer<typeof portalDiscussionSchema>
export const portalDiscussionListSchema = createListSchema(
  portalDiscussionSchema
)
export type PortalDiscussionList = z.infer<typeof portalDiscussionListSchema>

export const portalDiscussionDetailSchema = z.object({
  repliesHasMore: z.boolean().optional(),
  discussion: portalDiscussionSchema,
  posts: z.array(
    z.object({
      object: z.literal('portal.discussion-post'),
      actor: postActorSchema.optional(),
      id: z.string(),
      discussionId: z.string(),
      authorUserId: z.string().nullable(),
      body: z.string(),
      createdAt: z.number(),
      updatedAt: z.number(),
    })
  ),
})
export type PortalDiscussionDetail = z.infer<
  typeof portalDiscussionDetailSchema
>

export const portalAttachmentSchema = z.object({
  object: z.literal('portal.attachment'),
  id: z.string(),
  issueId: z.string().nullable(),
  goalId: z.string().nullable(),
  url: z.string(),
  name: z.string().nullable(),
  createdAt: z.number(),
})
export type PortalAttachment = z.infer<typeof portalAttachmentSchema>
export const portalAttachmentListSchema = createListSchema(
  portalAttachmentSchema
)
export type PortalAttachmentList = z.infer<typeof portalAttachmentListSchema>

export const portalActivityItemSchema = z.object({
  object: z.literal('portal.activity-item'),
  id: z.string(),
  kind: z.string(),
  subjectType: z.string(),
  subjectId: z.string(),
  type: z.string(),
  createdAt: z.number(),
})
export type PortalActivityItem = z.infer<typeof portalActivityItemSchema>

export const portalActivityFeedSchema = z.object({
  items: z.array(portalActivityItemSchema),
  nextCursor: z.string().nullable(),
  hasMore: z.boolean(),
})
export type PortalActivityFeed = z.infer<typeof portalActivityFeedSchema>

export const portalGoalHoursSchema = z.object({
  object: z.literal('portal.goal-hours'),
  goalId: z.string().nullable(),
  goalName: z.string().nullable(),
  hours: z.number(),
})
export type PortalGoalHours = z.infer<typeof portalGoalHoursSchema>

export const portalInvoiceSchema = z.object({
  object: z.literal('portal.invoice'),
  invoiceId: z.string(),
  status: z.string(),
  billedHours: z.number(),
  entryCount: z.number(),
})
export type PortalInvoice = z.infer<typeof portalInvoiceSchema>

export const portalCommentArraySchema = z.array(portalCommentSchema)
export type PortalCommentArray = z.infer<typeof portalCommentArraySchema>

export const portalGoalCommentArraySchema = z.array(portalGoalCommentSchema)
export type PortalGoalCommentArray = z.infer<
  typeof portalGoalCommentArraySchema
>

export const portalGoalHoursArraySchema = z.array(portalGoalHoursSchema)
export type PortalGoalHoursArray = z.infer<typeof portalGoalHoursArraySchema>

export const portalInvoiceArraySchema = z.array(portalInvoiceSchema)
export type PortalInvoiceArray = z.infer<typeof portalInvoiceArraySchema>

export interface PortalClientOptions {
  baseUrl: string
  /** First-party service credential for the `projects` audience. Server-only. */
  credential: ServiceCredential
  actingUserId: string
  fetch?: typeof fetch
  requestId?: string
}

export const unfollowResultSchema = z.object({
  unfollowed: z.boolean(),
})
export type UnfollowResult = z.infer<typeof unfollowResultSchema>

export type SubscriptionSubjectType = 'project' | 'work-item'

export interface SubscriptionSubject {
  subjectType: SubscriptionSubjectType
  subjectId: string
}

export const subscriptionSchema = z.object({
  object: z.literal('projects.subscription'),
  subjectType: z.enum(['project', 'work-item']),
  subjectId: z.string(),
  userId: z.string(),
  subscribed: z.boolean(),
  optedOut: z.boolean(),
})
export type Subscription = z.infer<typeof subscriptionSchema>

export const NOTIFICATION_KINDS = [
  'mention',
  'client-grant-invite',
  'code.review-requested',
  'code.changes-requested',
  'code.checks-failed',
  'code.merged',
  'code.integration-disconnected',
  'update_reminder',
  'github_sync_conflict',
  'automation',
  'triage',
  'daily_review',
  'agent.needs-input',
  'agent.needs-approval',
  'agent.failed',
  'agent.stale',
  'agent.ready-for-review',
] as const
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number]

export const notificationPreferencesSchema = z.object({
  object: z.literal('projects.notification-preferences'),
  userId: z.string(),
  kinds: z.array(z.object({ kind: z.string(), enabled: z.boolean() })),
})
export type NotificationPreferences = z.infer<
  typeof notificationPreferencesSchema
>

export interface UpdateNotificationPreferencesInput {
  kinds: Partial<Record<NotificationKind, boolean>>
}

export interface ListActivityQuery extends ActivityFilterQuery {
  limit?: number
  cursor?: string
}

export interface ListClientGrantsQuery {
  limit?: number
  startingAfter?: string
  includeRevoked?: boolean
}

export interface PortalListQuery {
  limit?: number
  startingAfter?: string
}

export interface PortalActivityQuery {
  limit?: number
  cursor?: string
}

export const customModuleScopeSchema = z.enum(['org', 'project'])
export type CustomModuleScope = z.infer<typeof customModuleScopeSchema>

export const customModuleSchema = z.object({
  object: z.literal('projects.custom-module'),
  id: z.string(),
  scope: customModuleScopeSchema,
  projectId: z.string().nullable(),
  key: z.string(),
  singularName: z.string(),
  pluralName: z.string(),
  icon: z.string().nullable(),
  version: z.number(),
  detailLayout: customRecordDetailLayoutSchema.optional(),
  restrictedToRoleKeys: z.array(z.string()),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type CustomModule = z.infer<typeof customModuleSchema>
export const customModuleListSchema = createListSchema(customModuleSchema)
export type CustomModuleList = z.infer<typeof customModuleListSchema>

export const customModuleFieldSchema = z.object({
  object: z.literal('projects.custom-module-field'),
  id: z.string(),
  moduleId: z.string(),
  key: z.string(),
  label: z.string(),
  fieldType: z.string(),
  options: z.unknown(),
  required: z.boolean(),
  position: z.number(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type CustomModuleField = z.infer<typeof customModuleFieldSchema>
export const customModuleFieldListSchema = createListSchema(
  customModuleFieldSchema
)
export type CustomModuleFieldList = z.infer<typeof customModuleFieldListSchema>

export const customModuleStatusSchema = z.object({
  object: z.literal('projects.custom-module-status'),
  id: z.string(),
  moduleId: z.string(),
  key: z.string(),
  label: z.string(),
  category: z.enum(['open', 'in-progress', 'done']),
  position: z.number(),
  isDefault: z.boolean(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type CustomModuleStatus = z.infer<typeof customModuleStatusSchema>
export const customModuleStatusListSchema = createListSchema(
  customModuleStatusSchema
)
export type CustomModuleStatusList = z.infer<
  typeof customModuleStatusListSchema
>

export const customRecordSchema = z.object({
  object: z.literal('projects.custom-record'),
  id: z.string(),
  moduleId: z.string(),
  moduleKey: z.string(),
  projectId: z.string().nullable(),
  title: z.string(),
  statusKey: z.string(),
  fields: z.record(
    z.string(),
    z.union([
      z.string(),
      z.number(),
      z.boolean(),
      z.array(z.string()),
      z.null(),
    ])
  ),
  createdBy: z.string().nullable(),
  updatedBy: z.string().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type CustomRecord = z.infer<typeof customRecordSchema>
export const customRecordListSchema = createListSchema(customRecordSchema)
export type CustomRecordList = z.infer<typeof customRecordListSchema>

export const customModuleLinkSchema = z.object({
  object: z.literal('projects.custom-module-link'),
  id: z.string(),
  sourceRecordId: z.string(),
  targetType: z.enum(['record', 'work-item', 'project', 'goal']),
  targetId: z.string(),
  relation: z.string(),
  createdBy: z.string().nullable(),
  createdAt: z.number(),
})
export type CustomModuleLink = z.infer<typeof customModuleLinkSchema>
export const customModuleLinkListSchema = createListSchema(
  customModuleLinkSchema
)
export type CustomModuleLinkList = z.infer<typeof customModuleLinkListSchema>

export const customModuleCountRowSchema = z.object({
  key: z.string(),
  label: z.string(),
  count: z.number(),
})
export type CustomModuleCountRow = z.infer<typeof customModuleCountRowSchema>

export const customModuleStatusReportSchema = z.object({
  object: z.literal('projects.custom-module-status-report'),
  moduleId: z.string(),
  moduleKey: z.string(),
  total: z.number(),
  byStatus: z.array(customModuleCountRowSchema),
})
export type CustomModuleStatusReport = z.infer<
  typeof customModuleStatusReportSchema
>

export const customModuleFieldReportSchema = z.object({
  object: z.literal('projects.custom-module-field-report'),
  moduleId: z.string(),
  moduleKey: z.string(),
  fieldKey: z.string(),
  total: z.number(),
  byValue: z.array(customModuleCountRowSchema),
})
export type CustomModuleFieldReport = z.infer<
  typeof customModuleFieldReportSchema
>

export const customModuleCreatedReportSchema = z.object({
  object: z.literal('projects.custom-module-created-report'),
  moduleId: z.string(),
  moduleKey: z.string(),
  from: z.number(),
  to: z.number(),
  total: z.number(),
  perDay: z.array(z.object({ day: z.string(), count: z.number() })),
})
export type CustomModuleCreatedReport = z.infer<
  typeof customModuleCreatedReportSchema
>

export const dashboardWidgetSchema = z.object({
  object: z.literal('projects.dashboard-widget'),
  id: z.string(),
  userId: z.string().nullable(),
  kind: z.enum(['record-count', 'status-breakdown', 'recent-records']),
  moduleId: z.string(),
  config: z.unknown(),
  position: z.number(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type DashboardWidget = z.infer<typeof dashboardWidgetSchema>
export const dashboardWidgetListSchema = createListSchema(dashboardWidgetSchema)
export type DashboardWidgetList = z.infer<typeof dashboardWidgetListSchema>

export interface CreateCustomModuleInput {
  scope: 'org' | 'project'
  projectId?: string | null
  key: string
  singularName: string
  pluralName: string
  icon?: string | null
  restrictedToRoleKeys?: string[]
}

export interface UpdateCustomModuleInput {
  scope?: 'org' | 'project'
  projectId?: string | null
  singularName?: string
  pluralName?: string
  icon?: string | null
  restrictedToRoleKeys?: string[] | null
}

export interface CreateCustomModuleFieldInput {
  key: string
  label: string
  fieldType: string
  options?: Array<{ key: string; label: string }>
  required?: boolean
  position?: number
}

export interface UpdateCustomModuleFieldInput {
  label?: string
  fieldType?: string
  options?: Array<{ key: string; label: string }>
  required?: boolean
  position?: number
}

export interface CreateCustomModuleStatusInput {
  key: string
  label: string
  category: 'open' | 'in-progress' | 'done'
  position?: number
  isDefault?: boolean
}

export interface UpdateCustomModuleStatusInput {
  label?: string
  category?: 'open' | 'in-progress' | 'done'
  position?: number
  isDefault?: boolean
}

export interface CustomRecordFieldInput {
  key: string
  value: string | number | boolean | string[] | null
}

export interface CreateCustomRecordInput {
  projectId?: string | null
  title: string
  statusKey?: string
  fields?: CustomRecordFieldInput[]
  createdBy?: string | null
}

export interface UpdateCustomRecordInput {
  projectId?: string | null
  title?: string
  statusKey?: string
  fields?: CustomRecordFieldInput[]
  updatedBy?: string | null
}

export interface ListCustomRecordsQuery {
  limit?: number
  sort?: import('./types/custom-record-sort.js').CustomRecordSort
  startingAfter?: string
  endingBefore?: string
  status?: string
  projectId?: string
  q?: string
  fieldKey?: string
  fieldValue?: string
}

export interface CreateCustomModuleLinkInput {
  targetType: 'record' | 'work-item' | 'project' | 'goal'
  targetId: string
  relation: string
  createdBy?: string | null
}

export interface GetCustomModuleReportQuery {
  from?: number
  to?: number
  fieldKey?: string
  format?: 'json' | 'csv'
}

export interface CreateDashboardWidgetInput {
  kind: 'record-count' | 'status-breakdown' | 'recent-records'
  moduleId: string
  userId?: string | null
  config?: Record<string, unknown>
  position?: number
}

export interface UpdateDashboardWidgetInput {
  kind?: 'record-count' | 'status-breakdown' | 'recent-records'
  userId?: string | null
  config?: Record<string, unknown>
  position?: number
}

export interface ListDashboardWidgetsQuery {
  moduleId?: string
  userId?: string
}

export const repositorySchema = z.object({
  object: z.literal('projects.repository'),
  id: z.string(),
  tenantId: z.string(),
  name: z.string(),
  url: z.string().nullable(),
  providerKey: z.string().nullable(),
  defaultBranch: z.string().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type Repository = z.infer<typeof repositorySchema>
export const repositoryListSchema = createListSchema(repositorySchema)
export type RepositoryList = z.infer<typeof repositoryListSchema>
export type CreateRepositoryInput = {
  name: string
  url?: string | null
  providerKey?: string | null
  defaultBranch?: string | null
}
export type UpdateRepositoryInput = {
  name?: string
  url?: string | null
  providerKey?: string | null
  defaultBranch?: string | null
}

export const projectRepositorySchema = z.object({
  rootPath: z.string().optional(),
  object: z.literal('projects.project-repository'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  repositoryId: z.string(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type ProjectRepository = z.infer<typeof projectRepositorySchema>
export const projectRepositoryListSchema = createListSchema(
  projectRepositorySchema
)
export type ProjectRepositoryList = z.infer<typeof projectRepositoryListSchema>

export const HARNESS_SESSION_STATUSES = ['active', 'completed'] as const
export const harnessSessionStatusSchema = z.enum(HARNESS_SESSION_STATUSES)
export type HarnessSessionStatus = z.infer<typeof harnessSessionStatusSchema>

export const harnessSessionSchema = z.object({
  object: z.literal('projects.harness-session'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string().nullable(),
  repositoryId: z.string().nullable(),
  userId: z.string().nullable(),
  harnessKey: z.string().nullable(),
  harnessVersion: z.string().nullable(),
  clientName: z.string().nullable(),
  clientVersion: z.string().nullable(),
  externalSessionId: z.string().nullable(),
  sourceRef: z.string().nullable(),
  parentSessionId: z.string().nullable(),
  status: harnessSessionStatusSchema,
  startedAt: z.number(),
  endedAt: z.number().nullable(),
  lastSeenAt: z.number(),
  metadata: z.record(z.string(), z.unknown()).nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type HarnessSession = z.infer<typeof harnessSessionSchema>
export const harnessSessionListSchema = createListSchema(harnessSessionSchema)
export type HarnessSessionList = z.infer<typeof harnessSessionListSchema>
export type CreateHarnessSessionInput = {
  projectId?: string | null
  repositoryId?: string | null
  userId?: string | null
  harnessKey?: string | null
  harnessVersion?: string | null
  clientName?: string | null
  clientVersion?: string | null
  externalSessionId?: string | null
  sourceRef?: string | null
  parentSessionId?: string | null
  metadata?: Record<string, unknown> | null
  startedAt?: number | null
}

export const aiProviderSchema = z.object({
  object: z.literal('projects.ai-provider'),
  id: z.string(),
  key: z.string(),
  name: z.string(),
  iconKey: z.string().nullable(),
  organizationKey: z.string().nullable().optional(),
  websiteUrl: z.string().nullable().optional(),
  documentationUrl: z.string().nullable().optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type AiProvider = z.infer<typeof aiProviderSchema>
export const aiProviderListSchema = createListSchema(aiProviderSchema)
export type AiProviderList = z.infer<typeof aiProviderListSchema>

export const aiModelFamilySchema = z.object({
  key: z.string(),
  name: z.string(),
  developerOrgKey: z.string().nullable(),
  parentKey: z.string().nullable(),
  sourceKey: z.string().nullable(),
})
export type AiModelFamily = z.infer<typeof aiModelFamilySchema>

export const aiModelSchema = z.object({
  object: z.literal('projects.ai-model'),
  id: z.string(),
  key: z.string(),
  name: z.string(),
  providerKey: z.string(),
  iconKey: z.string().nullable(),
  aliases: z.array(z.string()),
  familyKey: z.string().nullable().optional(),
  familyName: z.string().nullable().optional(),
  description: z.string().nullable().optional(),
  knowledgeCutoff: z.string().nullable().optional(),
  openWeights: z.boolean().nullable().optional(),
  lastUpdatedAt: z.number().nullable().optional(),
  upstreamModelId: z.string().nullable().optional(),
  developerOrgKey: z.string().nullable().optional(),
  developerName: z.string().nullable().optional(),
  developerLogoKey: z.string().nullable().optional(),
  firstSeenAt: z.number().nullable().optional(),
  lastSeenAt: z.number().nullable().optional(),
  lastVerifiedAt: z.number().nullable().optional(),
  metadata: z.record(z.string(), z.unknown()).nullable().optional(),
  lifecycle: aiLifecycleSchema.nullable().optional(),
  recordClass: catalogRecordClassSchema.nullable().optional(),
  verificationStatus: verificationStatusSchema.nullable().optional(),
  capabilities: z.record(z.string(), z.boolean()).nullable().optional(),
  contextWindow: z.number().int().positive().nullable().optional(),
  maxOutputTokens: z.number().int().positive().nullable().optional(),
  releasedAt: z.number().nullable().optional(),
  deprecatedAt: z.number().nullable().optional(),
  documentationUrl: z.string().nullable().optional(),
  sourceKey: z.string().nullable().optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type AiModel = z.infer<typeof aiModelSchema>
export const aiModelListSchema = createListSchema(aiModelSchema)
export type AiModelList = z.infer<typeof aiModelListSchema>

export const aiModelPricingRuleSchema = z
  .object({
    type: z.string(),
    above: z.number().optional(),
    input: z.union([z.string(), z.number()]).optional(),
    output: z.union([z.string(), z.number()]).optional(),
    cacheRead: z.union([z.string(), z.number()]).optional(),
    cacheWrite: z.union([z.string(), z.number()]).optional(),
  })
  .passthrough()
export type AiModelPricingRule = z.infer<typeof aiModelPricingRuleSchema>

export const aiModelPriceSchema = z.object({
  routeKey: z.string(),
  routeName: z.string(),
  providerKey: z.string().nullable(),
  providerName: z.string().nullable(),
  serviceTier: z.string().nullable(),
  inputPerMillion: z.string().nullable(),
  outputPerMillion: z.string().nullable(),
  cachedInputPerMillion: z.string().nullable(),
  cacheWritePerMillion: z.string().nullable(),
  reasoningPerMillion: z.string().nullable(),
  pricingRules: z.array(aiModelPricingRuleSchema),
  currency: z.string(),
  effectiveFrom: z.number(),
  sourceKey: z.string().nullable(),
})
export type AiModelPrice = z.infer<typeof aiModelPriceSchema>
export const aiModelPriceListSchema = createListSchema(aiModelPriceSchema)
export type AiModelPriceList = z.infer<typeof aiModelPriceListSchema>
export const aiModelPricesByModelSchema = z.object({
  prices: z.record(z.string(), z.array(aiModelPriceSchema)),
})
export type AiModelPricesByModel = z.infer<typeof aiModelPricesByModelSchema>

export const AI_CATALOG_SEARCH_CAPABILITIES = [
  'tools',
  'reasoning',
  'image-input',
  'open-weights',
  'text-output',
] as const
export const aiCatalogSearchCapabilitySchema = z.enum(
  AI_CATALOG_SEARCH_CAPABILITIES
)
export type AiCatalogSearchCapability = z.infer<
  typeof aiCatalogSearchCapabilitySchema
>

export const aiCatalogFamilyPathNodeSchema = z.object({
  key: z.string(),
  name: z.string(),
})
export type AiCatalogFamilyPathNode = z.infer<
  typeof aiCatalogFamilyPathNodeSchema
>

export const AI_CATALOG_MATCH_FIELDS = [
  'key',
  'name',
  'alias',
  'family',
  'developer',
] as const
export const aiCatalogMatchFieldSchema = z.enum(AI_CATALOG_MATCH_FIELDS)
export type AiCatalogMatchField = z.infer<typeof aiCatalogMatchFieldSchema>

export const aiCatalogSearchResultSchema = z.object({
  model: aiModelSchema,
  familyPath: z.array(aiCatalogFamilyPathNodeSchema),
  efforts: z.array(z.string()),
  matchedOn: aiCatalogMatchFieldSchema,
  usage30d: z.number().int().nonnegative(),
  installed: z.boolean(),
  deprecated: z.boolean(),
})
export type AiCatalogSearchResult = z.infer<typeof aiCatalogSearchResultSchema>

export const aiCatalogSearchListSchema = z.object({
  object: z.literal('list'),
  data: z.array(aiCatalogSearchResultSchema),
  has_more: z.boolean(),
  next_cursor: z.string().nullable().optional(),
  effort: z.string().nullable(),
})
export type AiCatalogSearchList = z.infer<typeof aiCatalogSearchListSchema>

export const aiCatalogFamilySummarySchema = z.object({
  key: z.string(),
  name: z.string(),
  developerOrgKey: z.string().nullable(),
  parentKey: z.string().nullable(),
  modelCount: z.number().int().nonnegative(),
  childCount: z.number().int().nonnegative(),
})
export type AiCatalogFamilySummary = z.infer<
  typeof aiCatalogFamilySummarySchema
>
export const aiCatalogFamilyListSchema = createListSchema(
  aiCatalogFamilySummarySchema
)
export type AiCatalogFamilyList = z.infer<typeof aiCatalogFamilyListSchema>

export const aiCatalogFamilyTreeNodeSchema =
  aiCatalogFamilySummarySchema.extend({
    children: z.array(aiCatalogFamilySummarySchema),
  })
export type AiCatalogFamilyTreeNode = z.infer<
  typeof aiCatalogFamilyTreeNodeSchema
>

export const aiCatalogFamilyDetailSchema = z.object({
  object: z.literal('projects.ai-model-family-detail'),
  family: aiCatalogFamilySummarySchema.extend({
    sourceKey: z.string().nullable().optional(),
  }),
  path: z.array(aiCatalogFamilyPathNodeSchema),
  children: z.array(aiCatalogFamilySummarySchema),
  models: z.array(aiCatalogSearchResultSchema),
})
export type AiCatalogFamilyDetail = z.infer<typeof aiCatalogFamilyDetailSchema>

export const aiCatalogDeveloperSummarySchema = z.object({
  key: z.string(),
  name: z.string(),
  logoKey: z.string().nullable(),
  modelCount: z.number().int().nonnegative(),
  familyCount: z.number().int().nonnegative(),
})
export type AiCatalogDeveloperSummary = z.infer<
  typeof aiCatalogDeveloperSummarySchema
>
export const aiCatalogDeveloperListSchema = createListSchema(
  aiCatalogDeveloperSummarySchema
)
export type AiCatalogDeveloperList = z.infer<
  typeof aiCatalogDeveloperListSchema
>

export const aiCatalogDeveloperDetailSchema = z.object({
  object: z.literal('projects.ai-developer-detail'),
  developer: aiOrganizationSchema,
  families: z.array(aiCatalogFamilyTreeNodeSchema),
  providers: z.array(aiProviderSchema),
})
export type AiCatalogDeveloperDetail = z.infer<
  typeof aiCatalogDeveloperDetailSchema
>

export const aiObservationLookupResultSchema = z.object({
  object: z.literal('projects.ai-observation-lookup'),
  found: z.boolean(),
  author: z.string().nullable(),
  license: z.string().nullable(),
  baseModels: z.array(z.string()),
  suggestedModelKey: z.string().nullable(),
})
export type AiObservationLookupResult = z.infer<
  typeof aiObservationLookupResultSchema
>

export const aiCatalogSyncRunSchema = z.object({
  id: z.string(),
  sourceKey: z.string(),
  startedAt: z.number(),
  completedAt: z.number().nullable(),
  status: z.string(),
  entitiesSeen: z.number().int().nonnegative(),
  entitiesCreated: z.number().int().nonnegative(),
  entitiesUpdated: z.number().int().nonnegative(),
  entitiesUnchanged: z.number().int().nonnegative(),
  entitiesSkippedByPrecedence: z.number().int().nonnegative(),
  aliasesAdded: z.number().int().nonnegative(),
  conflicts: z.number().int().nonnegative(),
  failures: z.number().int().nonnegative(),
  errorSummary: z.string().nullable(),
  notModified: z.boolean(),
})
export type AiCatalogSyncRun = z.infer<typeof aiCatalogSyncRunSchema>
export const aiCatalogSyncRunListSchema = createListSchema(
  aiCatalogSyncRunSchema
)
export type AiCatalogSyncRunList = z.infer<typeof aiCatalogSyncRunListSchema>

export const aiCatalogSourceStatusSchema = z.object({
  key: z.string(),
  name: z.string(),
  type: z.string(),
  enabled: z.boolean(),
  priority: z.number().int(),
  lastCheckedAt: z.number().nullable(),
  lastSyncAt: z.number().nullable(),
  lastSuccessfulSyncAt: z.number().nullable(),
  lastRun: aiCatalogSyncRunSchema.nullable(),
})
export type AiCatalogSourceStatus = z.infer<typeof aiCatalogSourceStatusSchema>

export const aiCatalogSyncStatusSchema = z.object({
  object: z.literal('projects.ai-catalog-sync-status'),
  sources: z.array(aiCatalogSourceStatusSchema),
  runs: z.array(aiCatalogSyncRunSchema),
})
export type AiCatalogSyncStatus = z.infer<typeof aiCatalogSyncStatusSchema>

export const aiCatalogDeprecationSchema = z.object({
  modelKey: z.string(),
  modelName: z.string(),
  lifecycle: z.string(),
  deprecatedAt: z.number().nullable(),
  replacementModelKey: z.string().nullable(),
  replacementModelName: z.string().nullable(),
  executions30d: z.number().int().nonnegative(),
  lastUsedAt: z.number().nullable(),
  inRoutingPolicy: z.boolean(),
})
export type AiCatalogDeprecation = z.infer<typeof aiCatalogDeprecationSchema>
export const aiCatalogDeprecationListSchema = createListSchema(
  aiCatalogDeprecationSchema
)
export type AiCatalogDeprecationList = z.infer<
  typeof aiCatalogDeprecationListSchema
>

export const aiCatalogFieldChangeSchema = z.object({
  field: z.string(),
  before: z.unknown(),
  after: z.unknown(),
})
export type AiCatalogFieldChange = z.infer<typeof aiCatalogFieldChangeSchema>

export const aiCatalogFamilyUpdateInputSchema = z.strictObject({
  name: z.string().trim().min(1).max(200).optional(),
  parentKey: z.string().trim().min(1).max(200).nullable().optional(),
})
export type AiCatalogFamilyUpdateInput = z.infer<
  typeof aiCatalogFamilyUpdateInputSchema
>

export const aiCatalogFamilyUpdateResultSchema = z.object({
  object: z.literal('projects.ai-model-family'),
  key: z.string(),
  name: z.string(),
  developerOrgKey: z.string().nullable(),
  parentKey: z.string().nullable(),
  sourceKey: z.string().nullable(),
  updatedAt: z.number(),
  changes: z.array(aiCatalogFieldChangeSchema),
})
export type AiCatalogFamilyUpdateResult = z.infer<
  typeof aiCatalogFamilyUpdateResultSchema
>

export const aiCatalogModelUpdateInputSchema = z.strictObject({
  name: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(4000).nullable().optional(),
  lifecycle: aiLifecycleSchema.optional(),
  deprecatedAt: z.number().int().nonnegative().nullable().optional(),
  replacementModelKey: z
    .string()
    .trim()
    .min(1)
    .max(AI_MODEL_KEY_MAX)
    .nullable()
    .optional(),
})
export type AiCatalogModelUpdateInput = z.infer<
  typeof aiCatalogModelUpdateInputSchema
>

export const aiCatalogModelUpdateResultSchema = z.object({
  object: z.literal('projects.ai-model-update'),
  model: aiModelSchema,
  changes: z.array(aiCatalogFieldChangeSchema),
})
export type AiCatalogModelUpdateResult = z.infer<
  typeof aiCatalogModelUpdateResultSchema
>

export const aiCatalogSyncTriggerResultSchema = z
  .object({
    object: z.literal('ai_catalog_sync').optional(),
    skipped: z.literal('already-running').optional(),
    runs: z.array(z.record(z.string(), z.unknown())).optional(),
    reconciliation: z
      .object({
        examined: z.number().int().nonnegative(),
        resolved: z.number().int().nonnegative(),
        executionsUpdated: z.number().int().nonnegative(),
      })
      .optional(),
  })
  .passthrough()
export type AiCatalogSyncTriggerResult = z.infer<
  typeof aiCatalogSyncTriggerResultSchema
>

export const aiHarnessSchema = z.object({
  object: z.literal('projects.ai-harness'),
  id: z.string(),
  key: z.string(),
  name: z.string(),
  iconKey: z.string().nullable(),
  providerKey: z.string().nullable(),
  capabilities: z.array(z.string()),
  kind: aiHarnessKindSchema.nullable().optional(),
  status: aiHarnessStatusSchema.nullable().optional(),
  organizationKey: z.string().nullable().optional(),
  websiteUrl: z.string().nullable().optional(),
  documentationUrl: z.string().nullable().optional(),
  openSource: z.boolean().nullable().optional(),
  repositoryUrl: z.string().nullable().optional(),
  discoveryAdapter: z.string().nullable().optional(),
  sourceKey: z.string().nullable().optional(),
  firstSeenAt: z.number().nullable().optional(),
  lastSeenAt: z.number().nullable().optional(),
  lastVerifiedAt: z.number().nullable().optional(),
  verificationStatus: verificationStatusSchema.nullable().optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type AiHarness = z.infer<typeof aiHarnessSchema>
export const aiHarnessListSchema = createListSchema(aiHarnessSchema)
export type AiHarnessList = z.infer<typeof aiHarnessListSchema>

export const aiRouteSchema = z.object({
  object: z.literal('projects.ai-route'),
  id: z.string(),
  key: z.string(),
  name: z.string(),
  gatewayProviderKey: z.string().nullable(),
  kind: z
    .enum(['native', 'gateway', 'subscription', 'local'])
    .nullable()
    .optional(),
  status: z
    .enum(['active', 'deprecated', 'retired', 'observed', 'unknown'])
    .nullable()
    .optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type AiRoute = z.infer<typeof aiRouteSchema>
export const aiRouteListSchema = createListSchema(aiRouteSchema)
export type AiRouteList = z.infer<typeof aiRouteListSchema>

export const aiHarnessRouteSchema = z.object({
  object: z.literal('projects.ai-harness-route'),
  id: z.string(),
  harnessKey: z.string(),
  routeKey: z.string(),
  providerKey: z.string().nullable(),
  createdAt: z.number(),
})
export type AiHarnessRoute = z.infer<typeof aiHarnessRouteSchema>
export const aiHarnessRouteListSchema = createListSchema(aiHarnessRouteSchema)
export type AiHarnessRouteList = z.infer<typeof aiHarnessRouteListSchema>

export type ResolveAiAttributionInput = {
  harnessKey?: string | null
  modelKey?: string | null
  routeKey?: string | null
}
export const resolvedAiAttributionSchema = z.object({
  object: z.literal('projects.ai-attribution'),
  provider: aiProviderSchema.nullable(),
  harness: aiHarnessSchema.nullable(),
  model: aiModelSchema.nullable(),
  route: aiRouteSchema.nullable(),
  harnessRoute: aiHarnessRouteSchema.nullable(),
})
export type ResolvedAiAttribution = z.infer<typeof resolvedAiAttributionSchema>

export const trackingPolicySnapshotSchema = z.object({
  trackingMode: z.enum(['light', 'standard', 'strict']),
  planPolicy: z.enum(['off', 'on-demand', 'required']),
  reportPolicy: z.enum(['none', 'delegated-only', 'all-executions']),
  verificationPolicy: z.enum(['off', 'recommended', 'required']),
  docsImpactPolicy: z.enum(['off', 'ask-on-change', 'required']),
  docsEnforcementPolicy: z.enum(['advisory', 'required-for-health']).optional(),
  reconciliationPolicy: z.enum(['off', 'recommended', 'required']),
  developmentLinkPolicy: z.enum(['off', 'when-known', 'required-for-health']),
})
export type TrackingPolicySnapshot = z.infer<
  typeof trackingPolicySnapshotSchema
>

export const runSchema = z.object({
  milestones: z.array(runMilestoneSchema).optional(),
  attempts: z
    .array(
      z.object({
        issueId: z.string(),
        executionId: z.string(),
        number: z.number().int().positive(),
        outcome: z
          .enum(['partial', 'completed', 'failed', 'canceled'])
          .nullable(),
        briefId: z.string().nullable(),
        briefRevision: z.number().int().nullable(),
      })
    )
    .optional(),
  issueLifecycleResolution: z
    .object({
      state: z.literal('completed'),
      finalIssueState: z.string(),
      resolvedAt: z.number(),
      resolvedByUserId: z.string().nullable(),
    })
    .optional(),
  finalization: z
    .object({
      execution: z.object({ id: z.string(), status: z.string() }).optional(),
      issueCategory: z.string().nullable().optional(),
      supersededByRunId: z.string().nullable().optional(),
      state: z.literal('terminal'),
      idempotentReplay: z.boolean(),
      issueLifecycle: z.enum(['completed', 'blocked', 'unchanged']),
      issueLifecycleReason: z.string().nullable(),
      previousIssueState: z.string().nullable(),
      finalIssueState: z.string().nullable(),
      warnings: z.array(z.string()).optional(),
    })
    .optional(),
  lifecycleCapabilities: z
    .object({
      allowedTransitions: z.array(z.string()),
      allowedCompletionResults: z.array(z.string()),
      completionBlockers: z.array(z.string()),
    })
    .optional(),
  object: z.literal('projects.run'),
  id: z.string(),
  tenantId: z.string(),
  issueId: z.string(),
  projectId: z.string(),
  number: z.number(),
  title: z.string(),
  status: runStatusSchema,
  strategy: runStrategySchema,
  baseBranch: z.string().nullable(),
  workingBranch: z.string().nullable(),
  targets: z.array(z.string()),
  startedAt: z.number().nullable(),
  completedAt: z.number().nullable(),
  declaredWait: z
    .object({ reason: z.string(), expectedUntil: z.number().int() })
    .nullable()
    .optional(),
  createdByUserId: z.string().nullable(),
  sourceRef: z.string().nullable(),
  planId: z.string().nullable().default(null),
  planRevisionId: z.string().nullable().default(null),
  harnessSessionId: z.string().nullable().default(null),
  executionPattern: executionPatternSchema.nullable().default(null),
  baseRevision: z.string().nullable().default(null),
  result: runResultSchema.nullable().default(null),
  completionSummary: z.string().nullable().default(null),
  docsStatus: z.string().nullable().default(null),
  trackingPolicySnapshot: trackingPolicySnapshotSchema.nullable().default(null),
  reconciledAt: z.number().nullable().optional(),
  reconciledByExecutionId: z.string().nullable().optional(),
  reconciliationSourceRef: z.string().nullable().optional(),
  documentationEvidence: z
    .array(runDocumentationEvidenceSchema)
    .max(100)
    .optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type Run = z.infer<typeof runSchema>
export const runListSchema = createListSchema(runSchema)
export type RunList = z.infer<typeof runListSchema>

/** A Run as listed across projects. */
export const runListItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  status: runStatusSchema,
  issueKey: z.string(),
  issueTitle: z.string(),
  issueStatus: z.string(),
  projectKey: z.string(),
  planId: z.string().nullable(),
  updatedAt: z.number().int(),
  openSessions: z.number().int(),
})
export type RunListItem = z.infer<typeof runListItemSchema>
export const runListItemListSchema = createListSchema(runListItemSchema).extend(
  {
    next_cursor: z.string().nullable().optional(),
  }
)
export type RunListItemList = z.infer<typeof runListItemListSchema>

export interface ListRunsParams {
  /** One or several Run statuses, or `open` for all that have not ended. */
  status?:
    | z.infer<typeof runStatusSchema>
    | 'open'
    | (z.infer<typeof runStatusSchema> | 'open')[]
  project?: string
  goal?: string
  issue?: string
  plan?: string
  /** Category of the Issue's status, such as `completed`. */
  issueStatus?:
    'triage' | 'backlog' | 'unstarted' | 'started' | 'completed' | 'canceled'
  createdBy?: string
  updatedBefore?: number
  updatedSince?: number
  limit?: number
  /** `next_cursor` of the page before. */
  startingAfter?: string
}

export const runPlanAdoptionSchema = z.object({
  object: z.literal('projects.run-plan-adoption'),
  id: z.string(),
  tenantId: z.string(),
  runId: z.string(),
  sequence: z.number().int(),
  planId: z.string(),
  planRevisionId: z.string(),
  relation: z.enum(['initial', 'adopted']),
  reason: z.string().nullable(),
  stepId: z.string().nullable(),
  executionId: z.string().nullable(),
  adoptedByUserId: z.string().nullable(),
  adoptedByExecutionId: z.string().nullable(),
  adoptedAt: z.number(),
})
export type RunPlanAdoption = z.infer<typeof runPlanAdoptionSchema>
export const runPlanAdoptionListSchema = createListSchema(runPlanAdoptionSchema)
export type CreateRunInput = {
  supersedesRunId?: string
  title: string
  strategy?: z.infer<typeof runStrategySchema>
  baseBranch?: string | null
  workingBranch?: string | null
  targets?: string[]
  sourceRef?: string | null
  createdByUserId?: string | null
  planId?: string | null
  planRevisionId?: string | null
  harnessSessionId?: string | null
  executionPattern?: z.infer<typeof executionPatternSchema> | null
  baseRevision?: string | null
  result?: z.infer<typeof runResultSchema> | null
  completionSummary?: string | null
}
export type UpdateRunInput = {
  declaredWait?: { reason: string; expectedUntil: number } | null
  title?: string
  status?: z.infer<typeof runStatusSchema>
  strategy?: z.infer<typeof runStrategySchema>
  baseBranch?: string | null
  workingBranch?: string | null
  targets?: string[]
  startedAt?: number | null
  completedAt?: number | null
  planId?: string | null
  planRevisionId?: string | null
  expectedCurrentRevisionId?: string | null
  planAdoptionReason?: string | null
  stepId?: string | null
  harnessSessionId?: string | null
  executionPattern?: z.infer<typeof executionPatternSchema> | null
  baseRevision?: string | null
  result?: z.infer<typeof runResultSchema> | null
  completionSummary?: string | null
  executionId?: string | null
}
export const finalTaskResolutionSchema = z
  .object({
    taskId: z.string().trim().min(1),
    status: z.enum(['completed', 'canceled']),
    reason: z.string().trim().min(1).optional(),
  })
  .refine((value) => value.status !== 'canceled' || !!value.reason, {
    message: 'Canceling authorized work requires a scope-change reason.',
  })
export const finalizationWaiverSchema = z.object({
  kind: z.enum(['verification', 'criterion']),
  id: z.string().trim().min(1),
  reason: z.string().trim().min(1).max(5000),
})
export type CompleteRunInput = {
  cancelChildren?: boolean
  supersededByRunId?: string
  result: NonNullable<UpdateRunInput['result']>
  completionSummary: string
  finalizingExecutionId?: string
  taskResolutions?: z.infer<typeof finalTaskResolutionSchema>[]
  waivers?: z.infer<typeof finalizationWaiverSchema>[]
  /** Complete although Briefs are unfinished, and record why. */
  openBriefsReason?: string
}
export type HumanRunFinalizationInput = Omit<
  CompleteRunInput,
  'finalizingExecutionId'
> & { actorUserId: string }

export const runStepSchema = z.object({
  object: z.literal('projects.run-step'),
  id: z.string(),
  tenantId: z.string(),
  runId: z.string(),
  key: z.string(),
  title: z.string(),
  descriptionMarkdown: z.string(),
  status: stepStatusSchema,
  kind: stepKindSchema.nullable().default(null),
  objectiveMarkdown: z.string().nullable().default(null),
  completionCriteria: z.array(z.string()).nullable().default(null),
  sourceRef: z.string().nullable().default(null),
  position: z.number(),
  startedAt: z.number().nullable().default(null),
  finishedAt: z.number().nullable().default(null),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type RunStep = z.infer<typeof runStepSchema>
export const runStepListSchema = createListSchema(runStepSchema)
export type RunStepList = z.infer<typeof runStepListSchema>
export type CreateRunStepInput = {
  key: string
  title: string
  descriptionMarkdown?: string
  status?: z.infer<typeof stepStatusSchema>
  kind?: z.infer<typeof stepKindSchema> | null
  objectiveMarkdown?: string | null
  completionCriteria?: string[] | null
  sourceRef?: string | null
  position?: number
  executionId?: string | null
}
export type UpdateRunStepInput = {
  title?: string
  descriptionMarkdown?: string | null
  status?: z.infer<typeof stepStatusSchema>
  kind?: z.infer<typeof stepKindSchema> | null
  objectiveMarkdown?: string | null
  completionCriteria?: string[] | null
  sourceRef?: string | null
  position?: number
  startedAt?: number | null
  finishedAt?: number | null
  executionId?: string | null
}

export const issuePlanSchema = z.object({
  object: z.literal('projects.plan'),
  webUrl: z.string().optional(),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  issueId: z.string().nullable().default(null),
  runId: z.string().nullable().default(null),
  revisionId: z.string().nullable().default(null),
  status: z
    .enum(['draft', 'active', 'superseded', 'completed'])
    .default('active'),
  sourceRef: z.string().nullable().default(null),
  createdByUserId: z.string().nullable().default(null),
  createdByExecutionId: z.string().nullable().default(null),
  title: z.string(),
  summary: z.string().nullable().default(null),
  bodyMarkdown: z.string().nullable(),
  contentFormat: z.enum(['markdown', 'richdoc']).default('markdown'),
  revisionCount: z.number(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type IssuePlan = z.infer<typeof issuePlanSchema>
export type CreateIssuePlanInput = {
  title?: string
  summary?: string | null
  bodyMarkdown?: string
  contentFormat?: 'markdown' | 'richdoc'
  content?: unknown
  source?: string
  dryRun?: boolean
  contentPatch?: import('./plans.js').UpdatePlanInput['contentPatch']
  expectedRevisionId?: string
  status?: 'draft' | 'active' | 'superseded' | 'completed'
  sourceRef?: string | null
  createdByUserId?: string | null
  createdByExecutionId?: string | null
  runId?: string | null
}
export type UpdateIssuePlanInput = {
  title?: string
  bodyMarkdown?: string
  status?: 'draft' | 'active' | 'superseded' | 'completed'
  sourceRef?: string | null
}

export const issuePlanRevisionSchema = z.object({
  object: z.literal('projects.plan-revision'),
  id: z.string(),
  planId: z.string(),
  version: z.number().int().positive(),
  title: z.string(),
  bodyMarkdown: z.string(),
  createdByUserId: z.string().nullable().default(null),
  createdByExecutionId: z.string().nullable().default(null),
  createdAt: z.number(),
})
export type IssuePlanRevision = z.infer<typeof issuePlanRevisionSchema>
export const issuePlanRevisionListSchema = createListSchema(
  issuePlanRevisionSchema
)
export type IssuePlanRevisionList = z.infer<typeof issuePlanRevisionListSchema>

export const runTaskAttemptSchema = z.object({
  object: z.literal('projects.run-task-attempt'),
  id: z.string(),
  tenantId: z.string(),
  taskId: z.string(),
  runId: z.string(),
  executionId: z.string().nullable(),
  status: z.union([taskStatusSchema, z.literal('failed')]),
  attemptNumber: z.number().int().positive().default(1),
  sourceRef: z.string().nullable().default(null),
  startedAt: z.number().nullable(),
  completedAt: z.number().nullable(),
  failureReason: z.string().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type RunTaskAttempt = z.infer<typeof runTaskAttemptSchema>
export const runTaskAttemptListSchema = createListSchema(runTaskAttemptSchema)
export type RunTaskAttemptList = z.infer<typeof runTaskAttemptListSchema>
export const runTaskSchema = z.object({
  workerExecutions: z
    .array(
      z.object({
        id: z.string(),
        issueId: z.string(),
        status: z.string(),
        stage: z.string().nullable(),
        stepId: z.string().nullable(),
        briefId: z.string().nullable(),
      })
    )
    .optional(),
  workerStatus: z.string().nullable().optional(),
  object: z.literal('projects.run-task'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  issueId: z.string(),
  planId: z.string().nullable(),
  goalKey: z.string().nullable(),
  parentTaskId: z.string().nullable(),
  key: z.string().nullable(),
  title: z.string(),
  description: z.string(),
  content: z.string().nullable().default(null),
  activeForm: z.string().nullable().default(null),
  taskClass: taskClassSchema.nullable().default(null),
  status: taskStatusSchema,
  position: z.number(),
  priority: z.string(),
  origin: z.enum(['projects', 'harness', 'agent', 'imported']),
  revision: z.number(),
  sourceRef: z.string().nullable(),
  createdByUserId: z.string().nullable(),
  createdByExecutionId: z.string().nullable(),
  assignedExecutionId: z.string().nullable(),
  blockingReason: z.string().nullable(),
  startedAt: z.number().nullable(),
  completedAt: z.number().nullable(),
  canceledAt: z.number().nullable(),
  runAttempt: runTaskAttemptSchema.nullable().default(null),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type RunTask = z.infer<typeof runTaskSchema>
export const runTaskListSchema = createListSchema(runTaskSchema)
export type RunTaskList = z.infer<typeof runTaskListSchema>
export type CreateRunTaskInput = {
  key?: string | null
  title: string
  description?: string
  content?: string | null
  activeForm?: string | null
  taskClass?: z.infer<typeof taskClassSchema> | null
  planId?: string | null
  goalKey?: string | null
  parentTaskId?: string | null
  status?: z.infer<typeof taskStatusSchema>
  position?: number
  priority?: string
  origin?: z.infer<typeof runTaskSchema.shape.origin>
  sourceRef?: string | null
  createdByUserId?: string | null
  createdByExecutionId?: string | null
  assignedExecutionId?: string | null
  blockingReason?: string | null
  runId?: string | null
}
export type UpdateRunTaskInput = {
  retry?: boolean
  attemptStatus?: z.infer<typeof runTaskAttemptSchema.shape.status>
  attemptSourceRef?: string | null
  title?: string
  description?: string
  content?: string | null
  activeForm?: string | null
  taskClass?: z.infer<typeof taskClassSchema> | null
  planId?: string | null
  goalKey?: string | null
  parentTaskId?: string | null
  status?: z.infer<typeof taskStatusSchema>
  position?: number
  priority?: string
  sourceRef?: string | null
  assignedExecutionId?: string | null
  blockingReason?: string | null
  startedAt?: number | null
  completedAt?: number | null
  canceledAt?: number | null
  runId?: string | null
}
export type SyncRunTaskInput = {
  externalTaskId: string
  title: string
  content?: string | null
  activeForm?: string | null
  taskClass?: z.infer<typeof taskClassSchema> | null
  status?: z.infer<typeof taskStatusSchema>
  parentExternalTaskId?: string | null
  position?: number
  metadata?: Record<string, unknown> | null
}
export const runTaskDeletedSchema = z.object({
  object: z.literal('projects.run-task'),
  id: z.string(),
  deleted: z.literal(true),
})
export type RunTaskDeleted = z.infer<typeof runTaskDeletedSchema>

export const briefSchema = z.object({
  kind: briefKindSchema.default('implementation'),
  object: z.literal('projects.brief'),
  id: z.string(),
  tenantId: z.string(),
  /** A Brief belongs to a Run, a plan phase, or both. */
  runId: z.string().nullable(),
  phaseId: z.string().nullable().optional(),
  stepId: z.string().nullable(),
  key: z.string(),
  title: z.string(),
  bodyMarkdown: z.string(),
  objective: z.string().nullable(),
  currentRevision: z.number().int().positive().optional(),
  issuedAt: z.number().nullable().optional(),
  closedAt: z.number().nullable().optional(),
  authorExecutionId: z.string().nullable().optional(),
  authorUserId: z.string().nullable().optional(),
  executionCount: z.number().int().nonnegative().optional(),
  status: briefStatusSchema,
  scopePaths: z.array(z.string()),
  forbiddenPaths: z.array(z.string()),
  recommendedCapability: z.string().nullable(),
  position: z.number(),
  size: briefSizeSchema.nullable().default(null),
  dataLevel: dataLevelSchema.nullable().default(null),
  parentBriefId: z.string().nullable().default(null),
  parentSections: z.array(z.string()).default([]),
  createdAt: z.number(),
  updatedAt: z.number(),
  /** Advisory scope overlaps; only returned by create and update. */
  warnings: z.array(briefScopeOverlapSchema).optional(),
  writingWarnings: z.array(z.string()).optional(),
  missingSections: z.array(z.string()).optional(),
})
export type Brief = z.infer<typeof briefSchema>
export const briefListSchema = createListSchema(briefSchema)
export type BriefList = z.infer<typeof briefListSchema>
export type CreateBriefInput = {
  kind?: BriefKind
  key: string
  title: string
  bodyMarkdown: string
  objective?: string | null
  stepId?: string | null
  /** Plan phase this Brief implements; survives across Runs. */
  phaseId?: string | null
  status?: z.infer<typeof briefStatusSchema>
  scopePaths?: string[]
  forbiddenPaths?: string[]
  recommendedCapability?: string | null
  position?: number
  size?: BriefSize | null
  dataLevel?: DataLevel | null
  parentBriefId?: string | null
  parentSections?: string[]
  executionId?: string | null
}
export const briefRevisionSchema = z.object({
  object: z.literal('projects.brief-revision'),
  id: z.string(),
  tenantId: z.string(),
  briefId: z.string(),
  revision: z.number().int().positive(),
  title: z.string(),
  objective: z.string().nullable(),
  bodyMarkdown: z.string(),
  scopePaths: z.array(z.string()),
  forbiddenPaths: z.array(z.string()),
  snapshot: z.record(z.string(), z.unknown()).nullable(),
  note: z.string().nullable(),
  authorUserId: z.string().nullable(),
  authorExecutionId: z.string().nullable(),
  createdAt: z.number(),
})
export type BriefRevision = z.infer<typeof briefRevisionSchema>
export const briefRevisionListSchema = createListSchema(briefRevisionSchema)
export type BriefRevisionList = z.infer<typeof briefRevisionListSchema>

export type UpdateBriefInput = {
  kind?: BriefKind
  title?: string
  bodyMarkdown?: string
  objective?: string | null
  stepId?: string | null
  status?: z.infer<typeof briefStatusSchema>
  scopePaths?: string[]
  forbiddenPaths?: string[]
  recommendedCapability?: string | null
  position?: number
  size?: BriefSize | null
  dataLevel?: DataLevel | null
  parentBriefId?: string | null
  parentSections?: string[]
  revisionNote?: string | null
  executionId?: string | null
}

export const runDependencySchema = z.object({
  object: z.literal('projects.run-dependency'),
  id: z.string(),
  tenantId: z.string(),
  runId: z.string(),
  fromType: dependencyNodeTypeSchema,
  fromId: z.string(),
  toType: dependencyNodeTypeSchema,
  toId: z.string(),
  createdAt: z.number(),
})
export type RunDependency = z.infer<typeof runDependencySchema>
export const runDependencyListSchema = createListSchema(runDependencySchema)
export type RunDependencyList = z.infer<typeof runDependencyListSchema>
export type CreateRunDependencyInput = {
  fromType: z.infer<typeof dependencyNodeTypeSchema>
  fromId: string
  toType: z.infer<typeof dependencyNodeTypeSchema>
  toId: string
  executionId?: string | null
}

export const decisionAlternativesSchema = z
  .array(
    z.object({
      option: z.string().trim().min(1).max(500),
      reason: z.string().trim().min(1).max(5000),
    })
  )
  .max(20)

export const decisionSchema = z.object({
  object: z.literal('projects.decision'),
  id: z.string(),
  tenantId: z.string(),
  /** Null for a Decision owned by a Plan or phase. */
  runId: z.string().nullable(),
  planId: z.string().nullable().optional(),
  phaseId: z.string().nullable().optional(),
  /**
   * The phases it applies to, by `phaseId` and by reference; empty means the
   * whole Plan. Absent where the read does not look them up.
   */
  phases: z
    .array(
      z.object({ id: z.string(), number: z.number().int(), title: z.string() })
    )
    .optional(),
  stepId: z.string().nullable(),
  title: z.string(),
  kind: z.enum([
    'decision',
    'deviation',
    'constraint',
    'assumption',
    'open-question',
  ]),
  createdByUserId: z.string().nullable(),
  createdByExecutionId: z.string().nullable(),
  bodyMarkdown: z.string(),
  status: decisionStatusSchema,
  supersededById: z.string().nullable(),
  projectId: z.string().nullable(),
  number: z.number().int().nullable(),
  displayId: z.string().nullable(),
  planKey: z.string().nullable(),
  category: decisionCategorySchema.nullable(),
  alternatives: decisionAlternativesSchema,
  consequencesMarkdown: z.string(),
  decidedAt: z.number().nullable(),
  decidedByUserId: z.string().nullable(),
  decidedByExecutionId: z.string().nullable(),
  provenance: z.enum(['native', 'imported', 'git']),
  sourceRef: z.string().nullable(),
  knowledgeSource: z
    .object({
      id: z.string(),
      repositoryId: z.string(),
      path: z.string(),
      commit: z.string().nullable(),
      state: z.enum(['current', 'changed', 'missing', 'conflict']),
    })
    .nullable()
    .optional(),
  currentRevision: z.number().int(),
  /** What an acceptance rests on. Null when not accepted, and for older rows. */
  acceptedVia: z
    .enum(['person', 'approval', 'delivered'])
    .nullable()
    .optional(),
  approvalId: z.string().nullable().optional(),
  acceptedPhaseId: z.string().nullable().optional(),
  acceptedRevision: z.number().int().nullable().optional(),
  /** True when the text changed after it was accepted. */
  changedSinceAccepted: z.boolean().optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type Decision = z.infer<typeof decisionSchema>
export const decisionListSchema = createListSchema(decisionSchema)
export type DecisionList = z.infer<typeof decisionListSchema>

const approvalDecisionSchema = z.object({
  id: z.string(),
  displayId: z.string().nullable(),
  title: z.string(),
})
const approvedDecisionSchema = approvalDecisionSchema.extend({
  /** The revision of the Decision that was approved. */
  revision: z.number().int().nullable(),
})

export const deliveryApprovalCoversSchema = z.strictObject({
  decisions: z.boolean().optional(),
  merges: z.boolean().optional(),
  deploy: z.boolean().optional(),
})

export const deliveryApprovalSchema = z.object({
  object: z.literal('projects.delivery-approval'),
  id: z.string(),
  projectId: z.string(),
  goalId: z.string().nullable(),
  planId: z.string().nullable(),
  planRevisionId: z.string().nullable(),
  covers: z.object({
    decisions: z.boolean(),
    merges: z.boolean(),
    deploy: z.boolean(),
  }),
  /** `chat`: words passed on by an agent session, which 876 cannot prove. */
  via: z.enum(['web', 'chat']),
  approvedByUserId: z.string(),
  approvedByName: z.string().nullable(),
  recordedByExecutionId: z.string().nullable(),
  statement: z.string().nullable(),
  decisions: z.array(approvedDecisionSchema),
  createdAt: z.number(),
  endedAt: z.number().nullable(),
  endedByUserId: z.string().nullable(),
  endReason: z
    .enum(['withdrawn', 'replaced', 'delivered', 'canceled'])
    .nullable(),
})
export type DeliveryApproval = z.infer<typeof deliveryApprovalSchema>

/** No field names a person: the server takes it from the caller. */
export const recordDeliveryApprovalInputSchema = z.strictObject({
  covers: deliveryApprovalCoversSchema.optional(),
  /** The words of the person for a chat approval; an optional note in the web app. */
  statement: z.string().trim().min(1).max(500).optional(),
  /** Decision ids or numbers to leave proposed. */
  except: z
    .array(z.union([z.string().trim().min(1).max(200), z.number().int()]))
    .max(100)
    .optional(),
})
export type RecordDeliveryApprovalInput = z.infer<
  typeof recordDeliveryApprovalInputSchema
>

export const deliveryApprovalResultSchema = z.object({
  object: z.literal('projects.delivery-approval-result'),
  approval: deliveryApprovalSchema,
  accepted: z.array(approvedDecisionSchema),
  stayed: z.array(
    approvalDecisionSchema.extend({
      reason: z.enum(['open-question', 'excepted', 'git-owned', 'not-covered']),
    })
  ),
  /** True when the same approval was already in force. */
  unchanged: z.boolean(),
})
export type DeliveryApprovalResult = z.infer<
  typeof deliveryApprovalResultSchema
>

export const deliveryApprovalStateSchema = z.object({
  object: z.literal('projects.delivery-approval-state'),
  active: deliveryApprovalSchema.nullable(),
  /** Newest first. */
  approvals: z.array(deliveryApprovalSchema),
  /** What approving now would accept. */
  pending: z.array(approvalDecisionSchema),
  /** Open questions, which no approval accepts. */
  open: z.array(approvalDecisionSchema),
  newSinceApproval: z.number().int(),
  /** The Goal or Plan has ended; it takes no approval. */
  ended: z.boolean(),
})
export type DeliveryApprovalState = z.infer<typeof deliveryApprovalStateSchema>
export const decisionInboxItemSchema = decisionSchema.extend({
  scope: z.object({
    kind: z.enum(['plan', 'phase', 'run', 'repository']),
    /** Plan title, "Phase N · title", the Issue key of the Run, or the Git file path. */
    label: z.string(),
    runId: z.string().nullable(),
    planId: z.string().nullable(),
    phaseId: z.string().nullable(),
  }),
  author: z.object({
    kind: z.enum(['execution', 'user', 'git']),
    label: z.string(),
    executionId: z.string().nullable(),
    harnessKey: z.string().nullable(),
  }),
})
export type DecisionInboxItem = z.infer<typeof decisionInboxItemSchema>
export const decisionInboxListSchema = createListSchema(decisionInboxItemSchema)
export type DecisionInboxList = z.infer<typeof decisionInboxListSchema>
export type ListProjectDecisionsInput = {
  q?: string
  /** Defaults to `['proposed']`. */
  status?: z.infer<typeof decisionStatusSchema>[] | string[]
}
export type CreateDecisionInput = {
  title: string
  kind?:
    'decision' | 'deviation' | 'constraint' | 'assumption' | 'open-question'
  bodyMarkdown: string
  category?: z.infer<typeof decisionCategorySchema> | null
  alternatives?: z.infer<typeof decisionAlternativesSchema>
  consequencesMarkdown?: string
  stepId?: string | null
  planId?: string | null
  phaseId?: string | null
  status?: z.infer<typeof decisionStatusSchema>
  provenance?: 'native' | 'imported'
  sourceRef?: string
  executionId?: string | null
  references?: DecisionReferenceInput[]
}
/** Decision owned by a Plan or phase, with no Run (and so no step). */
export type CreateScopedDecisionInput = Omit<
  CreateDecisionInput,
  'stepId' | 'planId' | 'phaseId'
>
export type UpdateDecisionInput = {
  title?: string
  kind?:
    'decision' | 'deviation' | 'constraint' | 'assumption' | 'open-question'
  bodyMarkdown?: string
  category?: z.infer<typeof decisionCategorySchema> | null
  alternatives?: z.infer<typeof decisionAlternativesSchema>
  consequencesMarkdown?: string
  stepId?: string | null
  status?: z.infer<typeof decisionStatusSchema>
  supersededById?: string | null
  /** Short note from a person accepting or rejecting. */
  reviewNote?: string
  revisionNote?: string
  executionId?: string | null
}

export const decisionTargetTypeSchema = z.enum([
  'plan',
  'plan-document',
  'phase',
  'brief',
  'issue',
  'goal',
  'doc',
  'software-entity',
  'software-setting',
  'software-setting-default',
  'code-path',
  'pull-request',
  'decision',
  'execution',
  'report',
  'release',
])
export const decisionRelationSchema = z.enum([
  'governs',
  'implements',
  'documents',
  'supports',
  'conflicts-with',
])
export const decisionReferenceInputSchema = z.strictObject({
  targetType: decisionTargetTypeSchema,
  targetId: z.string().trim().min(1).max(1000),
  targetBlockId: z.string().trim().max(200).optional(),
  relation: decisionRelationSchema,
  pinRevision: z.boolean().optional(),
})
export const decisionReferenceRemoveSchema = z.strictObject({
  targetType: decisionTargetTypeSchema,
  targetId: z.string().trim().min(1).max(1000),
  relation: decisionRelationSchema,
})
export const decisionReferenceSchema = z.object({
  object: z.literal('projects.decision-reference'),
  id: z.string(),
  decisionId: z.string(),
  targetType: decisionTargetTypeSchema,
  targetId: z.string(),
  targetBlockId: z.string(),
  relation: decisionRelationSchema,
  pinnedRevision: z.number().int().nullable(),
  provenance: z.enum(['native', 'imported', 'parsed']),
  createdAt: z.number(),
  label: z.string().optional(),
  planId: z.string().optional(),
})
export const decisionReferencesSchema = z.object({
  references: z.array(decisionReferenceSchema),
  referencedBy: z.array(decisionReferenceSchema),
})
export const appliedDecisionSchema = z.object({
  reference: decisionReferenceSchema,
  decision: decisionSchema,
})
export type DecisionReference = z.infer<typeof decisionReferenceSchema>
export type DecisionReferenceInput = z.infer<
  typeof decisionReferenceInputSchema
>
export type DecisionReferenceRemove = z.infer<
  typeof decisionReferenceRemoveSchema
>
export type DecisionReferences = z.infer<typeof decisionReferencesSchema>
export type AppliedDecision = z.infer<typeof appliedDecisionSchema>

export const decisionRevisionSchema = z.object({
  object: z.literal('projects.decision-revision'),
  id: z.string(),
  decisionId: z.string(),
  revision: z.number().int(),
  title: z.string(),
  bodyMarkdown: z.string(),
  alternatives: decisionAlternativesSchema,
  consequencesMarkdown: z.string(),
  note: z.string().nullable(),
  createdByUserId: z.string().nullable(),
  createdByExecutionId: z.string().nullable(),
  createdAt: z.number(),
})
export type DecisionRevision = z.infer<typeof decisionRevisionSchema>

export const decisionHistorySchema = z.object({
  revisions: z.array(decisionRevisionSchema),
  supersedes: z.array(decisionSchema),
  supersededBy: decisionSchema.nullable(),
})
export type DecisionHistory = z.infer<typeof decisionHistorySchema>

const impactItem = z.object({
  type: decisionTargetTypeSchema,
  id: z.string(),
  label: z.string(),
  status: z.string().nullable(),
  relation: decisionRelationSchema,
})
export type ImpactItem = z.infer<typeof impactItem>

export const decisionImpactSchema = z.object({
  decisionId: z.string(),
  docs: z.array(impactItem),
  briefs: z.array(impactItem),
  issues: z.array(impactItem),
  goals: z.array(impactItem),
  plans: z.array(impactItem),
  phases: z.array(impactItem),
  softwareEntities: z.array(impactItem),
  dependents: z
    .array(
      z.object({
        type: z.enum([
          'statement',
          'setting',
          'setting-default',
          'doc',
          'test',
        ]),
        id: z.string(),
        label: z.string(),
        status: z.string().nullable(),
        href: z.string().nullable(),
      })
    )
    .optional(),
  codePaths: z.array(impactItem),
  pullRequests: z.array(impactItem),
  releases: z.array(impactItem).optional(),
  conflicts: z.array(impactItem),
})
export type DecisionImpact = z.infer<typeof decisionImpactSchema>

export const decisionCheckSchema = z.object({
  code: z.enum([
    'conflicting-accepted',
    'supersede-chain-broken',
    'superseded-without-successor',
    'dangling-reference',
    'duplicate-source',
  ]),
  decisionId: z.string(),
  detail: z.string(),
})
export type DecisionCheck = z.infer<typeof decisionCheckSchema>

export const executionLaunchProvenanceSchema = z.object({
  launchSource: z.string().nullable().optional(),
  requestedHarness: z.string().nullable().optional(),
  resolvedHarness: z.string().nullable().optional(),
  requestedModel: z.string().nullable().optional(),
  resolvedModel: z.string().nullable().optional(),
  requestedEffort: z.string().nullable().optional(),
  resolvedEffort: z.string().nullable().optional(),
  resolvedAccount: z.string().nullable().optional(),
})
export type ExecutionLaunchProvenance = z.infer<
  typeof executionLaunchProvenanceSchema
>

export const executionSchema = z.object({
  taskId: z.string().nullable().optional(),
  object: z.literal('projects.execution'),
  id: z.string(),
  tenantId: z.string(),
  runId: z.string(),
  assignedIssueId: z.string().nullable().optional(),
  stepId: z.string().nullable(),
  briefId: z.string().nullable(),
  briefRevisionId: z.string().nullable().optional(),
  briefRevision: z.number().int().positive().nullable().optional(),
  parentExecutionId: z.string().nullable(),
  /** On an independent orchestrator: the session that launched it. Not lineage. */
  launchedByExecutionId: z.string().nullable().optional(),
  delegationDepth: z.number().int().nonnegative().default(0),
  harnessSessionId: z.string().nullable().default(null),
  nativeRef: z.string().nullable().optional(),
  continuationOfExecutionId: z.string().nullable().optional(),
  continuationNote: z.string().nullable().optional(),
  sourceRef: z.string().nullable().default(null),
  externalWork: externalExecutionEvidenceSchema.nullable().optional(),
  modelProviderKey: z.string().nullable().default(null),
  gatewayProviderKey: z.string().nullable().default(null),
  role: executionRoleReadSchema,
  harnessKey: z.string().nullable(),
  harnessVersion: z.string().nullable(),
  routeKey: z.string().nullable(),
  modelKey: z.string().nullable(),
  rawModelIdentifier: z.string().nullable(),
  reasoningEffort: reasoningEffortSchema.nullable(),
  rawReasoningEffort: z.string().nullable(),
  reasoningCanonical: z.string().nullable().optional(),
  canonicalModelKey: z.string().nullable().optional(),
  modelFamily: z.string().nullable().optional(),
  modelDeveloperOrgKey: z.string().nullable().optional(),
  harnessOrgKey: z.string().nullable().optional(),
  controllerHarnessKey: z.string().nullable().optional(),
  modelName: z.string().nullable().default(null),
  harnessName: z.string().nullable().default(null),
  modelIconKey: z.string().nullable().default(null),
  harnessIconKey: z.string().nullable().default(null),
  attributionResolution:
    executionAttributionResolutionSchema.default('unknown'),
  runtimeConfiguration: executionConfigurationSchema.nullable().optional(),
  launchProvenance: executionLaunchProvenanceSchema.nullable().optional(),
  status: executionStatusSchema,
  startedAt: z.number().nullable(),
  finishedAt: z.number().nullable(),
  exitCode: z.number().nullable(),
  terminationReason: z.string().nullable(),
  reportMarkdown: z.string().nullable(),
  reportSummary: z.string().nullable(),
  reportResult: reportResultSchema.nullable(),
  accepted: z.boolean(),
  acceptedAt: z.number().nullable().default(null),
  acceptedByUserId: z.string().nullable().default(null),
  acceptedByExecutionId: z.string().nullable().default(null),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type Execution = z.infer<typeof executionSchema>
export const executionListSchema = createListSchema(executionSchema)
export type ExecutionList = z.infer<typeof executionListSchema>
export const delegationTokenIssueSchema = z.strictObject({
  ttlSeconds: z.number().int().min(60).max(86400).optional(),
  capabilities: z.array(z.string().min(1)).max(60).optional(),
  additionalCapabilities: z.array(z.string().min(1)).max(60).optional(),
  briefId: z.string().trim().min(1).nullable().optional(),
  phaseId: z.string().trim().min(1).nullable().optional(),
  createdByExecutionId: z.string().trim().min(1).nullable().optional(),
  sourceRef: z.string().trim().min(1).max(300).nullable().optional(),
})
export type DelegationTokenIssueInput = z.infer<
  typeof delegationTokenIssueSchema
>
export const delegationTokenSchema = z.object({
  object: z.literal('projects.delegation-token'),
  id: z.string(),
  tenantId: z.string(),
  executionId: z.string(),
  runId: z.string(),
  token: z.string(),
  expiresAt: z.number(),
  createdAt: z.number(),
  /** Rights the token holds beyond a plain worker's, for the launch output. */
  extraCapabilities: z.array(z.string()).optional(),
})
export type DelegationToken = z.infer<typeof delegationTokenSchema>
export const delegationTokenClaimsSchema = z.object({
  object: z.literal('projects.delegation-claims'),
  executionId: z.string(),
  parentExecutionId: z.string().nullable(),
  projectId: z.string(),
  runId: z.string(),
  briefId: z.string().nullable().optional(),
  phaseId: z.string().nullable().optional(),
  issueIds: z.array(z.string()),
  readIssueIds: z.array(z.string()).optional(),
  extraIssueGrants: z
    .array(z.object({ issueId: z.string(), capability: z.string() }))
    .optional(),
  /** The worker's function, such as `documenter`; it sets its default rights. */
  executionRole: z.string().optional(),
  tokenId: z.string().optional(),
  capabilities: z.array(z.string()).nullable(),
  scopeRole: z.enum(['worker', 'orchestrator']).optional(),
  briefKind: z.string().nullable().optional(),
  briefScopePaths: z.array(z.string()).optional(),
  briefForbiddenPaths: z.array(z.string()).optional(),
  launchedByUserId: z.string().nullable().optional(),
  expiresAt: z.number(),
})
export type DelegationTokenClaims = z.infer<typeof delegationTokenClaimsSchema>
export type DelegationRuntimeBindingInput = {
  parentExecutionId?: string
  provider: string
  authority: 'projects' | 'external' | 'observed'
  pid?: number | null
  machineId?: string | null
  taskRef?: string | null
  threadRef?: string | null
  runRef?: string | null
  nodeRef?: string | null
  harness?: string | null
  model?: string | null
  reasoningEffort?: string | null
  accessMode?: string | null
  metadata?: Record<string, unknown> | null
}
export type RestartDelegationRuntimeInput = {
  reason?: string
}
export type LocalLaunchSelection = {
  source: 'offline-replay' | 'run-attach'
  harness: string
  model: string
  effort?: string
  account?: string
}

export type DelegationRuntimeUpdateInput = {
  /** Launcher-reported effective choice; account is a label, never credentials or policy authority. */
  launchSelection?: LocalLaunchSelection
  parentExecutionId?: string
  status?: 'running' | 'completed' | 'failed' | 'canceled'
  runtimeStatus?: import('./types/agent-sessions.js').RuntimeStatus
  /** When the process exited, in Unix seconds (not when the server received it). */
  exitedAt?: number
  exitCode?: number | null
  signal?: string | null
  endReason?: import('./agent-end-reason.js').AgentEndReason | null
  endDetail?: string | null
  /** How the daemon classified the end; the parent's notice is worded by it. */
  endClass?: import('./agent-end-reason.js').EndClass
  endNotice?: string
  /** Epoch seconds at which a quota-limited account is expected to reset. */
  quotaResetAt?: number | null
  /** The worker's report file is final: the process exited, or the file settled with no live children. */
  reportReady?: { path: string; exited: boolean }
  terminationReason?: string | null
  pid?: number | null
  /** The kernel start tick of `pid`, so a reused pid is not mistaken for this process. */
  pidStartTime?: string | null
  /** The account instance (config directory) the process runs under. */
  account?: string | null
  /** The model the launch resolved to. */
  model?: string | null
  machineId?: string | null
  provider?: string
  authority?: import('./types/agent-sessions.js').RuntimeAuthority
  harness?: string
  threadRef?: string | null
  runRef?: string | null
  heartbeat?: true
  metadata?: Record<string, unknown> | null
  scopeViolations?: string[]
}
export const delegationAccessRequestSchema = z.object({
  id: z.string(),
  executionId: z.string(),
  parentExecutionId: z.string(),
  issueId: z.string(),
  capability: z.string(),
  access: z.enum(['read', 'write', 'capability']),
  reason: z.string(),
  status: z.enum(['pending', 'approved', 'denied', 'expired']),
  decisionReason: z.string().nullable(),
  createdAt: z.number(),
  decidedAt: z.number().nullable(),
})
export type DelegationAccessRequest = z.infer<
  typeof delegationAccessRequestSchema
>
export type CreateDelegationAccessRequestInput = {
  issueId: string
  capability: import('./agent-authority.js').AgentCapability
  reason: string
}
export type CreateExecutionInput = {
  /** Display title; the server falls back to Brief, Task, then Issue title. */
  sessionTitle?: string | null
  taskId?: string | null
  issueId?: string | null
  sourceRef?: string | null
  modelProviderKey?: string | null
  gatewayProviderKey?: string | null
  role: z.infer<typeof executionRoleSchema>
  stepId?: string | null
  briefId?: string | null
  parentExecutionId?: string | null
  harnessSessionId?: string | null
  harnessKey?: string | null
  harnessVersion?: string | null
  controllerHarnessKey?: string | null
  routeKey?: string | null
  modelKey?: string | null
  rawModelIdentifier?: string | null
  reasoningEffort?: z.infer<typeof canonicalReasoningEffortSchema> | null
  rawReasoningEffort?: string | null
  runtime?: RuntimeSelectionInput | null
  usage?: ExecutionUsageInput | null
  startedAt?: number | null
  allowOpenDecisions?: boolean
}
export type UpdateExecutionInput = {
  expectedUpdatedAt?: number | null
  status?: z.infer<typeof executionStatusSchema>
  harnessSessionId?: string | null
  harnessVersion?: string | null
  controllerHarnessKey?: string | null
  routeKey?: string | null
  rawModelIdentifier?: string | null
  rawReasoningEffort?: string | null
  runtime?: CreateExecutionInput['runtime']
  usage?: ExecutionUsageInput | null
  startedAt?: number | null
  finishedAt?: number | null
  exitCode?: number | null
  terminationReason?: string | null
  outcome?: AgentSessionOutcome
}
export type SubmitExecutionReportInput = {
  reportMarkdown?: string
  reportSummary?: string
  reportResult?: z.infer<typeof reportResultSchema>
  status?: z.infer<typeof executionStatusSchema>
}

export const verificationToolchainSchema = z.object({
  node: z.string(),
  pnpm: z.string().nullable(),
  tsc: z.string().nullable().optional(),
  vitest: z.string().nullable().optional(),
  platform: z.string(),
})
export type VerificationToolchain = z.infer<typeof verificationToolchainSchema>

export const verificationReuseSchema = z.enum(['allowed', 'never'])
export type VerificationReuse = z.infer<typeof verificationReuseSchema>

export const verificationSchema = z.object({
  object: z.literal('projects.verification'),
  id: z.string(),
  tenantId: z.string(),
  runId: z.string().nullable(),
  subjectType: verificationSubjectTypeSchema.default('run'),
  subjectId: z.string().nullable().default(null),
  stepId: z.string().nullable(),
  briefId: z.string().nullable(),
  executionId: z.string().nullable(),
  name: z.string(),
  kind: checkKindSchema,
  level: checkLevelSchema,
  command: z.string(),
  status: checkStatusSchema,
  summary: z.string(),
  testCount: z.number().nullable(),
  failureCount: z.number().nullable(),
  durationMs: z.number().nullable(),
  externalUrl: z.string().nullable(),
  verifiedAt: z.number().nullable(),
  fingerprint: z.string().nullable().default(null),
  machineId: z.string().nullable().default(null),
  exitCode: z.number().int().nullable().default(null),
  startedAt: z.number().nullable().default(null),
  finishedAt: z.number().nullable().default(null),
  toolchain: verificationToolchainSchema.nullable().default(null),
  metadata: z.unknown().nullable().optional(),
  outputDigest: z.string().nullable().default(null),
  fresh: z.boolean().optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type Verification = z.infer<typeof verificationSchema>
export const verificationListSchema = createListSchema(verificationSchema)
export type VerificationList = z.infer<typeof verificationListSchema>
export type CreateVerificationInput = {
  name: string
  kind: z.infer<typeof checkKindSchema>
  /** Proves one statement or example of agreed behaviour instead of the Run. */
  subject?: { type: 'statement' | 'example'; id: string }
  level?: z.infer<typeof checkLevelSchema>
  command?: string
  stepId?: string | null
  briefId?: string | null
  executionId?: string | null
  status?: z.infer<typeof checkStatusSchema>
  summary?: string
  testCount?: number | null
  failureCount?: number | null
  durationMs?: number | null
  externalUrl?: string | null
  verifiedAt?: number | null
  fingerprint?: string | null
  machineId?: string | null
  exitCode?: number | null
  startedAt?: number | null
  finishedAt?: number | null
  toolchain?: VerificationToolchain | null
  outputDigest?: string | null
}
export type UpdateVerificationInput = {
  name?: string
  status?: z.infer<typeof checkStatusSchema>
  summary?: string | null
  command?: string | null
  testCount?: number | null
  failureCount?: number | null
  durationMs?: number | null
  externalUrl?: string | null
  verifiedAt?: number | null
  executionId?: string | null
  fingerprint?: string | null
  machineId?: string | null
  exitCode?: number | null
  startedAt?: number | null
  finishedAt?: number | null
  toolchain?: VerificationToolchain | null
  outputDigest?: string | null
}

export const acceptanceCriterionSchema = z.object({
  object: z.literal('projects.acceptance-criterion'),
  id: z.string(),
  tenantId: z.string(),
  issueId: z.string(),
  description: z.string(),
  position: z.number(),
  status: criterionStatusSchema,
  verifiedAt: z.number().nullable(),
  verifiedByUserId: z.string().nullable(),
  verifiedByExecutionId: z.string().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type AcceptanceCriterion = z.infer<typeof acceptanceCriterionSchema>
export const acceptanceCriterionListSchema = createListSchema(
  acceptanceCriterionSchema
)
export type AcceptanceCriterionList = z.infer<
  typeof acceptanceCriterionListSchema
>
export type CreateAcceptanceCriterionInput = {
  description: string
  position?: number
  status?: z.infer<typeof criterionStatusSchema>
  executionId?: string | null
}
export type UpdateAcceptanceCriterionInput = {
  description?: string
  position?: number
  status?: z.infer<typeof criterionStatusSchema>
  verifiedByUserId?: string | null
  verifiedByExecutionId?: string | null
  executionId?: string | null
}

export const deliveryModuleStateSchema = z.object({
  object: z.literal('projects.delivery-module-state'),
  module: z.string(),
  isEnabled: z.boolean(),
  updatedAt: z.number().nullable(),
})
export type DeliveryModuleState = z.infer<typeof deliveryModuleStateSchema>

export const workItemRolesSchema = z.strictObject({
  bug: z.string().trim().min(1).optional(),
  task: z.string().trim().min(1).optional(),
  feature: z.string().trim().min(1).optional(),
  subtask: z.string().trim().min(1).optional(),
})
export type WorkItemRoles = z.infer<typeof workItemRolesSchema>

export const developmentTrackingPolicySchema = z.object({
  startedStateId: z.string().nullable().optional(),
  completedStateId: z.string().nullable().optional(),
  closePolicy: z.enum(['on-run-complete', 'manual']).default('on-run-complete'),
  object: z.literal('projects.development-tracking-policy'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  trackingMode: z.enum(['light', 'standard', 'strict']),
  planPolicy: z.enum(['off', 'on-demand', 'required']),
  nativeTaskSync: z.boolean(),
  briefPolicy: z.enum(['off', 'delegated-only', 'required']),
  reportPolicy: z.enum(['none', 'delegated-only', 'all-executions']),
  verificationPolicy: z.enum(['off', 'recommended', 'required']),
  docsImpactPolicy: z.enum(['off', 'ask-on-change', 'required']),
  docsEnforcementPolicy: z
    .enum(['advisory', 'required-for-health'])
    .default('advisory'),
  docsRigor: z
    .enum(['lightweight', 'standard', 'regulated'])
    .default('lightweight'),
  docsSignoffPolicy: z.enum(['off', 'required']).default('off'),
  decisionApproval: z.enum(['agent', 'human']).default('agent'),
  reconciliationPolicy: z
    .enum(['off', 'recommended', 'required'])
    .default('recommended'),
  developmentLinkPolicy: z
    .enum(['off', 'when-known', 'required-for-health'])
    .default('when-known'),
  childResultVisibility: z.enum(['status-only', 'summary', 'full-report']),
  repositoryBootstrapPolicy: z.enum([
    'manual',
    'link-if-known',
    'auto-create-on-first-use',
  ]),
  transcriptCapture: z.enum([
    'off',
    'metadata-only',
    'redacted',
    'raw-restricted',
  ]),
  traceCapture: z.enum(['off', 'lifecycle', 'tool-metadata', 'full-redacted']),
  liveCapture: z.enum(TAP_LEVELS),
  captureMainAgent: z.boolean(),
  captureSubagents: z.boolean(),
  transcriptRetentionDays: z.number().int().nonnegative().nullable(),
  traceRetentionDays: z.number().int().nonnegative().nullable(),
  captureToolPayloads: z.boolean(),
  workItemRoles: workItemRolesSchema.default({}),
  verificationReuse: verificationReuseSchema.default('allowed'),
  executionRules: executionRulesSchema.default([]),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type DevelopmentTrackingPolicy = z.infer<
  typeof developmentTrackingPolicySchema
>
type MutableDevelopmentTrackingPolicyFields = Pick<
  DevelopmentTrackingPolicy,
  | 'closePolicy'
  | 'startedStateId'
  | 'completedStateId'
  | 'trackingMode'
  | 'planPolicy'
  | 'nativeTaskSync'
  | 'briefPolicy'
  | 'reportPolicy'
  | 'verificationPolicy'
  | 'docsImpactPolicy'
  | 'reconciliationPolicy'
  | 'developmentLinkPolicy'
  | 'decisionApproval'
  | 'childResultVisibility'
  | 'repositoryBootstrapPolicy'
  | 'liveCapture'
  | 'captureMainAgent'
  | 'captureSubagents'
  | 'transcriptRetentionDays'
  | 'traceRetentionDays'
  | 'workItemRoles'
  | 'verificationReuse'
  | 'executionRules'
>

export type UpdateDevelopmentTrackingPolicyInput = Partial<
  MutableDevelopmentTrackingPolicyFields & {
    transcriptCapture: 'off' | 'metadata-only' | 'redacted'
    traceCapture: 'off' | 'lifecycle' | 'tool-metadata'
    captureToolPayloads: false
  }
>

export const agentArtifactCaptureStatusSchema = z.enum([
  'pending',
  'uploading',
  'captured',
  'failed',
  'incomplete',
  'expired',
])

export const agentArtifactRedactionStatusSchema = z.enum([
  'pending',
  'redacted',
  'skipped',
])

export const agentTranscriptScopeSchema = z.enum([
  'session',
  'execution',
  'subagent',
])

/** Metadata for human archive views. It deliberately has no Storage file ID. */
export const agentTranscriptMetadataSchema = z.object({
  object: z.literal('projects.agent-transcript'),
  id: z.string(),
  harnessSessionId: z.string().nullable(),
  executionId: z.string().nullable(),
  runId: z.string().nullable(),
  chunkIndex: z.number().int().nonnegative(),
  scope: agentTranscriptScopeSchema,
  sourceAgentId: z.string().nullable(),
  sourceSessionRef: z.string().nullable(),
  harnessKey: z.string().nullable(),
  harnessVersion: z.string().nullable(),
  modelKey: z.string().nullable(),
  format: z.string(),
  mimeType: z.string().nullable(),
  sourceFormatVersion: z.string().nullable(),
  encoding: z.string(),
  messageCount: z.number().int().nonnegative(),
  byteSize: z.number().int().nonnegative(),
  capturePolicy: z.enum(['metadata-only', 'redacted', 'raw-restricted']),
  captureStatus: agentArtifactCaptureStatusSchema,
  redactionStatus: agentArtifactRedactionStatusSchema,
  startedAt: z.number().nullable(),
  endedAt: z.number().nullable(),
  capturedAt: z.number().nullable(),
  failureCode: z.string().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type AgentTranscriptMetadata = z.infer<
  typeof agentTranscriptMetadataSchema
>

export const agentTraceArtifactMetadataSchema = z.object({
  object: z.literal('projects.agent-trace-artifact'),
  id: z.string(),
  harnessSessionId: z.string().nullable(),
  executionId: z.string().nullable(),
  runId: z.string().nullable(),
  chunkIndex: z.number().int().nonnegative(),
  harnessKey: z.string().nullable(),
  harnessVersion: z.string().nullable(),
  modelKey: z.string().nullable(),
  format: z.literal('ndjson'),
  encoding: z.string(),
  eventCount: z.number().int().nonnegative(),
  byteSize: z.number().int().nonnegative(),
  capturePolicy: z.enum(['lifecycle', 'tool-metadata', 'full-redacted']),
  captureStatus: agentArtifactCaptureStatusSchema,
  redactionStatus: agentArtifactRedactionStatusSchema,
  startedAt: z.number().nullable(),
  endedAt: z.number().nullable(),
  capturedAt: z.number().nullable(),
  failureCode: z.string().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type AgentTraceArtifactMetadata = z.infer<
  typeof agentTraceArtifactMetadataSchema
>
export const agentTranscriptMetadataListSchema = z.array(
  agentTranscriptMetadataSchema
)
export const agentTraceArtifactMetadataListSchema = z.array(
  agentTraceArtifactMetadataSchema
)

export const agentTranscriptSearchResultSchema = z.object({
  messageIndex: z.number().int().positive(),
  timestamp: z.number().nullable(),
  speaker: z.string().nullable(),
  excerpt: z.string().min(1).max(300),
})
export const agentTranscriptSearchResponseSchema = z.object({
  object: z.literal('projects.agent-transcript-search'),
  transcriptId: z.string(),
  query: z.string(),
  results: z.array(agentTranscriptSearchResultSchema).max(20),
})
export type AgentTranscriptSearchResponse = z.infer<
  typeof agentTranscriptSearchResponseSchema
>

export const agentTraceEventSummarySchema = z.object({
  at: z.number().int().nonnegative(),
  harness: z.string(),
  nativeAgentId: z.string().nullable(),
  event: z.enum([
    'session.start',
    'session.end',
    'turn.stop',
    'tool.start',
    'tool.finish',
    'tool.failure',
    'subagent.start',
    'subagent.stop',
    'compact.start',
    'compact.finish',
  ]),
  tool: z
    .object({
      name: z.string(),
      durationMs: z.number().nonnegative().optional(),
      success: z.boolean().optional(),
    })
    .optional(),
})
export const agentTraceEventsResponseSchema = z.object({
  object: z.literal('projects.agent-trace-events'),
  traceId: z.string(),
  events: z.array(agentTraceEventSummarySchema).max(100),
})
export type AgentTraceEventsResponse = z.infer<
  typeof agentTraceEventsResponseSchema
>

export const agentTranscriptSegmentSchema = z.object({
  object: z.literal('projects.agent-transcript-segment'),
  id: z.string(),
  transcriptId: z.string(),
  runId: z.string(),
  executionId: z.string().nullable(),
  startOffset: z.number().int().nonnegative().nullable(),
  endOffset: z.number().int().nonnegative().nullable(),
  startedAt: z.number().nullable(),
  endedAt: z.number().nullable(),
})
export type AgentTranscriptSegment = z.infer<
  typeof agentTranscriptSegmentSchema
>

export const agentArtifactCaptureInitInputSchema = z.discriminatedUnion(
  'kind',
  [
    z.strictObject({
      kind: z.literal('transcript'),
      harnessSessionId: z.string().min(1),
      runId: z.string().min(1).nullable().optional(),
      executionId: z.string().min(1).nullable().optional(),
      sourceAgentId: z.string().min(1).nullable().optional(),
      sourceSessionRef: z.string().min(1).nullable().optional(),
      scope: agentTranscriptScopeSchema,
      idempotencyKey: z.string().min(1).max(300),
      chunkIndex: z.number().int().nonnegative().optional(),
      format: z.string().min(1).max(100),
      mimeType: z.string().min(1).max(150),
      sourceFormatVersion: z.string().max(100).nullable().optional(),
      byteSize: z.number().int().nonnegative().max(2_147_483_647),
      incomplete: z.boolean().optional(),
      contentSha256: z
        .string()
        .regex(/^[a-f0-9]{64}$/)
        .nullable()
        .optional(),
      messageCount: z.number().int().nonnegative().optional(),
      startedAt: z.number().int().nonnegative().nullable().optional(),
      endedAt: z.number().int().nonnegative().nullable().optional(),
    }),
    z.strictObject({
      kind: z.literal('trace'),
      harnessSessionId: z.string().min(1),
      runId: z.string().min(1).nullable().optional(),
      executionId: z.string().min(1).nullable().optional(),
      sourceAgentId: z.string().min(1).nullable().optional(),
      sourceSessionRef: z.string().min(1).nullable().optional(),
      scope: agentTranscriptScopeSchema,
      idempotencyKey: z.string().min(1).max(300),
      chunkIndex: z.number().int().nonnegative().optional(),
      format: z.literal('ndjson'),
      mimeType: z.string().min(1).max(150),
      byteSize: z
        .number()
        .int()
        .nonnegative()
        .max(25 * 1024 * 1024),
      incomplete: z.boolean().optional(),
      contentSha256: z
        .string()
        .regex(/^[a-f0-9]{64}$/)
        .nullable()
        .optional(),
      eventCount: z.number().int().nonnegative().optional(),
      startedAt: z.number().int().nonnegative().nullable().optional(),
      endedAt: z.number().int().nonnegative().nullable().optional(),
    }),
  ]
)
export type AgentArtifactCaptureInitInput = z.infer<
  typeof agentArtifactCaptureInitInputSchema
>

export const agentArtifactUploadTargetSchema = z.strictObject({
  sessionId: z.string().min(1),
  fileId: z.string().min(1),
  uploadUrl: z.url(),
  method: z.literal('PUT'),
  headers: z.record(z.string(), z.string()),
})

export const agentArtifactCaptureInitResultSchema = z.strictObject({
  object: z.literal('projects.agent-artifact-capture'),
  captureId: z.string().nullable(),
  status: z.enum([
    'disabled',
    'metadata-only',
    'uploading',
    'captured',
    'incomplete',
    'failed',
  ]),
  upload: agentArtifactUploadTargetSchema.nullable(),
})
export type AgentArtifactCaptureInitResult = z.infer<
  typeof agentArtifactCaptureInitResultSchema
>

export const agentArtifactCaptureFinalizeInputSchema = z.strictObject({
  contentSha256: z.string().regex(/^[a-f0-9]{64}$/),
  byteSize: z
    .number()
    .int()
    .positive()
    .max(50 * 1024 * 1024),
  messageCount: z.number().int().nonnegative().optional(),
  eventCount: z.number().int().nonnegative().optional(),
  redactionStatus: agentArtifactRedactionStatusSchema,
  redactionRulesVersion: z.string().min(1).max(100).optional(),
  incomplete: z.boolean().optional(),
})
export type AgentArtifactCaptureFinalizeInput = z.infer<
  typeof agentArtifactCaptureFinalizeInputSchema
>
export const agentArtifactCaptureFailInputSchema = z.strictObject({
  failureCode: z.string().regex(/^[a-z0-9-]{1,80}$/),
})
export type AgentArtifactCaptureFailInput = z.infer<
  typeof agentArtifactCaptureFailInputSchema
>
export const agentArtifactCaptureFinalizeResultSchema = z.strictObject({
  captureId: z.string().min(1),
  status: z.enum(['captured', 'failed', 'incomplete']),
})
export type AgentArtifactCaptureFinalizeResult = z.infer<
  typeof agentArtifactCaptureFinalizeResultSchema
>

/** Short-lived read capability; the Storage file ID remains server-only. */
export const agentArtifactReadUrlSchema = z.strictObject({
  object: z.literal('projects.agent-artifact-read-url'),
  url: z.url(),
  expiresAt: z.number().int().positive().nullable(),
})
export type AgentArtifactReadUrl = z.infer<typeof agentArtifactReadUrlSchema>

export const knownEntitySchema = z.object({
  entityId: z.string(),
  kind: z.enum(SOFTWARE_ENTITY_KINDS),
  name: z.string(),
  pages: z.array(
    z.object({
      unitKey: z.string(),
      kind: z.enum(DOCS_UNIT_KINDS),
      status: z.string(),
    })
  ),
  pageCount: z.number().int().min(0),
  decisions: z.array(
    z.object({
      id: z.string(),
      displayId: z.string().nullable(),
      title: z.string(),
    })
  ),
  undecided: z.array(z.string().max(200)).max(5),
})
export type KnownEntity = z.infer<typeof knownEntitySchema>

export const knownContextSchema = z.object({
  entities: z.array(knownEntitySchema),
  truncated: z.boolean(),
})
export type KnownContext = z.infer<typeof knownContextSchema>

export const runContextSchema = z.object({
  object: z.literal('projects.run-context'),
  issue: issueSchema,
  run: runSchema,
  steps: z.array(runStepSchema),
  briefs: z.array(briefSchema),
  decisions: z.array(decisionSchema),
  dependencies: z.array(runDependencySchema),
  criteria: z.array(acceptanceCriterionSchema),
  checks: z.array(verificationSchema),
  executions: z.array(executionSchema),
  developmentLinks: z.array(developmentLinkSchema),
  verification: z.strictObject({
    openChecks: z.array(z.string()),
    openCriteria: z.array(z.string()),
    failedChecks: z.array(z.string()).default([]),
    pendingChecks: z.array(z.string()).default([]),
  }),
  lifecycle: z.object({
    canTerminate: z.boolean(),
    hardBlockers: z.array(completionBlockerSchema),
  }),
  trackingHealth: trackingHealthResultSchema,
  externalWorkItems: z.array(externalTrackingReferenceSchema).optional(),
  known: knownContextSchema.optional(),
  markdown: z.string(),
})
export type RunContext = z.infer<typeof runContextSchema>

export const briefAttemptSummarySchema = z.object({
  executionId: z.string(),
  attempt: z.number().int().min(1),
  briefRevisionId: z.string().nullable().optional(),
  briefRevision: z.number().int().positive().nullable().optional(),
  status: z.string(),
  processStatus: z.string().nullable().optional(),
  reportStatus: z.string().nullable().optional(),
  continuationNote: z.string().nullable().optional(),
})
export type BriefAttemptSummary = z.infer<typeof briefAttemptSummarySchema>

export type BriefAttemptInput = {
  sessionId?: string
  nativeRef?: string
  /** Refuse to resume a session from a Run other than the Brief's current Run. */
  requireBriefRun?: boolean
  parent?: { sessionId: string } | { nativeRef: string }
  continuationOfExecutionId?: string | null
  continuationNote?: string | null
  correction?: string | null
  identity?: {
    harness?: string
    harnessVersion?: string
    model?: string
    reasoningEffort?: string
    role?: string
    source?: 'observed' | 'reported'
  }
  allowOpenDecisions?: boolean
}

export const briefAttemptResultSchema = z.object({
  execution: executionSchema,
  brief: briefSchema,
  attempt: z.number().int().min(1),
  created: z.boolean(),
})
export type BriefAttemptResult = z.infer<typeof briefAttemptResultSchema>

export const briefSnapshotSchema = z.object({
  takenAt: z.number(),
  preferences: z.array(resolvedPreferenceSchema),
  /** Documentation depth and Run gate from the documentation policy when the snapshot was taken (D08). */
  docsDepth: z.enum(['basic', 'standard', 'extensive']).optional(),
  docsGate: z.enum(['off', 'contracts', 'all']).optional(),
  decisions: z.array(
    z.object({
      id: z.string(),
      displayId: z.string().nullable(),
      revision: z.number().int(),
    })
  ),
  /** Guidance revisions delivered to the Execution when it joined (D20 follow-up: lets quality be compared before and after a guidance change). Empty on the Brief snapshot, filled on the Execution copy. */
  guidance: z
    .array(
      z.object({
        slug: z.string(),
        revisionId: z.string(),
        kind: z.string(),
      })
    )
    .default([]),
})
export type BriefSnapshot = z.infer<typeof briefSnapshotSchema>

export const briefResumeContextSchema = z.object({
  revision: z.number().int().positive(),
  revisionId: z.string().nullable(),
  latestRevision: z.number().int().positive(),
  isStale: z.boolean(),
  changedSinceLastAttempt: z
    .object({
      fromRevision: z.number().int().positive(),
      toRevision: z.number().int().positive(),
      fieldsChanged: z.array(z.string()),
      revisionNotes: z.array(
        z.object({
          revision: z.number().int().positive(),
          note: z.string(),
        })
      ),
      summary: z.string(),
    })
    .nullable(),
  notes: z.array(
    z.object({
      id: z.string(),
      kind: phaseNoteKindSchema,
      briefRevision: z.number().int().positive().nullable(),
      resolvedAt: z.number().nullable(),
      bodyMarkdown: z.string(),
      createdAt: z.number(),
    })
  ),
  lastResult: z
    .object({
      executionId: z.string(),
      attempt: z.number().int().min(1),
      briefRevision: z.number().int().positive().nullable(),
      status: z.string(),
      reportId: z.string().nullable(),
      reportKind: z.string().nullable(),
      reportStatus: z.string().nullable(),
      reportResult: z.string().nullable(),
      summary: z.string().nullable(),
    })
    .nullable(),
  checks: z.object({
    total: z.number().int().nonnegative(),
    passed: z.number().int().nonnegative(),
    failed: z.number().int().nonnegative(),
    pending: z.number().int().nonnegative(),
    items: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        status: z.string(),
        result: z.string(),
        summary: z.string().nullable(),
      })
    ),
  }),
  links: z.object({
    briefPath: z.string(),
    revisions: z.string(),
    notes: z.string(),
    reports: z.string(),
    run: z.string().nullable(),
  }),
})
export type BriefResumeContext = z.infer<typeof briefResumeContextSchema>

export const briefContextSchema = z.object({
  resume: briefResumeContextSchema.optional(),
  comments: z.array(commentSchema).optional(),
  predecessorReport: z
    .object({
      id: z.string(),
      kind: z.string(),
      summary: z.string(),
      result: z.string().nullable(),
    })
    .nullable()
    .optional(),
  reportContract: reportContractSchema.optional(),
  modelGuidance: z.array(resolvedGuidanceSchema).optional(),
  attempts: z.array(briefAttemptSummarySchema).optional(),
  object: z.literal('projects.brief-context'),
  issue: issueSchema.nullable(),
  run: runSchema.nullable(),
  brief: briefSchema,
  step: runStepSchema.nullable(),
  decisions: z.array(decisionSchema),
  dependencies: z.array(runDependencySchema),
  criteria: z.array(acceptanceCriterionSchema),
  checks: z.array(verificationSchema),
  phase: briefPhaseContextSchema.optional(),
  snapshot: briefSnapshotSchema.nullable().optional(),
  size: z.enum(['small', 'medium', 'large']).nullable().optional(),
  parent: z
    .object({
      id: z.string(),
      key: z.string(),
      title: z.string(),
      sections: z.array(
        z.object({
          heading: z.string(),
          text: z.string().nullable(),
        })
      ),
    })
    .nullable()
    .optional(),
  sharedRules: z.string().nullable().optional(),
  bindingDecisions: z
    .array(
      z.object({
        id: z.string(),
        displayId: z.string().nullable(),
        title: z.string(),
        revision: z.number().int(),
        text: z.string(),
        supersededBy: z
          .object({
            id: z.string(),
            displayId: z.string().nullable(),
          })
          .nullable(),
      })
    )
    .optional(),
  dependencyNotes: z
    .array(
      z.object({
        briefKey: z.string(),
        heading: z.string(),
        text: z.string(),
      })
    )
    .optional(),
  settings: z.array(resolvedPreferenceSchema).optional(),
  upgradeNotes: z
    .array(
      z.object({
        releaseId: z.string(),
        unit: z.string(),
        version: z.string(),
        upgradeMarkdown: z.string().nullable(),
        breakingEntries: z.array(
          z.object({
            summary: z.string(),
            migration: z.string().nullable(),
          })
        ),
      })
    )
    .optional(),
  correction: z
    .object({
      taskId: z.string(),
      description: z.string(),
      findings: z.array(
        z.object({
          id: z.string(),
          label: z.string(),
          severity: z.string(),
          category: z.string(),
          title: z.string(),
          description: z.string(),
          requirement: z.string().optional(),
          evidence: z.array(z.record(z.string(), z.unknown())),
        })
      ),
    })
    .optional(),
  known: knownContextSchema.optional(),
  decisionBlockers: z
    .array(
      z.object({
        decisionId: z.string(),
        displayId: z.string().nullable(),
        title: z.string(),
        defaultChoice: z.string(),
        reason: z.enum(['phase', 'step', 'reference']),
      })
    )
    .optional(),
  warnings: z.array(z.string()).optional(),
  markdown: z.string(),
})
export type BriefContext = z.infer<typeof briefContextSchema>

export const executionContextSchema = z.object({
  object: z.literal('projects.execution-context'),
  execution: executionSchema,
  run: runSchema,
  issue: issueSchema,
  brief: briefSchema.nullable(),
  step: runStepSchema.nullable(),
  parentExecution: executionSchema.nullable(),
  known: knownContextSchema.optional(),
  markdown: z.string(),
})
export type ExecutionContext = z.infer<typeof executionContextSchema>

export const runHandoffSchema = z.object({
  object: z.literal('projects.run-handoff'),
  issue: issueSchema,
  run: runSchema,
  steps: z.array(runStepSchema),
  briefs: z.array(briefSchema),
  decisions: z.array(decisionSchema),
  criteria: z.array(acceptanceCriterionSchema),
  checks: z.array(verificationSchema),
  externalWorkItems: z.array(externalTrackingReferenceSchema).optional(),
  markdown: z.string(),
})
export type RunHandoff = z.infer<typeof runHandoffSchema>

export const executionChangeResultSchema = z.object({
  recorded: z.boolean(),
  changeId: z.string().optional(),
})
export type ExecutionChangeResult = z.infer<typeof executionChangeResultSchema>

export const commitRecordSchema = z.object({
  id: z.string(),
  repositoryId: z.string(),
  runId: z.string().nullable().optional(),
  sha: z.string(),
  headRevision: z.string().optional(),
  parentSha: z.string().nullable().optional(),
  baseRevision: z.string().nullable().optional(),
  committedAt: z.number().int(),
  observedAt: z.number().int().optional(),
  pathCount: z.number().int().optional(),
})
export type CommitRecord = z.infer<typeof commitRecordSchema>

export const executionAttributionIdentitySchema = z.object({
  id: z.string(),
  role: z.string(),
  harnessKey: z.string().nullable(),
  modelKey: z.string().nullable(),
  rawModelIdentifier: z.string().nullable(),
  reasoningEffort: z.string().nullable(),
  briefId: z.string().nullable(),
  runId: z.string(),
  startedAt: z.number().int().nullable(),
  endedAt: z.number().int().nullable(),
})
export type ExecutionAttributionIdentity = z.infer<
  typeof executionAttributionIdentitySchema
>

export const briefAttributionIdentitySchema = z.object({
  id: z.string(),
  key: z.string(),
  title: z.string(),
})
export type BriefAttributionIdentity = z.infer<
  typeof briefAttributionIdentitySchema
>

export const runAttributionIdentitySchema = z.object({
  id: z.string(),
  title: z.string(),
})
export type RunAttributionIdentity = z.infer<
  typeof runAttributionIdentitySchema
>

export const commitAttributionItemSchema = z.object({
  sha: z.string(),
  committedAt: z.number().int(),
})
export type CommitAttributionItem = z.infer<typeof commitAttributionItemSchema>

export const pathAttributionItemSchema = z.object({
  kind: z.enum(['execution', 'commit']),
  observedAt: z.number().int(),
  status: z.string(),
  path: z.string(),
  execution: executionAttributionIdentitySchema.optional(),
  brief: briefAttributionIdentitySchema.nullable().optional(),
  run: runAttributionIdentitySchema.nullable().optional(),
  commit: commitAttributionItemSchema.optional(),
  commits: z.array(commitAttributionItemSchema).optional(),
})
export type PathAttributionItem = z.infer<typeof pathAttributionItemSchema>

export const pathAttributionResultSchema = z.object({
  items: z.array(pathAttributionItemSchema),
})
export type PathAttributionResult = z.infer<typeof pathAttributionResultSchema>

export const executionAttributionResultSchema = z.object({
  execution: executionAttributionIdentitySchema,
  brief: briefAttributionIdentitySchema.nullable().optional(),
  run: runAttributionIdentitySchema.nullable().optional(),
  change: z
    .object({
      id: z.string(),
      repositoryId: z.string(),
      baseRevision: z.string().nullable(),
      headRevision: z.string().nullable().optional(),
      observedAt: z.number().int(),
      truncated: z.boolean(),
    })
    .nullable()
    .optional(),
  truncated: z.boolean().optional(),
  paths: z.array(
    z.object({
      path: z.string(),
      status: z.string(),
    })
  ),
  commits: z.array(commitAttributionItemSchema),
})
export type ExecutionAttributionResult = z.infer<
  typeof executionAttributionResultSchema
>

export const attributionSchema = z.union([
  pathAttributionResultSchema,
  executionAttributionResultSchema,
])
export type Attribution = z.infer<typeof attributionSchema>

export type RecordExecutionChangeInput = {
  repositoryId?: string
  remoteUrl?: string
  baseRevision?: string | null
  truncated?: boolean
  paths: Array<{
    path: string
    status: 'added' | 'modified' | 'deleted' | 'renamed'
  }>
}

export type RecordCommitInput = {
  repositoryId?: string
  remoteUrl?: string
  sha: string
  parentSha?: string | null
  committedAt: number
  paths: Array<{
    path: string
    oldPath?: string | null
    status: 'added' | 'modified' | 'deleted' | 'renamed'
  }>
}

export type GetAttributionQuery =
  | {
      repositoryId: string
      path: string
      limit?: number
    }
  | {
      executionId: string
    }

export const planImportItemSchema = z.object({
  path: z.string(),
  kind: z.enum([
    'plan',
    'phase',
    'brief',
    'note',
    'decision',
    'report',
    'execution',
    'review',
    'document',
    'issue',
    'goal',
  ]),
  action: z.enum(['created', 'updated', 'unchanged', 'staged', 'conflict']),
  id: z.string().nullable(),
  reason: z.string().optional(),
  decisionNumber: z.number().int().positive().optional(),
  /** Phase numbers a Decision was, or in a dry run would be, linked to or from. */
  phases: z
    .object({
      added: z.array(z.number().int()),
      removed: z.array(z.number().int()),
    })
    .optional(),
})
export type PlanImportItem = z.infer<typeof planImportItemSchema>

export const planImportProblemSchema = z.object({
  path: z.string(),
  message: z.string(),
})
export type PlanImportProblem = z.infer<typeof planImportProblemSchema>

const planImportContentSchema = z.record(
  z.string(),
  z.union([z.string(), z.array(z.string()), z.null()])
)
export type PlanImportContent = z.infer<typeof planImportContentSchema>

export const planImportResultSchema = z.object({
  planId: z.string().nullable(),
  runId: z.string().nullable(),
  issueId: z.string().nullable(),
  goalId: z.string().nullable().optional(),
  items: z.array(planImportItemSchema),
  problems: z.array(planImportProblemSchema),
  sync: z
    .record(
      z.string(),
      z.object({
        base: planImportContentSchema.optional(),
        repo: planImportContentSchema.optional(),
        diff: z.string().optional(),
      })
    )
    .optional(),
  documents: z.object({
    created: z.number(),
    updated: z.number(),
    unchanged: z.number(),
    notUploaded: z.array(z.object({ path: z.string(), reason: z.string() })),
  }),
  skippedTools: z.number(),
  missingSections: z
    .array(
      z.object({
        document: z.string(),
        missingSections: z.array(z.string()),
      })
    )
    .optional(),
  /** Set when Decisions were added after the approval of this Plan. */
  approval: z.string().optional(),
})
export type PlanImportResult = z.infer<typeof planImportResultSchema>

export const planImportInputSchema = z.strictObject({
  files: z
    .array(
      z.strictObject({
        path: z.string().min(1).max(500),
        content: z.string().max(1000000),
        base: planImportContentSchema.optional(),
      })
    )
    .max(500),
  folder: z.string().min(1).max(200),
  issue: z.string().min(1).optional(),
  goal: z.string().min(1).optional(),
  dryRun: z.boolean().optional(),
  lastImportedAt: z.number().int().optional(),
  prefer: z.enum(['repo', '876']).optional(),
})
export type PlanImportInput = z.infer<typeof planImportInputSchema>

export const planReconcileChangeSchema = z.object({
  record: z.string(),
  from: z.string().nullable(),
  to: z.string(),
  reason: z.string(),
})
export type PlanReconcileChange = z.infer<typeof planReconcileChangeSchema>

export const planReconcileInputSchema = z.strictObject({
  plan: z.string().trim().min(1).optional(),
  goal: z.string().trim().min(1).optional(),
  dryRun: z.boolean().optional(),
  limit: z.number().int().min(1).max(100).optional(),
  cursor: z.string().trim().min(1).nullable().optional(),
})
export type PlanReconcileInput = z.infer<typeof planReconcileInputSchema>

export const planReconcileResultSchema = z.object({
  object: z.literal('projects.plan-reconcile'),
  projectId: z.string(),
  dryRun: z.boolean(),
  changes: z.array(planReconcileChangeSchema),
  warnings: z.array(z.string()),
  nextCursor: z.string().nullable().optional(),
})
export type PlanReconcileResult = z.infer<typeof planReconcileResultSchema>

export const cleanupReceiptStepStatusSchema = z.enum([
  'done',
  'skipped',
  'failed',
])
export type CleanupReceiptStepStatus = z.infer<
  typeof cleanupReceiptStepStatusSchema
>

export const cleanupReceiptStepSchema = z.object({
  name: z.string().min(1),
  status: cleanupReceiptStepStatusSchema,
  detail: z.string().nullable().optional(),
})
export type CleanupReceiptStep = z.infer<typeof cleanupReceiptStepSchema>

export const cleanupReceiptSchema = z.object({
  object: z.literal('projects.cleanup-receipt'),
  id: z.string(),
  tenantId: z.string(),
  runId: z.string(),
  steps: z.array(cleanupReceiptStepSchema),
  remaining: z.array(z.string()),
  recovery: z.string().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type CleanupReceipt = z.infer<typeof cleanupReceiptSchema>

export const upsertCleanupReceiptInputSchema = z.strictObject({
  steps: z.array(cleanupReceiptStepSchema),
  remaining: z.array(z.string()).optional(),
  recovery: z.string().nullable().optional(),
})
export type UpsertCleanupReceiptInput = z.infer<
  typeof upsertCleanupReceiptInputSchema
>

export const runFinalizeClientWorkItemSchema = z.discriminatedUnion('step', [
  z.object({
    step: z.literal('children'),
    runId: z.string(),
    openChildExecutionIds: z.array(z.string()),
    nonOwnedOpenChildExecutionIds: z.array(z.string()),
    allExecutionIds: z.array(z.string()),
  }),
  z.object({
    step: z.literal('worktrees'),
    runId: z.string(),
    executionIds: z.array(z.string()),
  }),
  z.object({
    step: z.literal('temp'),
    runId: z.string(),
    executionIds: z.array(z.string()),
  }),
  z.object({
    step: z.literal('plan-folder'),
    runId: z.string(),
    folder: z.string().nullable(),
    shouldRemove: z.boolean(),
    prState: z.enum(['open', 'merged', 'closed']).nullable(),
    removePlanFolder: z.boolean(),
    blockedReason: z.string().nullable(),
  }),
])
export type RunFinalizeClientWorkItem = z.infer<
  typeof runFinalizeClientWorkItemSchema
>

/**
 * A merge the orchestrator confirmed with its own GitHub CLI and clone. Used
 * only when GitHub reconcile gives no pull request state.
 */
const runFinalizeMergeEvidenceSchema = z.strictObject({
  prUrl: z.string().min(1).max(2000),
  state: z.literal('merged'),
  mergeCommitSha: z.string().regex(/^[0-9a-fA-F]{7,64}$/),
  mergedAt: z.number().int().positive(),
  source: z.literal('client-gh'),
})

export const runFinalizeInputSchema = z.strictObject({
  callerExecutionId: z.string().trim().min(1).optional(),
  endSession: z.boolean().optional(),
  mergeEvidence: runFinalizeMergeEvidenceSchema.nullable().optional(),
  prTitle: z.string().max(2000).nullable().optional(),
  prBody: z.string().max(100000).nullable().optional(),
  plan: z
    .strictObject({
      folder: z.string().min(1).max(200),
      files: z
        .array(
          z.strictObject({
            path: z.string().min(1).max(500),
            content: z.string().max(1000000),
          })
        )
        .max(500),
      lastImportedAt: z.number().int().optional(),
    })
    .nullable()
    .optional(),
  planFolder: z.string().min(1).max(500).nullable().optional(),
  prUrl: z.string().min(1).max(2000).nullable().optional(),
  prNumber: z.number().int().positive().nullable().optional(),
  repositoryId: z.string().min(1).nullable().optional(),
  commits: z
    .array(
      z.strictObject({
        repositoryId: z.string().min(1).optional(),
        remoteUrl: z.string().min(1).max(2000).optional(),
        sha: z.string().regex(/^[0-9a-fA-F]{7,64}$/),
        parentSha: z
          .string()
          .regex(/^[0-9a-fA-F]{7,64}$/)
          .nullable()
          .optional(),
        committedAt: z.number().int(),
        paths: z
          .array(
            z.strictObject({
              path: z.string().min(1).max(1000),
              oldPath: z.string().min(1).max(1000).nullable().optional(),
              status: z.enum(['added', 'modified', 'deleted', 'renamed']),
            })
          )
          .max(5000),
      })
    )
    .max(500)
    .optional(),
  changedPaths: z
    .array(
      z.strictObject({
        path: z.string().min(1).max(1000),
        status: z.enum(['added', 'modified', 'deleted', 'renamed']).optional(),
        hash: z.string().optional(),
      })
    )
    .max(5000)
    .optional(),
  noImpact: z
    .array(
      z.strictObject({
        path: z.string().min(1).max(1000),
        reason: z.string().min(1).max(2000),
      })
    )
    .max(500)
    .optional(),
  removePlanFolder: z.boolean().optional(),
  clientSteps: z.array(cleanupReceiptStepSchema).optional(),
  remaining: z.array(z.string()).optional(),
  dryRun: z.boolean().optional(),
})
export type RunFinalizeInput = z.infer<typeof runFinalizeInputSchema>

export const runFinalizeResultSchema = z.object({
  runId: z.string(),
  dryRun: z.boolean(),
  prState: z.enum(['open', 'merged', 'closed']).nullable(),
  steps: z.array(cleanupReceiptStepSchema),
  clientWork: z.array(runFinalizeClientWorkItemSchema),
  remaining: z.array(z.string()),
  recovery: z.string().nullable(),
  receipt: cleanupReceiptSchema.nullable(),
})
export type RunFinalizeResult = z.infer<typeof runFinalizeResultSchema>

/** The largest count of one request that the database holds. */
const MAX_REQUEST_COUNT = 2_147_483_647
const reportedCountSchema = z
  .number()
  .int()
  .nonnegative()
  .max(MAX_REQUEST_COUNT)
  .nullable()
  .default(null)

/** Keys that only the server makes: client reports and records of the earlier reader. */
const SERVER_REQUEST_KEY = /^(?:legacy|client):/

export const usageSourceSchema = z.enum([
  'transcript',
  'telemetry',
  'harness-output',
  'self-report',
])
export type UsageSource = z.infer<typeof usageSourceSchema>

export const usageGrainSchema = z.enum(['request', 'turn', 'session-total'])
export type UsageGrain = z.infer<typeof usageGrainSchema>

/** One provider request. A null count means that the tool did not report it. */
export const usageObservationInputSchema = z
  .strictObject({
    requestKey: z
      .string()
      .min(1)
      .max(300)
      .refine((key) => !SERVER_REQUEST_KEY.test(key), {
        message: 'A request key may not start with legacy: or client:.',
      }),
    source: usageSourceSchema,
    grain: usageGrainSchema,
    harnessKey: z.string().max(100).optional(),
    rawModel: z.string().max(200).optional(),
    accountRef: z.string().max(200).optional(),
    nativeSessionId: z.string().max(200).optional(),
    nativeAgentId: z.string().max(200).optional(),
    querySource: z.enum(['main', 'subagent', 'background']).optional(),
    /** Only what a reading itself can prove. */
    funding: z.enum(['credits', 'local']).optional(),
    /** Holds cache reads and writes. */
    inputTokens: reportedCountSchema,
    cachedInputTokens: reportedCountSchema,
    /** Also the writes of a tool that does not split them. */
    cacheWrite5mTokens: reportedCountSchema,
    cacheWrite1hTokens: reportedCountSchema,
    /** Holds reasoning. */
    outputTokens: reportedCountSchema,
    reasoningTokens: reportedCountSchema,
    webSearchRequests: reportedCountSchema,
    speed: z.enum(['fast', 'standard']).optional(),
    harnessEstimate: z.number().nonnegative().optional(),
    billedCost: z.number().nonnegative().optional(),
    billedCurrency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .optional(),
    observedAt: z.number().int(),
  })
  .refine(
    (row) =>
      row.inputTokens === null ||
      (row.cachedInputTokens ?? 0) +
        (row.cacheWrite5mTokens ?? 0) +
        (row.cacheWrite1hTokens ?? 0) <=
        row.inputTokens,
    {
      message: 'Cached and written tokens must be part of the input.',
      path: ['inputTokens'],
    }
  )
  .refine(
    (row) =>
      row.outputTokens === null ||
      (row.reasoningTokens ?? 0) <= row.outputTokens,
    {
      message: 'Reasoning tokens must be part of the output.',
      path: ['outputTokens'],
    }
  )
export type UsageObservationInput = z.input<typeof usageObservationInputSchema>

export const recordUsageInputSchema = z.strictObject({
  observations: z.array(usageObservationInputSchema).max(2000),
  /** Present while a whole session is read again. */
  scan: z
    .strictObject({
      id: z.uuid(),
      nativeSessionId: z.string().min(1).max(200),
      done: z.boolean(),
    })
    .optional(),
  /** The tool's own total for the session, only for checking. */
  harnessTotalTokens: z.number().int().nonnegative().optional(),
  /** The last read after the session ended has finished. */
  final: z.boolean().optional(),
  /** The session file could not be found. */
  fileMissing: z.boolean().optional(),
})
export type RecordUsageInput = z.input<typeof recordUsageInputSchema>

export const usageCompletenessSchema = z.enum([
  'complete',
  'partial',
  'unavailable',
])
export type UsageCompleteness = z.infer<typeof usageCompletenessSchema>

export const usageIncompleteReasonSchema = z.enum([
  'running',
  'older-reader',
  'self-reported',
  'missing-counts',
  'tool-total-higher',
  'file-missing',
])
export type UsageIncompleteReason = z.infer<typeof usageIncompleteReasonSchema>

const usageCountSchema = z.number().int().nullable()
const usageTokenCountShape = {
  inputTokens: usageCountSchema,
  cachedInputTokens: usageCountSchema,
  cacheWrite5mTokens: usageCountSchema,
  cacheWrite1hTokens: usageCountSchema,
  outputTokens: usageCountSchema,
  reasoningTokens: usageCountSchema,
}

/** A rate that a priced request needed and its price did not have. */
export const usageMissingRateSchema = z.enum(['web-search'])
export type UsageMissingRate = z.infer<typeof usageMissingRateSchema>

/** An exact amount of money as a decimal text. Round it only to show it. */
const usageAmountSchema = z.string().nullable()

const usageFiguresShape = {
  ...usageTokenCountShape,
  webSearchRequests: usageCountSchema,
  requests: z.number().int(),
  executions: z.number().int(),
  /** `complete` when the usage of every execution is. */
  completeness: usageCompletenessSchema,
  incompleteReasons: z.array(usageIncompleteReasonSchema),
  incompleteExecutions: z.number().int(),
  /**
   * What the tokens cost at the developer's public API price. Null without a
   * priced request, or when the prices are in several currencies.
   */
  apiValue: usageAmountSchema,
  /** The currency of `apiValue` and `cacheSavings`. */
  currency: z.string().nullable(),
  /** Requests that `apiValue` leaves out because they have no price. */
  unpricedRequests: z.number().int(),
  missingRates: z.array(usageMissingRateSchema),
  /** Null when it is unknown, restricted, or in several currencies. */
  cash: usageAmountSchema,
  cashCurrency: z.string().nullable(),
  cashState: usageCashStateSchema,
  /** Requests that `cash` leaves out because their payment is not known. */
  unknownFundingRequests: z.number().int(),
  /** The viewer may not see what was paid for some of this work. */
  restricted: z.boolean(),
  cacheHitRate: z.number().nullable(),
  /** What cache reads saved, less what cache writes cost above plain input. */
  cacheSavings: usageAmountSchema,
  /** The amounts of each currency, only when there are several. */
  currencies: z
    .array(
      z.object({
        currency: z.string(),
        apiValue: usageAmountSchema,
        cash: usageAmountSchema,
      })
    )
    .optional(),
}

/** The tokens, amounts and state of any piece of work. */
export const usageFiguresSchema = z.object(usageFiguresShape)
export type UsageFigures = z.infer<typeof usageFiguresSchema>

/**
 * The part of a plan's price that some work used: the price of each period,
 * times the work's API-price value, divided by the value of everything
 * captured for the account in that period.
 */
export const subscriptionShareSchema = z.object({
  amount: z.string(),
  currency: z.string(),
  /** The plan, when all of the work ran on one. */
  planName: z.string().nullable(),
  /** Captured for the account in the same periods; missing usage makes the share too large. */
  accountApiValue: z.string(),
  accountApiValueCurrency: z.string(),
  accountIncompleteExecutions: z.number().int(),
})
export type SubscriptionShare = z.infer<typeof subscriptionShareSchema>

export const executionUsageRollupSchema = z.object({
  executionId: z.string(),
  ...usageFiguresShape,
})
export type ExecutionUsageRollup = z.infer<typeof executionUsageRollupSchema>

/** What one agent inside a session used. */
export const executionAgentUsageSchema = z.object({
  /** The tool's own id of a sub-agent. Null for the main thread. */
  agentId: z.string().nullable(),
  requests: z.number().int(),
  figures: usageFiguresSchema,
})
export type ExecutionAgentUsage = z.infer<typeof executionAgentUsageSchema>

export const executionUsageReadSchema = z.object({
  executionId: z.string(),
  own: usageFiguresSchema,
  /** With everything it started, at any depth. The same as `own` without children. */
  inclusive: usageFiguresSchema,
  /** The parts of `own`, the main thread first. */
  agents: z.array(executionAgentUsageSchema),
  /** The earlier attempt that this one goes on from. Its usage is not included. */
  continuationOf: z.string().nullable(),
  subscriptionShare: subscriptionShareSchema.nullable(),
})
export type ExecutionUsageRead = z.infer<typeof executionUsageReadSchema>

export const recordUsageResultSchema = z.object({
  inserted: z.number().int(),
  updated: z.number().int(),
  unchanged: z.number().int(),
  /** Requests that another session already owns; they were left as they are. */
  conflicts: z.number().int(),
  /** Records that a finished re-read no longer found. */
  removed: z.number().int(),
  rollup: executionUsageRollupSchema,
})
export type RecordUsageResult = z.infer<typeof recordUsageResultSchema>

/**
 * One account, bucket, and window reading. `windowKind`, `scope`, and `bucket` are
 * open strings so provider-specific windows can be recorded without schema lock-in.
 */
export const limitSnapshotInputSchema = z.strictObject({
  observedOnMachineId: z.string().min(1).max(200),
  harnessKey: z.string().min(1).max(100),
  accountRef: z.string().min(1).max(200),
  bucket: z.string().min(1).max(100),
  windowKind: z.string().min(1).max(60),
  windowMinutes: z.number().int().positive().nullable(),
  scope: z.string().min(1).max(60).default('account'),
  rawId: z.string().max(200).nullable().default(null),
  scopeModel: z.string().max(200).nullable(),
  unit: z.string().max(60).nullable().default(null),
  used: z.number().finite().nullable().default(null),
  limit: z.number().finite().nullable().default(null),
  usedPercent: z.number().min(0).max(100).nullable(),
  state: limitStateSchema,
  cleared: z.literal(true).optional(),
  provenance: limitProvenanceSchema,
  confidence: limitConfidenceSchema.default('medium'),
  resetsAt: z.number().int().nullable(),
  observedAt: z.number().int(),
  /** Marks this reading as the last good one before a failed read. */
  unreadableReason: usageUnreadableReasonSchema.optional(),
  unreadableAt: z.number().int().optional(),
})
export type LimitSnapshotInput = z.input<typeof limitSnapshotInputSchema>

export const recordLimitSnapshotsInputSchema = z.strictObject({
  snapshots: z.array(limitSnapshotInputSchema).max(50),
})
export type RecordLimitSnapshotsInput = z.input<
  typeof recordLimitSnapshotsInputSchema
>

export const recordLimitSnapshotsResultSchema = z.object({
  recorded: z.number().int(),
})
export type RecordLimitSnapshotsResult = z.infer<
  typeof recordLimitSnapshotsResultSchema
>

export const usageSummaryGroupBySchema = z.enum([
  'day',
  'model',
  'harness',
  'project',
  'user',
  'run',
  'execution',
  'reasoning',
  'brief',
  'phase',
  'plan',
  'session',
  'role',
  'account',
  'funding',
  'agent',
  'stage',
])
export type UsageSummaryGroupBy = z.infer<typeof usageSummaryGroupBySchema>

/** The parts of a plan's work, in the order that a group of `stage` is chosen. */
export const USAGE_STAGES = [
  'failed',
  'planning',
  'implementation',
  'review',
  'other',
] as const
export type UsageStage = (typeof USAGE_STAGES)[number]

/** The key of the group for accounts that the viewer may not know by name. */
export const PRIVATE_ACCOUNT_GROUP = 'private'

/** What each group of a summary can be split by, and what decides which keys are the largest. */
export const usageSplitBySchema = usageSummaryGroupBySchema.exclude([
  'agent',
  'stage',
])
export type UsageSplitBy = z.infer<typeof usageSplitBySchema>
export const usageRankBySchema = z.enum(['api-value', 'tokens', 'cash'])
export type UsageRankBy = z.infer<typeof usageRankBySchema>

/** The key of everything but the five largest keys of a split. */
export const OTHER_USAGE_GROUP = 'other'

const USAGE_SUMMARY_MAX_DAYS = 366
/** Filters that name some work. With one of them, the dates may be left out. */
const USAGE_WORK_FILTERS = [
  'runId',
  'issueId',
  'goalId',
  'briefId',
  'phaseId',
  'planId',
  'executionId',
  'sessionId',
] as const

/** A YYYY-MM-DD string that is a real calendar date. */
const calendarDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const time = Date.parse(`${value}T00:00:00.000Z`)
    return (
      Number.isFinite(time) &&
      new Date(time).toISOString().slice(0, 10) === value
    )
  }, 'Not a calendar date.')

export const usageSummaryQuerySchema = z
  .strictObject({
    /** Without it, everything that the named work ever used. */
    since: calendarDateSchema.optional(),
    until: calendarDateSchema.optional(),
    groupBy: usageSummaryGroupBySchema.default('model'),
    projectId: z.string().min(1).optional(),
    runId: z.string().min(1).optional(),
    /** An id, or a key such as PROJ-12. */
    issueId: z.string().min(1).optional(),
    goalId: z.string().min(1).optional(),
    /** An id, or a key that one Brief of the named plan, phase or Run has. */
    briefId: z.string().min(1).optional(),
    /** An id, or the number of a phase together with `planId`. */
    phaseId: z.string().min(1).optional(),
    /** An id or a key. */
    planId: z.string().min(1).optional(),
    executionId: z.string().min(1).optional(),
    sessionId: z.string().min(1).optional(),
    /** Only what ran on this account. */
    accountId: z.string().min(1).optional(),
    role: executionRoleSchema.optional(),
    /** Whether what the matching sessions started counts too. */
    descendants: z.enum(['include', 'exclude']).default('include'),
    /** Return this many groups, the largest first, and the others as `rest`. */
    limit: z.coerce.number<number>().int().min(1).max(200).optional(),
    /** Splits each group by the five largest keys of the whole range, and `other`. */
    splitBy: usageSplitBySchema.optional(),
    rankBy: usageRankBySchema.default('api-value'),
    /** `share` adds the subscription share of one Run. */
    include: z.literal('share').optional(),
  })
  .refine(
    (query) =>
      query.since !== undefined ||
      USAGE_WORK_FILTERS.some((filter) => query[filter] !== undefined),
    {
      message: 'since is needed unless a filter names some work.',
      path: ['since'],
    }
  )
  .refine(
    (query) => query.groupBy !== 'agent' || query.executionId !== undefined,
    { message: 'groupBy=agent needs executionId.', path: ['groupBy'] }
  )
  .refine(
    (query) =>
      query.splitBy === undefined ||
      (query.groupBy !== 'agent' && query.splitBy !== query.groupBy),
    {
      message: 'splitBy needs another grouping than groupBy, and not agent.',
      path: ['splitBy'],
    }
  )
  .refine((query) => query.include === undefined || query.runId !== undefined, {
    message: 'include=share needs runId.',
    path: ['include'],
  })
  .refine(
    (query) => !query.since || !query.until || query.since <= query.until,
    {
      message: 'since must not be after until.',
      path: ['since'],
    }
  )
  .refine(
    (query) =>
      !query.since ||
      !query.until ||
      (Date.parse(query.until) - Date.parse(query.since)) / 86_400_000 <
        USAGE_SUMMARY_MAX_DAYS,
    {
      message: `The date range must not exceed ${USAGE_SUMMARY_MAX_DAYS} days.`,
      path: ['until'],
    }
  )
export type UsageSummaryQuery = z.input<typeof usageSummaryQuerySchema>

export const usageSummaryGroupSchema = z.object({
  key: z.string(),
  /** The name of the record behind the key. Null when there is none to show. */
  label: z.string().nullable(),
  ...usageFiguresShape,
  /** With `splitBy`: the largest keys in the order of `splitGroups`, then `other`. */
  split: z
    .array(
      z.object({
        key: z.string(),
        label: z.string().nullable(),
        figures: usageFiguresSchema,
      })
    )
    .optional(),
})
export type UsageSummaryGroup = z.infer<typeof usageSummaryGroupSchema>

export const usageAccountLimitsSchema = z.object({
  accountRef: z.string(),
  label: z.string(),
  providerKey: z.string(),
  kind: accountKindSchema,
  status: accountStatusSchema,
  tightestWindow: usageLimitReadingSchema.nullable(),
  windows: z.array(usageLimitReadingSchema),
})
export type UsageAccountLimits = z.infer<typeof usageAccountLimitsSchema>

export const usageSummarySchema = z.object({
  /** Null when the query had no first day. */
  since: z.string().nullable(),
  until: z.string(),
  groupBy: usageSummaryGroupBySchema,
  /** All groups together. An execution in several groups counts once here. */
  total: usageFiguresSchema,
  /** Days in order; every other grouping by API-price value, the largest first. */
  groups: z.array(usageSummaryGroupSchema),
  /** The groups that `limit` left out, added up. Null when none were. */
  rest: z.object({ groups: z.number().int(), ...usageFiguresShape }).nullable(),
  /** With `splitBy`: every key of it over the whole range, the largest by `rankBy` first. */
  splitGroups: z.array(usageSummaryGroupSchema).optional(),
  /** Present when the query asked for it. */
  subscriptionShare: subscriptionShareSchema.nullable().optional(),
  limits: z.array(usageAccountLimitsSchema),
})
export type UsageSummary = z.infer<typeof usageSummarySchema>

export const issueTemplateScheduleInputSchema = z.strictObject({
  title: z.string().trim().min(1).max(300),
  interval: z.enum(['daily', 'weekly']),
  firstRunAt: z.number().int().positive().max(253402300799),
})
export type IssueTemplateScheduleInput = z.infer<
  typeof issueTemplateScheduleInputSchema
>

export const issueTemplateScheduleSchema = z.object({
  id: z.string(),
  templateId: z.string(),
  templateVersion: z.number().int().positive(),
  projectId: z.string(),
  title: z.string(),
  interval: z.enum(['daily', 'weekly']),
  nextRunAt: z.number().int(),
  status: z.enum(['active', 'paused']),
  lastRunAt: z.number().int().nullable(),
  lastIssueId: z.string().nullable(),
  suspendedReason: z
    .enum(['access-revoked', 'template-unavailable', 'issue-rejected'])
    .nullable(),
})
export type IssueTemplateSchedule = z.infer<typeof issueTemplateScheduleSchema>
export const issueTemplateScheduleListSchema = z.array(
  issueTemplateScheduleSchema
)
