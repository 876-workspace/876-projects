import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import type {
  AcceptanceCriterionRow,
  AgentExecutionRow,
  ImplementationBriefRow,
  ImplementationDecisionRow,
  ImplementationDependencyRow,
  ImplementationRunRow,
  ImplementationStepRow,
  OrganizationModuleRow,
  ProjectRepositoryRow,
  RepositoryRow,
  VerificationCheckRow,
} from './delivery.serializers.js'

export async function getModuleState(
  tenantId: string,
  module: string
): Promise<OrganizationModuleRow | null> {
  const row = await prisma.organizationModule.findFirst({
    where: { tenantId, module },
  })
  return row as OrganizationModuleRow | null
}

export async function saveModuleState(params: {
  id: string
  tenantId: string
  module: string
  isEnabled: boolean
  createdAt: bigint
  updatedAt: bigint
}): Promise<OrganizationModuleRow> {
  const row = await prisma.organizationModule.upsert({
    where: {
      tenantId_module: { tenantId: params.tenantId, module: params.module },
    },
    create: params,
    update: { isEnabled: params.isEnabled, updatedAt: params.updatedAt },
  })
  return row as OrganizationModuleRow
}

export async function listRepositories(
  tenantId: string
): Promise<RepositoryRow[]> {
  const rows = await prisma.repository.findMany({
    where: { tenantId },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
  })
  return rows as RepositoryRow[]
}

export async function retrieveRepository(
  tenantId: string,
  id: string
): Promise<RepositoryRow | null> {
  const row = await prisma.repository.findFirst({ where: { id, tenantId } })
  return row as RepositoryRow | null
}

export async function createRepository(params: {
  id: string
  tenantId: string
  name: string
  url: string | null
  providerKey: string | null
  defaultBranch: string | null
  createdAt: bigint
  updatedAt: bigint
}): Promise<RepositoryRow> {
  const row = await prisma.repository.create({ data: params })
  return row as RepositoryRow
}

export async function updateRepository(
  id: string,
  params: {
    name?: string
    url?: string | null
    providerKey?: string | null
    defaultBranch?: string | null
    updatedAt: bigint
  }
): Promise<RepositoryRow> {
  const row = await prisma.repository.update({ where: { id }, data: params })
  return row as RepositoryRow
}

export async function deleteRepository(id: string): Promise<void> {
  await prisma.repository.delete({ where: { id } })
}

export async function listProjectRepositoriesByProject(
  tenantId: string,
  projectId: string
): Promise<ProjectRepositoryRow[]> {
  const rows = await prisma.projectRepository.findMany({
    where: { tenantId, projectId },
    orderBy: { createdAt: 'asc' },
  })
  return rows as ProjectRepositoryRow[]
}

export async function retrieveProjectRepository(
  tenantId: string,
  projectId: string,
  repositoryId: string
): Promise<ProjectRepositoryRow | null> {
  const row = await prisma.projectRepository.findFirst({
    where: { tenantId, projectId, repositoryId },
  })
  return row as ProjectRepositoryRow | null
}

export async function createProjectRepository(params: {
  id: string
  tenantId: string
  projectId: string
  repositoryId: string
  createdAt: bigint
  updatedAt: bigint
}): Promise<ProjectRepositoryRow> {
  const row = await prisma.projectRepository.create({ data: params })
  return row as ProjectRepositoryRow
}

export async function deleteProjectRepository(id: string): Promise<void> {
  await prisma.projectRepository.delete({ where: { id } })
}

export async function listRunsByIssue(
  tenantId: string,
  issueId: string
): Promise<ImplementationRunRow[]> {
  const rows = await prisma.implementationRun.findMany({
    where: { tenantId, issueId },
    orderBy: [{ number: 'asc' }],
  })
  return rows as ImplementationRunRow[]
}

export async function retrieveRun(
  tenantId: string,
  id: string
): Promise<ImplementationRunRow | null> {
  const row = await prisma.implementationRun.findFirst({
    where: { id, tenantId },
  })
  return row as ImplementationRunRow | null
}

