import {
  agentExecutionReportSchema,
  agentExecutionReportSummarySchema,
  implementationRunPlanAdoptionSchema,
  agentExecutionSchema,
  runDocumentationEvidenceSchema,
  type AgentExecution,
  type AgentExecutionReport,
  type AgentExecutionReportSummary,
} from '@876/projects/contracts'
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

export function serializeAgentExecutionReport(
  row: ExecutionReportRow
): AgentExecutionReport {
  const metadata =
    row.artifactMetadata !== null &&
    typeof row.artifactMetadata === 'object' &&
    !Array.isArray(row.artifactMetadata)
      ? row.artifactMetadata
      : null
  return agentExecutionReportSchema.parse({
    ...row,
    artifactMetadata: metadata,
    object: 'projects.agent-execution-report',
    submittedAt: fromDbUnixSeconds(row.submittedAt),
    finalizedAt: nullableFromDbUnixSeconds(row.finalizedAt),
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  })
}

export function serializeAgentExecutionReportSummary(
  row: ExecutionReportSummaryRow
): AgentExecutionReportSummary {
  const { execution, ...report } = row
  const { run, ...attribution } = execution
  return agentExecutionReportSummarySchema.parse({
    ...report,
    ...attribution,
    object: 'projects.agent-execution-report',
    runId: run.id,
    runNumber: run.number,
    issueId: run.issueId,
    issueIdentifier: run.issue.identifier,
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
  id: string
  tenantId: string
  projectId: string
  repositoryId: string
  createdAt: DbTime
  updatedAt: DbTime
}

export type ImplementationRunRow = {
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
  planPageId: string | null
  planRevisionId: string | null
  harnessSessionId: string | null
  executionPattern: string | null
  baseRevision: string | null
  outcome: string | null
  completionSummary: string | null
  trackingPolicySnapshot?: string | null
  reconciledAt?: DbTime | null
  reconciledByExecutionId?: string | null
  reconciliationSourceRef?: string | null
  documentationEvidence?: unknown
  createdAt: DbTime
  updatedAt: DbTime
}

export type ImplementationStepRow = {
  id: string
  tenantId: string
  runId: string
  key: string
  title: string
  descriptionMarkdown: string
  status: string
  kind: string | null
  goalMarkdown: string | null
  completionCriteria: string[] | null
  sourceRef: string | null
  position: number
  startedAt: NullableDbTime
  finishedAt: NullableDbTime
  createdAt: DbTime
  updatedAt: DbTime
}

export type ImplementationBriefRow = {
  id: string
  tenantId: string
  runId: string
  stepId: string | null
  key: string
  title: string
  bodyMarkdown: string
  goal: string | null
  predecessorBriefId: string | null
  lineageKind: string | null
  continuationReason: string | null
  issuedAt: DbTime | null
  closedAt: DbTime | null
  authorExecutionId: string | null
  authorUserId: string | null
  _count?: { successors: number; executions: number }
  status: string
  scopePaths: string[]
  forbiddenPaths: string[]
  recommendedCapability: string | null
  position: number
  createdAt: DbTime
  updatedAt: DbTime
}

export type ImplementationDependencyRow = {
  id: string
  tenantId: string
  runId: string
  fromType: string
  fromId: string
  toType: string
  toId: string
  createdAt: DbTime
}

export type ImplementationDecisionRow = {
  id: string
  tenantId: string
  runId: string
  stepId: string | null
  title: string
  kind: string
  createdByUserId: string | null
  createdByExecutionId: string | null
  decisionMarkdown: string
  rationaleMarkdown: string
  status: string
  supersededById: string | null
  createdAt: DbTime
  updatedAt: DbTime
}

export type AgentExecutionRow = {
  id: string
  tenantId: string
  runId: string
  stepId: string | null
  briefId: string | null
  briefContentHash?: string | null
  parentExecutionId: string | null
  delegationDepth?: number
  harnessSessionId: string | null
  sourceRef: string | null
  modelProviderKey: string | null
  gatewayProviderKey: string | null
  role: string
  harnessKey: string | null
  harnessVersion: string | null
  routeKey: string | null
  rawProfile: string | null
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
  status: string
  startedAt: NullableDbTime
  finishedAt: NullableDbTime
  exitCode: number | null
  terminationReason: string | null
  reportMarkdown: string | null
  reportSummary: string | null
  reportOutcome: string | null
  accepted: boolean
  acceptedAt: NullableDbTime
  acceptedByUserId: string | null
  acceptedByExecutionId: string | null
  createdAt: DbTime
  updatedAt: DbTime
}

export type VerificationCheckRow = {
  id: string
  tenantId: string
  runId: string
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
  object: 'projects.project-repository'
  id: string
  tenantId: string
  projectId: string
  repositoryId: string
  createdAt: number
  updatedAt: number
}

export type SerializedImplementationRun = {
  declaredWait?: { reason: string; expectedUntil: number } | null
  object: 'projects.implementation-run'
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
  planPageId: string | null
  planRevisionId: string | null
  harnessSessionId: string | null
  executionPattern: string | null
  baseRevision: string | null
  outcome: string | null
  completionSummary: string | null
  trackingPolicySnapshot: TrackingPolicySnapshotLike | null
  reconciledAt: number | null
  reconciledByExecutionId: string | null
  reconciliationSourceRef: string | null
  documentationEvidence: Array<{
    wikiPageId: string
    revisionId: string
    entityId?: string
  }>
  createdAt: number
  updatedAt: number
}

export type SerializedImplementationStep = {
  object: 'projects.implementation-step'
  id: string
  tenantId: string
  runId: string
  key: string
  title: string
  descriptionMarkdown: string
  status: string
  kind: string | null
  goalMarkdown: string | null
  completionCriteria: string[] | null
  sourceRef: string | null
  position: number
  startedAt: number | null
  finishedAt: number | null
  createdAt: number
  updatedAt: number
}

export type SerializedImplementationBrief = {
  object: 'projects.implementation-brief'
  id: string
  tenantId: string
  runId: string
  stepId: string | null
  key: string
  title: string
  bodyMarkdown: string
  goal: string | null
  predecessorBriefId: string | null
  lineageKind: 'continuation' | 'follow-up' | 'replacement' | null
  continuationReason: string | null
  issuedAt: number | null
  closedAt: number | null
  authorExecutionId: string | null
  authorUserId: string | null
  successorCount: number
  executionCount: number
  status: string
  scopePaths: string[]
  forbiddenPaths: string[]
  recommendedCapability: string | null
  position: number
  createdAt: number
  updatedAt: number
}

export type RunPlanAdoptionRow = {
  id: string
  tenantId: string
  runId: string
  sequence: number
  planPageId: string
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
  return implementationRunPlanAdoptionSchema.parse({
    object: 'projects.implementation-run-plan-adoption',
    ...row,
    adoptedAt: fromDbUnixSeconds(row.adoptedAt),
  })
}

export type SerializedImplementationDependency = {
  object: 'projects.implementation-dependency'
  id: string
  tenantId: string
  runId: string
  fromType: string
  fromId: string
  toType: string
  toId: string
  createdAt: number
}

export type SerializedImplementationDecision = {
  object: 'projects.implementation-decision'
  id: string
  tenantId: string
  runId: string
  stepId: string | null
  title: string
  kind: string
  createdByUserId: string | null
  createdByExecutionId: string | null
  decisionMarkdown: string
  rationaleMarkdown: string
  status: string
  supersededById: string | null
  createdAt: number
  updatedAt: number
}

export type SerializedAgentExecution = AgentExecution

export type SerializedVerificationCheck = {
  object: 'projects.verification-check'
  id: string
  tenantId: string
  runId: string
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
    id: row.id,
    tenantId: row.tenantId,
    projectId: row.projectId,
    repositoryId: row.repositoryId,
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}

export function serializeImplementationRun(
  row: ImplementationRunRow
): SerializedImplementationRun {
  return {
    object: 'projects.implementation-run',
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
    planPageId: row.planPageId,
    planRevisionId: row.planRevisionId,
    harnessSessionId: row.harnessSessionId,
    executionPattern: row.executionPattern,
    baseRevision: row.baseRevision,
    outcome: row.outcome,
    completionSummary: row.completionSummary,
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

export function serializeImplementationStep(
  row: ImplementationStepRow
): SerializedImplementationStep {
  return {
    object: 'projects.implementation-step',
    id: row.id,
    tenantId: row.tenantId,
    runId: row.runId,
    key: row.key,
    title: row.title,
    descriptionMarkdown: row.descriptionMarkdown,
    status: row.status,
    kind: row.kind,
    goalMarkdown: row.goalMarkdown,
    completionCriteria: row.completionCriteria,
    sourceRef: row.sourceRef,
    position: row.position,
    startedAt: nullableFromDbUnixSeconds(row.startedAt),
    finishedAt: nullableFromDbUnixSeconds(row.finishedAt),
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}

export function serializeImplementationBrief(
  row: ImplementationBriefRow
): SerializedImplementationBrief {
  return {
    object: 'projects.implementation-brief',
    id: row.id,
    tenantId: row.tenantId,
    runId: row.runId,
    stepId: row.stepId,
    key: row.key,
    title: row.title,
    bodyMarkdown: row.bodyMarkdown,
    goal: row.goal ?? null,
    predecessorBriefId: row.predecessorBriefId ?? null,
    lineageKind:
      (row.lineageKind as SerializedImplementationBrief['lineageKind']) ?? null,
    continuationReason: row.continuationReason ?? null,
    issuedAt: nullableFromDbUnixSeconds(row.issuedAt),
    closedAt: nullableFromDbUnixSeconds(row.closedAt),
    authorExecutionId: row.authorExecutionId ?? null,
    authorUserId: row.authorUserId ?? null,
    successorCount: row._count?.successors ?? 0,
    executionCount: row._count?.executions ?? 0,
    status: row.status,
    scopePaths: [...row.scopePaths],
    forbiddenPaths: [...row.forbiddenPaths],
    recommendedCapability: row.recommendedCapability,
    position: row.position,
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}

export function serializeImplementationDependency(
  row: ImplementationDependencyRow
): SerializedImplementationDependency {
  return {
    object: 'projects.implementation-dependency',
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

export function serializeImplementationDecision(
  row: ImplementationDecisionRow
): SerializedImplementationDecision {
  return {
    object: 'projects.implementation-decision',
    id: row.id,
    tenantId: row.tenantId,
    runId: row.runId,
    stepId: row.stepId,
    title: row.title,
    kind: row.kind ?? 'decision',
    createdByUserId: row.createdByUserId ?? null,
    createdByExecutionId: row.createdByExecutionId ?? null,
    decisionMarkdown: row.decisionMarkdown,
    rationaleMarkdown: row.rationaleMarkdown,
    status: row.status,
    supersededById: row.supersededById,
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}

export function serializeAgentExecution(
  row: AgentExecutionRow
): SerializedAgentExecution {
  return agentExecutionSchema.parse({
    ...row,
    object: 'projects.agent-execution',
    startedAt: nullableFromDbUnixSeconds(row.startedAt),
    finishedAt: nullableFromDbUnixSeconds(row.finishedAt),
    acceptedAt: nullableFromDbUnixSeconds(row.acceptedAt),
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  })
}

export function serializeVerificationCheck(
  row: VerificationCheckRow
): SerializedVerificationCheck {
  return {
    object: 'projects.verification-check',
    id: row.id,
    tenantId: row.tenantId,
    runId: row.runId,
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
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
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
