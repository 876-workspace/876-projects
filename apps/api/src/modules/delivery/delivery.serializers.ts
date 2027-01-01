import { readExternalExecutionEvidence } from '@876/projects/contracts'
import {
  runStatusSchema,
  briefKindSchema,
  researchSourcesSchema,
  type BriefKind,
  executionReportSchema,
  reportDocs,
  executionReportSummarySchema,
  runPlanAdoptionSchema,
  executionSchema,
  runDocumentationEvidenceSchema,
  decisionAlternativesSchema,
  decisionCategorySchema,
  cleanupReceiptSchema,
  type CleanupReceipt,
  type DataLevel,
  type Execution,
  type ExecutionReport,
  type ExecutionReportSummary,
} from '@876/projects/contracts'
import { ZodError } from 'zod'
import {
  executionConfigurationSchema,
  type ExecutionConfiguration,
} from '@876/projects/ai-runtime'
import { formatProjectDecisionNumber } from '@876/projects/decision-mentions'
import type { DeliveryApproval } from '@876/projects'
import { runLifecycleCapabilities } from './delivery.lifecycle.js'
import type {
  ExecutionReportRow,
  ExecutionReportSummaryRow,
} from './delivery.report-repository.js'
import {
  parseTrackingPolicySnapshot,
  type TrackingPolicySnapshotLike,
} from './delivery.policy-snapshot.js'
import {
  fromDbUnixSeconds,
  nullableFromDbUnixSeconds,
} from '../../platform/timestamps.js'

type DbTime = bigint | number
type NullableDbTime = bigint | number | null

function sourceCounts(kind: string, metadata: unknown) {
  const parsed = researchSourcesSchema.safeParse(metadata)
  const sources = parsed.success ? parsed.data.sources : []
  return {
    ...(kind === 'research'
      ? { sourcing: sources.length ? 'sourced' : 'unsourced' }
      : {}),
    verifiedSourceCount: sources.filter((source) => source.verified).length,
    unverifiedSourceCount: sources.filter((source) => !source.verified).length,
  }
}

export function serializeExecutionReport(
  row: ExecutionReportRow
): ExecutionReport {
  const metadata =
    row.artifactMetadata !== null &&
    typeof row.artifactMetadata === 'object' &&
    !Array.isArray(row.artifactMetadata)
      ? row.artifactMetadata
      : null
  return executionReportSchema.parse({
    ...row,
    ...sourceCounts(row.kind, row.artifactMetadata),
    artifactMetadata: metadata,
    docs: reportDocs(metadata),
    object: 'projects.execution-report',
    submittedAt: fromDbUnixSeconds(row.submittedAt),
    finalizedAt: nullableFromDbUnixSeconds(row.finalizedAt),
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  })
}

export function serializeExecutionReportSummary(
  row: ExecutionReportSummaryRow
): ExecutionReportSummary {
  const { execution, ...report } = row
  const { run, assignedIssue, launchProvenance, ...attribution } = execution
  const launchModel = launchProvenance?.resolvedModel || null
  return executionReportSummarySchema.parse({
    ...report,
    ...sourceCounts(report.kind, report.artifactMetadata),
    ...attribution,
    modelKey: launchModel ?? attribution.modelKey,
    rawModelIdentifier: launchModel ?? attribution.rawModelIdentifier,
    object: 'projects.execution-report',
    runId: run.id,
    runNumber: run.number,
    issueId: assignedIssue?.id ?? run.issueId,
    issueIdentifier: assignedIssue?.identifier ?? run.issue.identifier,
    projectId: run.projectId,
    projectKey: run.project.key,
    submittedAt: fromDbUnixSeconds(report.submittedAt),
    finalizedAt: nullableFromDbUnixSeconds(report.finalizedAt),
    createdAt: fromDbUnixSeconds(report.createdAt),
    updatedAt: fromDbUnixSeconds(report.updatedAt),
  })
}

export type RepositoryRow = {
  id: string
  tenantId: string
  name: string
  url: string | null
  providerKey: string | null
  defaultBranch: string | null
  createdAt: DbTime
  updatedAt: DbTime
}

export type ProjectRepositoryRow = {
  rootPath?: string
  id: string
  tenantId: string
  projectId: string
  repositoryId: string
  createdAt: DbTime
  updatedAt: DbTime
}