export async function retrieveRunBySourceRef(
  tenantId: string,
  sourceRef: string
): Promise<ImplementationRunRow | null> {
  const row = await prisma.implementationRun.findFirst({
    where: { tenantId, sourceRef },
  })
  return row as ImplementationRunRow | null
}

export async function createNumberedRun(params: {
  id: string
  tenantId: string
  issueId: string
  projectId: string
  title: string
  strategy: string
  baseBranch: string | null
  workingBranch: string | null
  targets: string[]
  sourceRef: string | null
  createdByUserId: string | null
  createdAt: bigint
  updatedAt: bigint
}): Promise<ImplementationRunRow> {
  const row = await prisma.$transaction(async (tx) => {
    const max = await tx.implementationRun.aggregate({
      where: { issueId: params.issueId },
      _max: { number: true },
    })
    return tx.implementationRun.create({
      data: { ...params, number: (max._max.number ?? 0) + 1 },
    })
  })
  return row as ImplementationRunRow
}

export async function updateRun(
  id: string,
  params: {
    title?: string
    status?: string
    strategy?: string
    baseBranch?: string | null
    workingBranch?: string | null
    targets?: string[]
    startedAt?: bigint | null
    completedAt?: bigint | null
    updatedAt: bigint
  }
): Promise<ImplementationRunRow> {
  const row = await prisma.implementationRun.update({
    where: { id },
    data: params,
  })
  return row as ImplementationRunRow
}

export async function listStepsByRun(
  tenantId: string,
  runId: string
): Promise<ImplementationStepRow[]> {
  const rows = await prisma.implementationStep.findMany({
    where: { tenantId, runId },
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
  })
  return rows as ImplementationStepRow[]
}

export async function retrieveStep(
  tenantId: string,
  id: string
): Promise<ImplementationStepRow | null> {
  const row = await prisma.implementationStep.findFirst({
    where: { id, tenantId },
  })
  return row as ImplementationStepRow | null
}

export async function createStep(params: {
  id: string
  tenantId: string
  runId: string
  key: string
  title: string
  descriptionMarkdown: string
  status: string
  position: number
  createdAt: bigint
  updatedAt: bigint
}): Promise<ImplementationStepRow> {
  const row = await prisma.implementationStep.create({ data: params })
  return row as ImplementationStepRow
}

export async function updateStep(
  id: string,
  params: {
    title?: string
    descriptionMarkdown?: string | null
    status?: string
    position?: number
    updatedAt: bigint
  }
): Promise<ImplementationStepRow> {
  const { descriptionMarkdown, ...rest } = params
  const row = await prisma.implementationStep.update({
    where: { id },
    data: {
      ...rest,
      ...(descriptionMarkdown !== undefined
        ? { descriptionMarkdown: descriptionMarkdown ?? '' }
        : {}),
    },
  })
  return row as ImplementationStepRow
}

export async function deleteStep(id: string): Promise<void> {
  await prisma.implementationStep.delete({ where: { id } })
}

export async function listBriefsByRun(
  tenantId: string,
  runId: string
): Promise<ImplementationBriefRow[]> {
  const rows = await prisma.implementationBrief.findMany({
    where: { tenantId, runId },
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
  })
  return rows as ImplementationBriefRow[]
}

export async function retrieveBrief(
  tenantId: string,
  id: string
): Promise<ImplementationBriefRow | null> {
  const row = await prisma.implementationBrief.findFirst({
    where: { id, tenantId },
  })
  return row as ImplementationBriefRow | null
}

export async function createBrief(params: {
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
  createdAt: bigint
  updatedAt: bigint
}): Promise<ImplementationBriefRow> {
  const row = await prisma.implementationBrief.create({ data: params })
  return row as ImplementationBriefRow
}

export async function updateBrief(
  id: string,
  params: {
    title?: string
    bodyMarkdown?: string
    stepId?: string | null
    status?: string
    scopePaths?: string[]
    forbiddenPaths?: string[]
    recommendedCapability?: string | null
    position?: number
    updatedAt: bigint
  }
): Promise<ImplementationBriefRow> {
  const row = await prisma.implementationBrief.update({
    where: { id },
    data: params,
  })
  return row as ImplementationBriefRow
}

