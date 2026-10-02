import {
  agentExecutionReportSchema,
  agentExecutionReportSummarySchema,
  type AgentExecutionReport,
  type AgentExecutionReportSummary,
} from '@876/projects/contracts'
import type {
  ExecutionReportRow,
  ExecutionReportSummaryRow,
} from './delivery.report-repository.js'
import {
  fromDbUnixSeconds,
  nullableFromDbUnixSeconds,
} from '../../platform/timestamps.js'

type DbTime = bigint | number
type NullableDbTime = bigint | number | null

export function serializeAgentExecutionReport(
  row: ExecutionReportRow
): AgentExecutionReport {
  return agentExecutionReportSchema.parse({
    ...row,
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
  position: number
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
  parentExecutionId: string | null
  role: string
  harnessKey: string | null
  harnessVersion: string | null
  routeKey: string | null
  rawProfile: string | null
  modelKey: string | null
  rawModelIdentifier: string | null
  reasoningEffort: string | null
  rawReasoningEffort: string | null
  status: string
  startedAt: NullableDbTime
  finishedAt: NullableDbTime
  exitCode: number | null
  terminationReason: string | null
  reportMarkdown: string | null
  reportSummary: string | null
  reportOutcome: string | null
  accepted: boolean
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
  position: number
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
  status: string
  scopePaths: string[]
  forbiddenPaths: string[]
  recommendedCapability: string | null
  position: number
  createdAt: number
  updatedAt: number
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
  decisionMarkdown: string
  rationaleMarkdown: string
  status: string
  supersededById: string | null
  createdAt: number
  updatedAt: number
}

export type SerializedAgentExecution = {
  object: 'projects.agent-execution'
  id: string
  tenantId: string
  runId: string
  stepId: string | null
  briefId: string | null
  parentExecutionId: string | null
  role: string
  harnessKey: string | null
  harnessVersion: string | null
  routeKey: string | null
  rawProfile: string | null
  modelKey: string | null
  rawModelIdentifier: string | null
  reasoningEffort: string | null
  rawReasoningEffort: string | null
  status: string
  startedAt: number | null
  finishedAt: number | null
  exitCode: number | null
  terminationReason: string | null
  reportMarkdown: string | null
  reportSummary: string | null
  reportOutcome: string | null
  accepted: boolean
  createdAt: number
  updatedAt: number
}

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
    position: row.position,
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
  return {
    object: 'projects.agent-execution',
    id: row.id,
    tenantId: row.tenantId,
    runId: row.runId,
    stepId: row.stepId,
    briefId: row.briefId,
    parentExecutionId: row.parentExecutionId,
    role: row.role,
    harnessKey: row.harnessKey,
    harnessVersion: row.harnessVersion,
    routeKey: row.routeKey,
    rawProfile: row.rawProfile,
    modelKey: row.modelKey,
    rawModelIdentifier: row.rawModelIdentifier,
    reasoningEffort: row.reasoningEffort,
    rawReasoningEffort: row.rawReasoningEffort,
    status: row.status,
    startedAt: nullableFromDbUnixSeconds(row.startedAt),
    finishedAt: nullableFromDbUnixSeconds(row.finishedAt),
    exitCode: row.exitCode,
    terminationReason: row.terminationReason,
    reportMarkdown: row.reportMarkdown,
    reportSummary: row.reportSummary,
    reportOutcome: row.reportOutcome,
    accepted: row.accepted,
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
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