export type RunRow = {
  delegationMaxDepth?: number
  issueLifecycleResolution?: import('@876/projects/contracts').Run['issueLifecycleResolution']
  finalization?: import('@876/projects/contracts').Run['finalization']
  waitReason?: string | null
  waitExpectedUntil?: NullableDbTime
  id: string
  tenantId: string
  issueId: string
  projectId: string
  number: number
  title: string
  status: string
  strategy: string
  baseBranch: string | null
  workingBranch: string | null
  targets: string[]
  startedAt: NullableDbTime
  completedAt: NullableDbTime
  createdByUserId: string | null
  sourceRef: string | null
  planId: string | null
  planRevisionId: string | null
  harnessSessionId: string | null
  executionPattern: string | null
  baseRevision: string | null
  result: string | null
  completionSummary: string | null
  docsStatus?: string | null
  trackingPolicySnapshot?: string | null
  reconciledAt?: DbTime | null
  reconciledByExecutionId?: string | null
  reconciliationSourceRef?: string | null
  documentationEvidence?: unknown
  createdAt: DbTime
  updatedAt: DbTime
}

export type RunStepRow = {
  id: string
  tenantId: string
  runId: string
  key: string
  title: string
  descriptionMarkdown: string
  status: string
  kind: string | null
  objectiveMarkdown: string | null
  completionCriteria: string[] | null
  sourceRef: string | null
  position: number
  startedAt: NullableDbTime
  finishedAt: NullableDbTime
  createdAt: DbTime
  updatedAt: DbTime
}

export type BriefRow = {
  kind?: string
  id: string
  tenantId: string
  runId: string | null
  phaseId?: string | null
  stepId: string | null
  key: string
  title: string
  bodyMarkdown: string
  objective: string | null
  currentRevision?: number
  issuedAt: DbTime | null
  closedAt: DbTime | null
  authorExecutionId: string | null
  authorUserId: string | null
  _count?: { executions: number }
  status: string
  scopePaths: string[]
  forbiddenPaths: string[]
  recommendedCapability: string | null
  position: number
  size?: string | null
  dataLevel?: string | null
  parentBriefId?: string | null
  parentSections?: string[]
  snapshot?: unknown
  createdAt: DbTime
  updatedAt: DbTime
}

export type RunDependencyRow = {
  id: string
  tenantId: string
  runId: string
  fromType: string
  fromId: string
  toType: string
  toId: string
  createdAt: DbTime
}

export type DecisionRow = {
  id: string
  tenantId: string
  projectId?: string | null
  runId: string | null
  planId?: string | null
  phaseId?: string | null
  stepId: string | null
  number?: number | null
  title: string
  kind: string
  createdByUserId: string | null
  createdByExecutionId: string | null
  bodyMarkdown: string
  category?: string | null
  alternatives?: unknown
  consequencesMarkdown?: string
  status: string
  supersededById: string | null
  decidedAt?: DbTime | null
  decidedByUserId?: string | null
  decidedByExecutionId?: string | null
  provenance?: string
  sourceRef?: string | null
  knowledgeSource?: {
    id: string
    repositoryId: string
    path: string
    commit: string | null
    state: string
  } | null
  currentRevision?: number
  acceptedVia?: string | null
  approvalId?: string | null
  acceptedPhaseId?: string | null
  acceptedRevision?: number | null
  createdAt: DbTime
  updatedAt: DbTime
  phases?: { id: string; number: number; title: string }[]
  plan?: { key: string } | null
}

export type ExecutionRow = {
  taskId?: string | null
  id: string
  tenantId: string
  runId: string
  assignedIssueId?: string | null
  stepId: string | null
  briefId: string | null
  briefRevisionId?: string | null
  briefRevision?: { revision: number } | number | null
  parentExecutionId: string | null
  delegationDepth?: number
  harnessSessionId: string | null
  nativeRef?: string | null
  continuationOfExecutionId?: string | null
  continuationNote?: string | null
  sourceRef: string | null
  sessionTitle?: string | null
  identitySources?: unknown
  modelProviderKey: string | null
  gatewayProviderKey: string | null
  role: string
  harnessKey: string | null
  harnessVersion: string | null
  routeKey: string | null
  modelKey: string | null
  rawModelIdentifier: string | null
  reasoningEffort: string | null
  rawReasoningEffort: string | null
  reasoningCanonical?: string | null
  canonicalModelKey?: string | null
  modelFamily?: string | null
  modelDeveloperOrgKey?: string | null
  harnessOrgKey?: string | null
  controllerHarnessKey?: string | null
  runtimeConfiguration?: unknown
  launchProvenance?: {
    launchSource?: string | null
    requestedHarness?: string | null
    resolvedHarness?: string | null
    requestedModel?: string | null
    resolvedModel?: string | null
    requestedEffort?: string | null
    resolvedEffort?: string | null
    resolvedAccount?: string | null
  } | null
  status: string
  startedAt: NullableDbTime
  finishedAt: NullableDbTime
  exitCode: number | null
  terminationReason: string | null
  /** Set by projects_session end, server auto-end, or the supervisor; never overwritten. */
  sessionOutcome?: string | null
  reportMarkdown: string | null
  reportSummary: string | null
  reportResult: string | null
  accepted: boolean
  acceptedAt: NullableDbTime
  acceptedByUserId: string | null
  acceptedByExecutionId: string | null
  createdAt: DbTime
  updatedAt: DbTime
}