export async function deleteBrief(id: string): Promise<void> {
  await prisma.implementationBrief.delete({ where: { id } })
}

export async function listDependenciesByRun(
  tenantId: string,
  runId: string
): Promise<ImplementationDependencyRow[]> {
  const rows = await prisma.implementationDependency.findMany({
    where: { tenantId, runId },
    orderBy: { createdAt: 'asc' },
  })
  return rows as ImplementationDependencyRow[]
}

export async function retrieveDependency(
  tenantId: string,
  id: string
): Promise<ImplementationDependencyRow | null> {
  const row = await prisma.implementationDependency.findFirst({
    where: { id, tenantId },
  })
  return row as ImplementationDependencyRow | null
}

export async function createDependency(params: {
  id: string
  tenantId: string
  runId: string
  fromType: string
  fromId: string
  toType: string
  toId: string
  createdAt: bigint
}): Promise<ImplementationDependencyRow> {
  const row = await prisma.implementationDependency.create({ data: params })
  return row as ImplementationDependencyRow
}

export async function deleteDependency(id: string): Promise<void> {
  await prisma.implementationDependency.delete({ where: { id } })
}

export async function listDecisionsByRun(
  tenantId: string,
  runId: string
): Promise<ImplementationDecisionRow[]> {
  const rows = await prisma.implementationDecision.findMany({
    where: { tenantId, runId },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })
  return rows as ImplementationDecisionRow[]
}

export async function retrieveDecision(
  tenantId: string,
  id: string
): Promise<ImplementationDecisionRow | null> {
  const row = await prisma.implementationDecision.findFirst({
    where: { id, tenantId },
  })
  return row as ImplementationDecisionRow | null
}

export async function createDecision(params: {
  id: string
  tenantId: string
  runId: string
  stepId: string | null
  title: string
  decisionMarkdown: string
  rationaleMarkdown: string
  status: string
  createdAt: bigint
  updatedAt: bigint
}): Promise<ImplementationDecisionRow> {
  const row = await prisma.implementationDecision.create({ data: params })
  return row as ImplementationDecisionRow
}

export async function updateDecision(
  id: string,
  params: {
    title?: string
    decisionMarkdown?: string
    rationaleMarkdown?: string | null
    stepId?: string | null
    status?: string
    supersededById?: string | null
    updatedAt: bigint
  }
): Promise<ImplementationDecisionRow> {
  const { rationaleMarkdown, ...rest } = params
  const row = await prisma.implementationDecision.update({
    where: { id },
    data: {
      ...rest,
      ...(rationaleMarkdown !== undefined
        ? { rationaleMarkdown: rationaleMarkdown ?? '' }
        : {}),
    } as Prisma.ImplementationDecisionUncheckedUpdateInput,
  })
  return row as ImplementationDecisionRow
}

export async function listExecutionsByRun(
  tenantId: string,
  runId: string
): Promise<AgentExecutionRow[]> {
  const rows = await prisma.agentExecution.findMany({
    where: { tenantId, runId },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })
  return rows as AgentExecutionRow[]
}

export async function retrieveExecution(
  tenantId: string,
  id: string
): Promise<AgentExecutionRow | null> {
  const row = await prisma.agentExecution.findFirst({
    where: { id, tenantId },
  })
  return row as AgentExecutionRow | null
}

export async function createExecution(params: {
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
  startedAt: bigint | null
  createdAt: bigint
  updatedAt: bigint
}): Promise<AgentExecutionRow> {
  const row = await prisma.agentExecution.create({ data: params })
  return row as AgentExecutionRow
}