export type VerificationRow = {
  id: string
  tenantId: string
  runId: string | null
  subjectType?: string
  subjectId?: string | null
  stepId: string | null
  briefId: string | null
  executionId: string | null
  name: string
  kind: string
  level: string
  command: string
  status: string
  summary: string
  testCount: number | null
  failureCount: number | null
  durationMs: number | null
  externalUrl: string | null
  verifiedAt: NullableDbTime
  evidenceProvenance: string | null
  fingerprint?: string | null
  machineId?: string | null
  exitCode?: number | null
  startedAt?: NullableDbTime
  finishedAt?: NullableDbTime
  toolchain?: unknown
  metadata?: unknown
  outputDigest?: string | null
  createdAt: DbTime
  updatedAt: DbTime
}

export type AcceptanceCriterionRow = {
  id: string
  tenantId: string
  issueId: string
  description: string
  position: number
  status: string
  verifiedAt: NullableDbTime
  verifiedByUserId: string | null
  verifiedByExecutionId: string | null
  createdAt: DbTime
  updatedAt: DbTime
}

export type OrganizationModuleRow = {
  id: string
  tenantId: string
  module: string
  isEnabled: boolean
  createdAt: DbTime
  updatedAt: DbTime
}

export type SerializedRepository = {
  object: 'projects.repository'
  id: string
  tenantId: string
  name: string
  url: string | null
  providerKey: string | null
  defaultBranch: string | null
  createdAt: number
  updatedAt: number
}

export type SerializedProjectRepository = {
  rootPath?: string
  object: 'projects.project-repository'
  id: string
  tenantId: string
  projectId: string
  repositoryId: string
  createdAt: number
  updatedAt: number
}

export type SerializedRun = {
  attempts?: import('@876/projects/contracts').Run['attempts']
  milestones?: import('@876/projects/contracts').RunMilestone[]
  issueLifecycleResolution?: import('@876/projects/contracts').Run['issueLifecycleResolution']
  finalization?: import('@876/projects/contracts').Run['finalization']
  lifecycleCapabilities: ReturnType<typeof runLifecycleCapabilities>
  declaredWait?: { reason: string; expectedUntil: number } | null
  object: 'projects.run'
  id: string
  tenantId: string
  issueId: string
  projectId: string
  number: number
  title: string
  status: string
  strategy: string
  baseBranch: string | null
  workingBranch: string | null
  targets: string[]
  startedAt: number | null
  completedAt: number | null
  createdByUserId: string | null
  sourceRef: string | null
  planId: string | null
  planRevisionId: string | null
  harnessSessionId: string | null
  executionPattern: string | null
  baseRevision: string | null
  result: string | null
  completionSummary: string | null
  docsStatus: string | null
  trackingPolicySnapshot: TrackingPolicySnapshotLike | null
  reconciledAt: number | null
  reconciledByExecutionId: string | null
  reconciliationSourceRef: string | null
  documentationEvidence: Array<{
    docsRevisionId: string
    pageId: string
    entityId?: string
    obligationId?: string
  }>
  createdAt: number
  updatedAt: number
}

export type SerializedRunStep = {
  object: 'projects.run-step'
  id: string
  tenantId: string
  runId: string
  key: string
  title: string
  descriptionMarkdown: string
  status: string
  kind: string | null
  objectiveMarkdown: string | null
  completionCriteria: string[] | null
  sourceRef: string | null
  position: number
  startedAt: number | null
  finishedAt: number | null
  createdAt: number
  updatedAt: number
}

export type SerializedBrief = {
  kind: BriefKind
  object: 'projects.brief'
  id: string
  tenantId: string
  runId: string | null
  phaseId: string | null
  stepId: string | null
  key: string
  title: string
  bodyMarkdown: string
  objective: string | null
  currentRevision: number
  issuedAt: number | null
  closedAt: number | null
  authorExecutionId: string | null
  authorUserId: string | null
  executionCount: number
  status: string
  scopePaths: string[]
  forbiddenPaths: string[]
  recommendedCapability: string | null
  position: number
  size: 'small' | 'medium' | 'large' | null
  dataLevel: DataLevel | null
  parentBriefId: string | null
  parentSections: string[]
  createdAt: number
  updatedAt: number
}

export type RunPlanAdoptionRow = {
  id: string
  tenantId: string
  runId: string
  sequence: number
  planId: string
  planRevisionId: string
  relation: string
  reason: string | null
  stepId: string | null
  executionId: string | null
  adoptedByUserId: string | null
  adoptedByExecutionId: string | null
  adoptedAt: DbTime
}

export function serializeRunPlanAdoption(row: RunPlanAdoptionRow) {
  return runPlanAdoptionSchema.parse({
    object: 'projects.run-plan-adoption',
    ...row,
    adoptedAt: fromDbUnixSeconds(row.adoptedAt),
  })
}

export type SerializedRunDependency = {
  object: 'projects.run-dependency'
  id: string
  tenantId: string
  runId: string
  fromType: string
  fromId: string
  toType: string
  toId: string
  createdAt: number
}

export type SerializedDecision = {
  object: 'projects.decision'
  id: string
  tenantId: string
  runId: string | null
  planId: string | null
  phaseId: string | null
  phases?: { id: string; number: number; title: string }[]
  stepId: string | null
  title: string
  kind: string
  createdByUserId: string | null
  createdByExecutionId: string | null
  bodyMarkdown: string
  status: string
  supersededById: string | null
  createdAt: number
  updatedAt: number
  projectId: string | null
  number: number | null
  displayId: string | null
  planKey: string | null
  category:
    | 'architecture'
    | 'domain'
    | 'product'
    | 'operations'
    | 'implementation'
    | null
  alternatives: { option: string; reason: string }[]
  consequencesMarkdown: string
  decidedAt: number | null
  decidedByUserId: string | null
  decidedByExecutionId: string | null
  provenance: string
  sourceRef: string | null
  knowledgeSource?: {
    id: string
    repositoryId: string
    path: string
    commit: string | null
    state: 'current' | 'changed' | 'missing' | 'conflict'
  } | null
  currentRevision: number
  acceptedVia: 'person' | 'approval' | 'delivered' | null
  approvalId: string | null
  acceptedPhaseId: string | null
  acceptedRevision: number | null
  changedSinceAccepted: boolean
}

export type SerializedExecution = Execution

export type SerializedVerification = {
  object: 'projects.verification'
  id: string
  tenantId: string
  runId: string | null
  subjectType: string
  subjectId: string | null
  stepId: string | null
  briefId: string | null
  executionId: string | null
  name: string
  kind: string
  level: string
  command: string
  status: string
  summary: string
  testCount: number | null
  failureCount: number | null
  durationMs: number | null
  externalUrl: string | null
  verifiedAt: number | null
  evidenceProvenance: string | null
  fingerprint: string | null
  machineId: string | null
  exitCode: number | null
  startedAt: number | null
  finishedAt: number | null
  toolchain: import('@876/projects/contracts').VerificationToolchain | null
  metadata?: unknown
  outputDigest: string | null
  fresh?: boolean
  createdAt: number
  updatedAt: number
}

export type SerializedAcceptanceCriterion = {
  object: 'projects.acceptance-criterion'
  id: string
  tenantId: string
  issueId: string
  description: string
  position: number
  status: string
  verifiedAt: number | null
  verifiedByUserId: string | null
  verifiedByExecutionId: string | null
  createdAt: number
  updatedAt: number
}

export type SerializedDeliveryModuleState = {
  object: 'projects.delivery-module-state'
  module: string
  isEnabled: boolean
  updatedAt: number | null
}