export async function updateExecution(
  id: string,
  params: {
    status?: string
    harnessVersion?: string | null
    routeKey?: string | null
    rawProfile?: string | null
    rawModelIdentifier?: string | null
    rawReasoningEffort?: string | null
    startedAt?: bigint | null
    finishedAt?: bigint | null
    exitCode?: number | null
    terminationReason?: string | null
    reportMarkdown?: string | null
    reportSummary?: string | null
    reportOutcome?: string | null
    accepted?: boolean
    updatedAt: bigint
  }
): Promise<AgentExecutionRow> {
  const row = await prisma.agentExecution.update({
    where: { id },
    data: params,
  })
  return row as AgentExecutionRow
}

export async function updateExecutionIfStatus(
  tenantId: string,
  id: string,
  expectedStatus: string,
  params: Parameters<typeof updateExecution>[1]
): Promise<AgentExecutionRow | null> {
  const rows = await prisma.agentExecution.updateManyAndReturn({
    where: {
      tenantId,
      id,
      status: expectedStatus,
      ...(params.startedAt !== undefined ? { startedAt: null } : {}),
      ...(params.finishedAt !== undefined ? { finishedAt: null } : {}),
    },
    data: params,
  })
  return rows[0] ?? null
}

export async function listChecksByRun(
  tenantId: string,
  runId: string
): Promise<VerificationCheckRow[]> {
  const rows = await prisma.verificationCheck.findMany({
    where: { tenantId, runId },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })
  return rows as VerificationCheckRow[]
}

export async function retrieveCheck(
  tenantId: string,
  id: string
): Promise<VerificationCheckRow | null> {
  const row = await prisma.verificationCheck.findFirst({
    where: { id, tenantId },
  })
  return row as VerificationCheckRow | null
}

export async function createCheck(params: {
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
  verifiedAt: bigint | null
  createdAt: bigint
  updatedAt: bigint
}): Promise<VerificationCheckRow> {
  const row = await prisma.verificationCheck.create({ data: params })
  return row as VerificationCheckRow
}

export async function updateCheck(
  id: string,
  params: {
    name?: string
    status?: string
    summary?: string | null
    command?: string | null
    testCount?: number | null
    failureCount?: number | null
    durationMs?: number | null
    externalUrl?: string | null
    verifiedAt?: bigint | null
    updatedAt: bigint
  }
): Promise<VerificationCheckRow> {
  const { summary, command, ...rest } = params
  const row = await prisma.verificationCheck.update({
    where: { id },
    data: {
      ...rest,
      ...(summary !== undefined ? { summary: summary ?? '' } : {}),
      ...(command !== undefined ? { command: command ?? '' } : {}),
    },
  })
  return row as VerificationCheckRow
}

export async function listCriteriaByIssue(
  tenantId: string,
  issueId: string
): Promise<AcceptanceCriterionRow[]> {
  const rows = await prisma.issueAcceptanceCriterion.findMany({
    where: { tenantId, issueId },
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
  })
  return rows as AcceptanceCriterionRow[]
}

export async function retrieveCriterion(
  tenantId: string,
  id: string
): Promise<AcceptanceCriterionRow | null> {
  const row = await prisma.issueAcceptanceCriterion.findFirst({
    where: { id, tenantId },
  })
  return row as AcceptanceCriterionRow | null
}

export async function createCriterion(params: {
  id: string
  tenantId: string
  issueId: string
  description: string
  position: number
  status: string
  createdAt: bigint
  updatedAt: bigint
}): Promise<AcceptanceCriterionRow> {
  const row = await prisma.issueAcceptanceCriterion.create({ data: params })
  return row as AcceptanceCriterionRow
}

export async function updateCriterion(
  id: string,
  params: {
    description?: string
    position?: number
    status?: string
    verifiedAt?: bigint | null
    verifiedByUserId?: string | null
    verifiedByExecutionId?: string | null
    updatedAt: bigint
  }
): Promise<AcceptanceCriterionRow> {
  const row = await prisma.issueAcceptanceCriterion.update({
    where: { id },
    data: params,
  })
  return row as AcceptanceCriterionRow
}

export async function deleteCriterion(id: string): Promise<void> {
  await prisma.issueAcceptanceCriterion.delete({ where: { id } })
}