export function serializeRepository(row: RepositoryRow): SerializedRepository {
  return {
    object: 'projects.repository',
    id: row.id,
    tenantId: row.tenantId,
    name: row.name,
    url: row.url,
    providerKey: row.providerKey,
    defaultBranch: row.defaultBranch,
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}

export function serializeProjectRepository(
  row: ProjectRepositoryRow
): SerializedProjectRepository {
  return {
    object: 'projects.project-repository',
    rootPath: row.rootPath ?? '',
    id: row.id,
    tenantId: row.tenantId,
    projectId: row.projectId,
    repositoryId: row.repositoryId,
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}

export function serializeRun(row: RunRow): SerializedRun {
  return {
    ...(row.finalization ? { finalization: row.finalization } : {}),
    ...(row.issueLifecycleResolution
      ? { issueLifecycleResolution: row.issueLifecycleResolution }
      : {}),
    lifecycleCapabilities: runLifecycleCapabilities(
      runStatusSchema.parse(row.status)
    ),
    object: 'projects.run',
    declaredWait:
      row.waitReason && row.waitExpectedUntil != null
        ? {
            reason: row.waitReason,
            expectedUntil: fromDbUnixSeconds(row.waitExpectedUntil),
          }
        : null,
    id: row.id,
    tenantId: row.tenantId,
    issueId: row.issueId,
    projectId: row.projectId,
    number: row.number,
    title: row.title,
    status: row.status,
    strategy: row.strategy,
    baseBranch: row.baseBranch,
    workingBranch: row.workingBranch,
    targets: [...row.targets],
    startedAt: nullableFromDbUnixSeconds(row.startedAt),
    completedAt: nullableFromDbUnixSeconds(row.completedAt),
    createdByUserId: row.createdByUserId,
    sourceRef: row.sourceRef,
    planId: row.planId,
    planRevisionId: row.planRevisionId,
    harnessSessionId: row.harnessSessionId,
    executionPattern: row.executionPattern,
    baseRevision: row.baseRevision,
    result: row.result,
    completionSummary: row.completionSummary,
    docsStatus: row.docsStatus ?? null,
    trackingPolicySnapshot: parseTrackingPolicySnapshot(
      row.trackingPolicySnapshot ?? null
    ),
    reconciledAt: nullableFromDbUnixSeconds(row.reconciledAt ?? null),
    reconciledByExecutionId: row.reconciledByExecutionId ?? null,
    reconciliationSourceRef: row.reconciliationSourceRef ?? null,
    documentationEvidence: Array.isArray(row.documentationEvidence)
      ? row.documentationEvidence.flatMap((item) => {
          const result = runDocumentationEvidenceSchema.safeParse(item)
          return result.success ? [result.data] : []
        })
      : [],
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}

export function serializeRunStep(row: RunStepRow): SerializedRunStep {
  return {
    object: 'projects.run-step',
    id: row.id,
    tenantId: row.tenantId,
    runId: row.runId,
    key: row.key,
    title: row.title,
    descriptionMarkdown: row.descriptionMarkdown,
    status: row.status,
    kind: row.kind,
    objectiveMarkdown: row.objectiveMarkdown,
    completionCriteria: row.completionCriteria,
    sourceRef: row.sourceRef,
    position: row.position,
    startedAt: nullableFromDbUnixSeconds(row.startedAt),
    finishedAt: nullableFromDbUnixSeconds(row.finishedAt),
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}

export function serializeBrief(row: BriefRow): SerializedBrief {
  return {
    kind: briefKindSchema.parse(row.kind ?? 'implementation'),
    object: 'projects.brief',
    id: row.id,
    tenantId: row.tenantId,
    runId: row.runId,
    phaseId: row.phaseId ?? null,
    stepId: row.stepId,
    key: row.key,
    title: row.title,
    bodyMarkdown: row.bodyMarkdown,
    objective: row.objective ?? null,
    currentRevision: row.currentRevision ?? 1,
    issuedAt: nullableFromDbUnixSeconds(row.issuedAt),
    closedAt: nullableFromDbUnixSeconds(row.closedAt),
    authorExecutionId: row.authorExecutionId ?? null,
    authorUserId: row.authorUserId ?? null,
    executionCount: row._count?.executions ?? 0,
    status: row.status,
    scopePaths: [...row.scopePaths],
    forbiddenPaths: [...row.forbiddenPaths],
    recommendedCapability: row.recommendedCapability,
    position: row.position,
    size: (row.size as SerializedBrief['size']) ?? null,
    dataLevel: (row.dataLevel as SerializedBrief['dataLevel']) ?? null,
    parentBriefId: row.parentBriefId ?? null,
    parentSections: row.parentSections ? [...row.parentSections] : [],
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}

export function serializeRunDependency(
  row: RunDependencyRow
): SerializedRunDependency {
  return {
    object: 'projects.run-dependency',
    id: row.id,
    tenantId: row.tenantId,
    runId: row.runId,
    fromType: row.fromType,
    fromId: row.fromId,
    toType: row.toType,
    toId: row.toId,
    createdAt: fromDbUnixSeconds(row.createdAt),
  }
}

export function serializeDecision(row: DecisionRow): SerializedDecision {
  return {
    object: 'projects.decision',
    id: row.id,
    tenantId: row.tenantId,
    runId: row.runId,
    planId: row.planId ?? null,
    phaseId: row.phaseId ?? null,
    ...(row.phases ? { phases: row.phases } : {}),
    stepId: row.stepId,
    title: row.title,
    kind: row.kind ?? 'decision',
    createdByUserId: row.createdByUserId ?? null,
    createdByExecutionId: row.createdByExecutionId ?? null,
    bodyMarkdown: row.bodyMarkdown,
    status: row.status,
    supersededById: row.supersededById,
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
    projectId: row.projectId ?? null,
    number: row.number ?? null,
    displayId:
      row.number == null ? null : formatProjectDecisionNumber(row.number),
    planKey: row.plan?.key ?? null,
    category: decisionCategorySchema
      .nullable()
      .catch(null)
      .parse(row.category ?? null),
    alternatives: decisionAlternativesSchema.catch([]).parse(row.alternatives),
    consequencesMarkdown: row.consequencesMarkdown ?? '',
    decidedAt:
      row.decidedAt === null || row.decidedAt === undefined
        ? null
        : fromDbUnixSeconds(row.decidedAt),
    decidedByUserId: row.decidedByUserId ?? null,
    decidedByExecutionId: row.decidedByExecutionId ?? null,
    provenance: row.provenance ?? 'native',
    sourceRef: row.sourceRef ?? null,
    ...(row.knowledgeSource !== undefined
      ? {
          knowledgeSource: row.knowledgeSource
            ? {
                id: row.knowledgeSource.id,
                repositoryId: row.knowledgeSource.repositoryId,
                path: row.knowledgeSource.path,
                commit: row.knowledgeSource.commit,
                state: row.knowledgeSource.state as
                  'current' | 'changed' | 'missing' | 'conflict',
              }
            : null,
        }
      : {}),
    currentRevision: row.currentRevision ?? 1,
    acceptedVia: (row.acceptedVia ?? null) as
      'person' | 'approval' | 'delivered' | null,
    approvalId: row.approvalId ?? null,
    acceptedPhaseId: row.acceptedPhaseId ?? null,
    acceptedRevision: row.acceptedRevision ?? null,
    changedSinceAccepted:
      row.acceptedRevision !== null &&
      row.acceptedRevision !== undefined &&
      (row.currentRevision ?? 1) > row.acceptedRevision,
  }
}

export function serializeApproval(
  row: {
    id: string
    projectId: string
    goalId: string | null
    planId: string | null
    planRevisionId: string | null
    coversDecisions: boolean
    coversMerges: boolean
    coversDeploy: boolean
    via: string
    approvedByUserId: string
    recordedByExecutionId: string | null
    statement: string | null
    createdAt: DbTime
    endedAt: DbTime | null
    endedByUserId: string | null
    endReason: string | null
  },
  approvedByName: string | null,
  decisions: readonly {
    id: string
    number: number | null
    title: string
    acceptedRevision: number | null
  }[]
): DeliveryApproval {
  return {
    object: 'projects.delivery-approval',
    id: row.id,
    projectId: row.projectId,
    goalId: row.goalId,
    planId: row.planId,
    planRevisionId: row.planRevisionId,
    covers: {
      decisions: row.coversDecisions,
      merges: row.coversMerges,
      deploy: row.coversDeploy,
    },
    via: row.via as DeliveryApproval['via'],
    approvedByUserId: row.approvedByUserId,
    approvedByName,
    recordedByExecutionId: row.recordedByExecutionId,
    statement: row.statement,
    decisions: decisions.map((decision) => ({
      id: decision.id,
      displayId:
        decision.number === null
          ? null
          : formatProjectDecisionNumber(decision.number),
      title: decision.title,
      revision: decision.acceptedRevision,
    })),
    createdAt: fromDbUnixSeconds(row.createdAt),
    endedAt: row.endedAt === null ? null : fromDbUnixSeconds(row.endedAt),
    endedByUserId: row.endedByUserId,
    endReason: row.endReason as DeliveryApproval['endReason'],
  }
}

export type BriefRevisionRow = {
  id: string
  tenantId: string
  briefId: string
  revision: number
  title: string
  objective: string | null
  bodyMarkdown: string
  scopePaths: string[]
  forbiddenPaths: string[]
  snapshot: unknown
  note: string | null
  authorUserId: string | null
  authorExecutionId: string | null
  createdAt: DbTime
}

export type SerializedBriefRevision = {
  object: 'projects.brief-revision'
  id: string
  tenantId: string
  briefId: string
  revision: number
  title: string
  objective: string | null
  bodyMarkdown: string
  scopePaths: string[]
  forbiddenPaths: string[]
  snapshot: Record<string, unknown> | null
  note: string | null
  authorUserId: string | null
  authorExecutionId: string | null
  createdAt: number
}

export function serializeBriefRevision(
  row: BriefRevisionRow
): SerializedBriefRevision {
  return {
    object: 'projects.brief-revision',
    id: row.id,
    tenantId: row.tenantId,
    briefId: row.briefId,
    revision: row.revision,
    title: row.title,
    objective: row.objective,
    bodyMarkdown: row.bodyMarkdown,
    scopePaths: [...row.scopePaths],
    forbiddenPaths: [...row.forbiddenPaths],
    snapshot:
      row.snapshot &&
      typeof row.snapshot === 'object' &&
      !Array.isArray(row.snapshot)
        ? (row.snapshot as Record<string, unknown>)
        : null,
    note: row.note,
    authorUserId: row.authorUserId,
    authorExecutionId: row.authorExecutionId,
    createdAt: fromDbUnixSeconds(row.createdAt),
  }
}

/**
 * Normalizes stored execution status values to the API contract enum.
 * Session-end and sweep paths store British-spelled `'cancelled'` alongside
 * `sessionOutcome: 'cancelled'`; the delivery execution contract uses `'canceled'`.
 */
export function normalizeExecutionStatus(status: string): string {
  return status === 'cancelled' ? 'canceled' : status
}

/**
 * Extracts the AI runtime configuration snapshot from `Execution.runtimeConfiguration`.
 * Keys this reader does not know (session-end metadata, fields of older or newer
 * writers) are ignored. Returns `null` when the column holds only such keys.
 */
export function extractRuntimeConfiguration(
  raw: unknown
): ExecutionConfiguration | null {
  if (raw === null || raw === undefined) return null
  const parsed = executionConfigurationSchema.safeParse(raw)
  if (parsed.success) return parsed.data
  if (typeof raw !== 'object' || Array.isArray(raw)) throw parsed.error
  const known = structuredClone(raw) as Record<string, unknown>
  for (const issue of parsed.error.issues) {
    if (issue.code !== 'unrecognized_keys') continue
    let node = known
    for (const step of issue.path)
      node = node[step as string] as Record<string, unknown>
    for (const key of issue.keys) delete node[key]
  }
  if (Object.keys(known).length === 0) return null
  return executionConfigurationSchema.parse(known)
}

export function serializeExecution(row: ExecutionRow): SerializedExecution {
  const briefRevision =
    typeof row.briefRevision === 'number'
      ? row.briefRevision
      : row.briefRevision && typeof row.briefRevision === 'object'
        ? row.briefRevision.revision
        : null
  const externalWork = readExternalExecutionEvidence(
    row.sourceRef,
    row.identitySources
  )
  try {
    return executionSchema.parse({
      ...row,
      status: normalizeExecutionStatus(row.status),
      runtimeConfiguration: extractRuntimeConfiguration(
        row.runtimeConfiguration
      ),
      ...(row.launchProvenance !== undefined
        ? { launchProvenance: row.launchProvenance }
        : {}),
      briefRevisionId: row.briefRevisionId ?? null,
      briefRevision,
      object: 'projects.execution',
      ...(externalWork ? { externalWork } : {}),
      startedAt: nullableFromDbUnixSeconds(row.startedAt),
      finishedAt: nullableFromDbUnixSeconds(row.finishedAt),
      acceptedAt: nullableFromDbUnixSeconds(row.acceptedAt),
      createdAt: fromDbUnixSeconds(row.createdAt),
      updatedAt: fromDbUnixSeconds(row.updatedAt),
    })
  } catch (error) {
    // A stored row that cannot be read is a server fault, not a bad request.
    if (error instanceof ZodError)
      throw new Error(`Stored execution ${row.id} is unreadable`, {
        cause: error,
      })
    throw error
  }
}

export function serializeVerification(
  row: VerificationRow,
  options?: { fresh?: boolean }
): SerializedVerification {
  const base: SerializedVerification = {
    object: 'projects.verification',
    id: row.id,
    tenantId: row.tenantId,
    runId: row.runId ?? null,
    subjectType: row.subjectType ?? 'run',
    subjectId: row.subjectId ?? null,
    stepId: row.stepId,
    briefId: row.briefId,
    executionId: row.executionId,
    name: row.name,
    kind: row.kind,
    level: row.level,
    command: row.command,
    status: row.status,
    summary: row.summary,
    testCount: row.testCount,
    failureCount: row.failureCount,
    durationMs: row.durationMs,
    externalUrl: row.externalUrl,
    verifiedAt: nullableFromDbUnixSeconds(row.verifiedAt),
    evidenceProvenance: row.evidenceProvenance,
    fingerprint: row.fingerprint ?? null,
    machineId: row.machineId ?? null,
    exitCode: row.exitCode ?? null,
    startedAt: nullableFromDbUnixSeconds(row.startedAt),
    finishedAt: nullableFromDbUnixSeconds(row.finishedAt),
    toolchain:
      row.toolchain !== undefined && row.toolchain !== null
        ? (row.toolchain as import('@876/projects/contracts').VerificationToolchain)
        : null,
    ...(row.metadata !== undefined ? { metadata: row.metadata } : {}),
    outputDigest: row.outputDigest ?? null,
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
  return typeof options === 'object' &&
    options !== null &&
    options.fresh !== undefined
    ? { ...base, fresh: options.fresh }
    : base
}

export function serializeAcceptanceCriterion(
  row: AcceptanceCriterionRow
): SerializedAcceptanceCriterion {
  return {
    object: 'projects.acceptance-criterion',
    id: row.id,
    tenantId: row.tenantId,
    issueId: row.issueId,
    description: row.description,
    position: row.position,
    status: row.status,
    verifiedAt: nullableFromDbUnixSeconds(row.verifiedAt),
    verifiedByUserId: row.verifiedByUserId,
    verifiedByExecutionId: row.verifiedByExecutionId,
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}

export function serializeDeliveryModuleState(
  row: OrganizationModuleRow | null,
  module: string
): SerializedDeliveryModuleState {
  return {
    object: 'projects.delivery-module-state',
    module,
    isEnabled: row?.isEnabled ?? true,
    updatedAt: row ? fromDbUnixSeconds(row.updatedAt) : null,
  }
}

export function buildCleanupRecovery(
  runId: string,
  steps: readonly { name: string; status: 'done' | 'skipped' | 'failed' }[],
  remaining: readonly string[]
): string | null {
  const failedSteps = steps
    .filter((s) => s.status === 'failed')
    .map((s) => s.name)
  const parts: string[] = []
  if (failedSteps.length > 0) {
    parts.push(`Resolve failed step(s): ${failedSteps.join(', ')}.`)
  }
  if (remaining.length > 0) {
    parts.push(`Inspect remaining resource(s): ${remaining.join(', ')}.`)
  }
  if (parts.length > 0) {
    parts.push(`Re-run eight76 run finalize --run ${runId}.`)
  }
  return parts.length > 0 ? parts.join(' ') : null
}

export type SerializedCleanupReceipt = CleanupReceipt

export function serializeCleanupReceipt(row: {
  id: string
  tenantId: string
  runId: string
  steps: unknown
  remaining: unknown
  recovery: string | null
  createdAt: DbTime
  updatedAt: DbTime
}): SerializedCleanupReceipt {
  return cleanupReceiptSchema.parse({
    object: 'projects.cleanup-receipt',
    id: row.id,
    tenantId: row.tenantId,
    runId: row.runId,
    steps: Array.isArray(row.steps) ? row.steps : [],
    remaining: Array.isArray(row.remaining)
      ? row.remaining.map((item) => String(item))
      : [],
    recovery: row.recovery ?? null,
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  })
}
