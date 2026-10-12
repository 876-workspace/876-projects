import {
  formatExternalTracking,
  type ExternalTrackingReference,
} from '@876/projects/external-work-items'
import {
  formatImplementationBrief,
  formatImplementationHandoff,
} from '@876/projects/delivery-brief'
import { getError } from '../../http/errors.js'
import * as developmentLinks from '../development-links/index.js'
import * as issues from '../issues/index.js'
import * as tenants from '../tenants/index.js'
import * as repository from './delivery.repository.js'
import {
  requireDeliveryEnabled,
  resolveRun,
  type ServiceResult,
} from './delivery.service.js'
import {
  serializeAcceptanceCriterion,
  serializeAgentExecution,
  serializeImplementationBrief,
  serializeImplementationDecision,
  serializeImplementationDependency,
  serializeImplementationStep,
  serializeImplementationRun,
  serializeVerificationCheck,
  type SerializedAcceptanceCriterion,
  type SerializedAgentExecution,
  type SerializedImplementationBrief,
  type SerializedImplementationDecision,
  type SerializedImplementationDependency,
  type SerializedImplementationRun,
  type SerializedImplementationStep,
  type SerializedVerificationCheck,
} from './delivery.serializers.js'
import type { SerializedDevelopmentLink } from '../development-links/development-links.serializers.js'
import type { SerializedIssue } from '../issues/issues.serializers.js'
import {
  resolveHardCompletionBlockers,
  resolveTrackingHealth,
} from './delivery.completion.js'
import type {
  CompactImplementationContext,
  CompletionBlocker,
  TrackingHealthResult,
} from '@876/projects/contracts'
import {
  compactImplementationContextSchema,
  planWebUrl,
  trackingWarningSchema,
  workIntentSchema,
} from '@876/projects/contracts'
import * as implementationTasks from '../implementation-tasks/index.js'
import { getPlan } from './delivery.plan-doc-service.js'
import { z } from 'zod'

export type RunContextPayload = {
  object: 'projects.implementation-context'
  externalWorkItems: ExternalTrackingReference[]
  issue: SerializedIssue
  run: SerializedImplementationRun
  steps: SerializedImplementationStep[]
  briefs: SerializedImplementationBrief[]
  decisions: SerializedImplementationDecision[]
  dependencies: SerializedImplementationDependency[]
  criteria: SerializedAcceptanceCriterion[]
  checks: SerializedVerificationCheck[]
  executions: SerializedAgentExecution[]
  developmentLinks: SerializedDevelopmentLink[]
  verification: {
    openChecks: string[]
    openCriteria: string[]
    failedChecks: string[]
    pendingChecks: string[]
    canComplete: boolean
    blockers: CompletionBlocker[]
  }
  lifecycle: {
    canTerminate: boolean
    hardBlockers: CompletionBlocker[]
  }
  trackingHealth: TrackingHealthResult
  markdown: string
}

export type CompactRunContextPayload = CompactImplementationContext

export type BriefContextPayload = {
  object: 'projects.implementation-brief-context'
  issue: SerializedIssue
  run: SerializedImplementationRun
  brief: SerializedImplementationBrief
  step: SerializedImplementationStep | null
  decisions: SerializedImplementationDecision[]
  dependencies: SerializedImplementationDependency[]
  criteria: SerializedAcceptanceCriterion[]
  checks: SerializedVerificationCheck[]
  markdown: string
}

export type RunHandoffPayload = {
  object: 'projects.implementation-handoff'
  externalWorkItems: ExternalTrackingReference[]
  issue: SerializedIssue
  run: SerializedImplementationRun
  steps: SerializedImplementationStep[]
  briefs: SerializedImplementationBrief[]
  decisions: SerializedImplementationDecision[]
  criteria: SerializedAcceptanceCriterion[]
  checks: SerializedVerificationCheck[]
  markdown: string
}

async function resolveEnabledRunContext(organizationId: string, runId: string) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { tenant: null, error: getError('projects/tenant-not-found') }
  const disabled = await requireDeliveryEnabled(tenant.id)
  if (disabled !== null) return { tenant: null, error: disabled }
  const run = await resolveRun(tenant.id, runId)
  if (run.error !== null) return { tenant: null, error: run.error }
  const issueResult = await issues.retrieve(organizationId, run.data.issueId)
  if (issueResult.error !== null)
    return { tenant: null, error: getError('projects/issue-not-found') }
  return { tenant, run: run.data, issue: issueResult.data, error: null }
}

export async function getCompactRunContext(
  organizationId: string,
  runId: string
): Promise<ServiceResult<CompactRunContextPayload>> {
  const resolved = await resolveEnabledRunContext(organizationId, runId)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const { tenant, run, issue } = resolved
  if (!tenant || !run || !issue)
    return {
      data: null,
      error: getError('projects/implementation-run-not-found'),
    }

  const [
    steps,
    tasks,
    executions,
    criteria,
    checks,
    reports,
    links,
    planResult,
    requirements,
    sessionMetadata,
  ] = await Promise.all([
    repository.listStepsByRun(tenant.id, run.id),
    implementationTasks.listRunTasks(organizationId, run.id),
    repository.listExecutionsByRun(tenant.id, run.id),
    repository.listCriteriaByIssue(tenant.id, run.issueId),
    repository.listChecksByRun(tenant.id, run.id),
    repository.listCompletionReportsByRun(tenant.id, run.id),
    developmentLinks.list(organizationId, run.issueId),
    getPlan(organizationId, run.id, { include_body: false }),
    repository.getCompletionRequirements(tenant.id, run.id, run.projectId, run),
    run.harnessSessionId
      ? repository.getHarnessSessionMetadata(tenant.id, run.harnessSessionId)
      : Promise.resolve(null),
  ])
  if (tasks.error !== null) return { data: null, error: tasks.error }
  if (links.error !== null) return { data: null, error: links.error }
  if (
    planResult.error !== null &&
    planResult.error.code !== 'projects/implementation-plan-not-found'
  )
    return { data: null, error: planResult.error }
  const runTasks = tasks.data.filter((task) => task.runAttempt !== null)

  const taskCounts = {
    total: runTasks.length,
    pending: 0,
    inProgress: 0,
    blocked: 0,
    completed: 0,
    canceled: 0,
    skipped: 0,
    failed: 0,
  }
  for (const task of runTasks) {
    const status = task.runAttempt?.status
    if (!status) continue
    if (status === 'in-progress') taskCounts.inProgress += 1
    else if (status in taskCounts) {
      const key = status as keyof typeof taskCounts
      if (key !== 'total') taskCounts[key] += 1
    }
  }
  // Tracking v2: completion gating uses hard blockers only.
  // Tracking v2: implementation lifecycle and tracking completeness are
  // separate. Hard blockers decide whether the Run may terminate;
  // trackingHealth reports record completeness without gating termination.
  const completionState = {
    run,
    steps,
    taskAttempts: requirements.taskAttempts,
    policy: requirements.policy,
    reconciliation: requirements.reconciliation,
    touchedEntities: requirements.touchedEntities,
    staleBindings: requirements.staleBindings,
    developmentLinks: links.data,
    checks,
    criteria,
    executions,
    reports,
  }
  const blockers = resolveHardCompletionBlockers(completionState)
  const trackingHealth = resolveTrackingHealth(completionState)
  const canTerminate = blockers.length === 0
  const pendingChecks = checks
    .filter((check) => check.status === 'pending')
    .map((check) => check.id)
  const failedChecks = checks
    .filter((check) => check.status === 'failed')
    .map((check) => check.id)
  const openCriteria = criteria
    .filter(
      (criterion) =>
        criterion.status !== 'passed' && criterion.status !== 'waived'
    )
    .map((criterion) => criterion.id)
  const plan = planResult.data
  const sessionRecord =
    sessionMetadata &&
    typeof sessionMetadata === 'object' &&
    !Array.isArray(sessionMetadata)
      ? (sessionMetadata as Record<string, unknown>)
      : {}
  const workIntent = workIntentSchema.safeParse(sessionRecord.workIntent)
  const trackingWarnings = z
    .array(trackingWarningSchema)
    .safeParse(sessionRecord.trackingWarnings)
  const compactSteps = steps.map((step) => ({
    id: step.id,
    key: step.key,
    title: step.title,
    status: step.status,
    goalMarkdown: step.goalMarkdown,
    position: step.position,
  }))

  return {
    data: compactImplementationContextSchema.parse({
      object: 'projects.compact-implementation-context',
      issue: {
        id: issue.id,
        identifier: issue.identifier,
        title: issue.title,
        status: issue.status,
        assigneeUserId: issue.assigneeUserId,
      },
      run: {
        id: run.id,
        number: run.number,
        title: run.title,
        status: run.status,
        strategy: run.strategy,
        harnessSessionId: run.harnessSessionId,
        executionPattern: run.executionPattern,
        baseRevision: run.baseRevision,
        workingBranch: run.workingBranch,
        planPageId: run.planPageId,
        planRevisionId: run.planRevisionId,
      },
      plan: plan
        ? {
            id: plan.id,
            title: plan.title,
            summary: plan.summary,
            status: plan.status,
            revisionCount: plan.revisionCount,
            kind: 'implementation',
            webUrl: planWebUrl(
              run.projectId,
              plan.id,
              process.env.PROJECTS_WEB_URL ??
                process.env.NEXT_PUBLIC_PROJECTS_URL
            ),
          }
        : null,
      projectPhase: issue.milestone
        ? {
            id: issue.milestone.id,
            key: issue.milestone.key,
            name: issue.milestone.name,
          }
        : null,
      ...(workIntent.success ? { workIntent: workIntent.data } : {}),
      ...(trackingWarnings.success && trackingWarnings.data.length > 0
        ? { trackingWarnings: trackingWarnings.data }
        : {}),
      steps: compactSteps,
      phases: compactSteps,
      taskCounts,
      executions: executions.map((row) => {
        const execution = serializeAgentExecution(row)
        return {
          id: execution.id,
          role: execution.role,
          status: execution.status,
          parentExecutionId: execution.parentExecutionId,
          modelKey: execution.modelKey,
          rawModelIdentifier: execution.rawModelIdentifier,
          harnessKey: execution.harnessKey,
          harnessSessionId: execution.harnessSessionId,
          startedAt: execution.startedAt,
          finishedAt: execution.finishedAt,
          summary: execution.reportSummary,
        }
      }),
      developmentLinks: links.data.map((link) => ({
        id: link.id,
        kind: link.kind,
        label: link.label,
        url: link.url,
        state: link.state,
        repositoryId: link.repositoryId,
        executionId: link.agentExecutionId,
      })),
      verification: {
        openChecks: [...pendingChecks, ...failedChecks],
        openCriteria,
        failedChecks,
        pendingChecks,
        // Deprecated: lifecycle termination truth, not verification
        // readiness. Use lifecycle.canTerminate instead.
        canComplete: canTerminate,
        blockers: blockers.map(
          (blocker) => `${blocker.kind}:${blocker.ids.length}`
        ),
      },
      lifecycle: {
        canTerminate,
        hardBlockers: blockers,
      },
      trackingHealth,
    }),
    error: null,
  }
}

function toBriefInput(brief: SerializedImplementationBrief) {
  return {
    id: brief.id,
    key: brief.key,
    title: brief.title,
    bodyMarkdown: brief.bodyMarkdown,
    goal: brief.goal,
    status: brief.status,
    stepId: brief.stepId,
    scopePaths: brief.scopePaths,
    forbiddenPaths: brief.forbiddenPaths,
    recommendedCapability: brief.recommendedCapability,
    position: brief.position,
  }
}

export async function getRunContext(
  organizationId: string,
  runId: string
): Promise<ServiceResult<RunContextPayload>> {
  const resolved = await resolveEnabledRunContext(organizationId, runId)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const { tenant, run, issue } = resolved
  if (!tenant || !run || !issue)
    return {
      data: null,
      error: getError('projects/implementation-run-not-found'),
    }

  const [
    steps,
    briefs,
    decisions,
    dependencies,
    criteria,
    checks,
    executions,
    links,
    reports,
    requirements,
  ] = await Promise.all([
    repository.listStepsByRun(tenant.id, run.id),
    repository.listBriefsByRun(tenant.id, run.id),
    repository.listDecisionsByRun(tenant.id, run.id),
    repository.listDependenciesByRun(tenant.id, run.id),
    repository.listCriteriaByIssue(tenant.id, run.issueId),
    repository.listChecksByRun(tenant.id, run.id),
    repository.listExecutionsByRun(tenant.id, run.id),
    developmentLinks.list(organizationId, run.issueId),
    repository.listCompletionReportsByRun(tenant.id, run.id),
    repository.getCompletionRequirements(tenant.id, run.id, run.projectId, run),
  ])

  const serializedSteps = steps.map(serializeImplementationStep)
  // Tracking v2: completion gating uses hard blockers only.
  // Tracking v2: implementation lifecycle and tracking completeness are
  // separate. Hard blockers decide whether the Run may terminate;
  // trackingHealth reports record completeness without gating termination.
  const completionState = {
    run,
    steps,
    taskAttempts: requirements.taskAttempts,
    policy: requirements.policy,
    reconciliation: requirements.reconciliation,
    touchedEntities: requirements.touchedEntities,
    staleBindings: requirements.staleBindings,
    developmentLinks: links.error === null ? links.data : [],
    checks,
    criteria,
    executions,
    reports,
  }
  const blockers = resolveHardCompletionBlockers(completionState)
  const trackingHealth = resolveTrackingHealth(completionState)
  const canTerminate = blockers.length === 0
  const serializedBriefs = briefs.map(serializeImplementationBrief)
  const serializedDecisions = decisions.map(serializeImplementationDecision)
  const serializedDependencies = dependencies.map(
    serializeImplementationDependency
  )
  const serializedCriteria = criteria.map(serializeAcceptanceCriterion)
  const serializedChecks = checks.map(serializeVerificationCheck)
  const serializedExecutions = executions.map(serializeAgentExecution)
  const serializedLinks = links.error === null ? links.data : []

  const openChecks = serializedChecks
    .filter((check) => check.status === 'pending' || check.status === 'failed')
    .map((check) => check.id)
  const failedChecks = serializedChecks
    .filter((check) => check.status === 'failed')
    .map((check) => check.id)
  const pendingChecks = serializedChecks
    .filter((check) => check.status === 'pending')
    .map((check) => check.id)
  const openCriteria = serializedCriteria
    .filter(
      (criterion) =>
        criterion.status !== 'passed' && criterion.status !== 'waived'
    )
    .map((criterion) => criterion.id)

  const tracking = issue.externalWorkItems ?? []

  const markdown = formatImplementationBrief({
    issue: {
      identifier: issue.identifier,
      title: issue.title,
      description: issue.description,
    },
    run: {
      number: run.number,
      title: run.title,
      status: run.status,
      strategy: run.strategy,
      baseBranch: run.baseBranch,
      workingBranch: run.workingBranch,
      targets: run.targets,
    },
    steps: serializedSteps.map((step) => ({
      id: step.id,
      key: step.key,
      title: step.title,
      descriptionMarkdown: step.descriptionMarkdown,
      status: step.status,
      position: step.position,
    })),
    briefs: serializedBriefs.map(toBriefInput),
    decisions: serializedDecisions.map((decision) => ({
      title: decision.title,
      decisionMarkdown: decision.decisionMarkdown,
      rationaleMarkdown: decision.rationaleMarkdown,
      status: decision.status,
    })),
    dependencies: serializedDependencies.map((dependency) => ({
      fromType: dependency.fromType,
      fromId: dependency.fromId,
      toType: dependency.toType,
      toId: dependency.toId,
    })),
    criteria: serializedCriteria.map((criterion) => ({
      description: criterion.description,
      status: criterion.status,
      position: criterion.position,
    })),
    checks: serializedChecks.map((check) => ({
      name: check.name,
      kind: check.kind,
      level: check.level,
      status: check.status,
      summary: check.summary,
    })),
    developmentLinks: serializedLinks.map((link) => ({
      kind: link.kind,
      url: link.url,
      label: link.label,
      state: link.state,
    })),
  })

  return {
    data: {
      object: 'projects.implementation-context',
      issue,
      run: serializeImplementationRun(run),
      steps: serializedSteps,
      briefs: serializedBriefs,
      decisions: serializedDecisions,
      dependencies: serializedDependencies,
      criteria: serializedCriteria,
      checks: serializedChecks,
      executions: serializedExecutions,
      developmentLinks: serializedLinks,
      verification: {
        openChecks,
        openCriteria,
        failedChecks,
        pendingChecks,
        // Deprecated: lifecycle termination truth, not verification
        // readiness. Use lifecycle.canTerminate instead.
        canComplete: canTerminate,
        blockers,
      },
      lifecycle: {
        canTerminate,
        hardBlockers: blockers,
      },
      trackingHealth,
      externalWorkItems: tracking,
      markdown: [
        markdown,
        `Tracking health: ${trackingHealth.status}`,
        formatExternalTracking(tracking),
      ]
        .filter(Boolean)
        .join('\n\n'),
    },
    error: null,
  }
}

export async function getBriefContext(
  organizationId: string,
  briefId: string
): Promise<ServiceResult<BriefContextPayload>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const disabled = await requireDeliveryEnabled(tenant.id)
  if (disabled !== null) return { data: null, error: disabled }
  const briefRow = await repository.retrieveBrief(tenant.id, briefId)
  if (!briefRow)
    return {
      data: null,
      error: getError('projects/implementation-brief-not-found'),
    }
  const run = await resolveRun(tenant.id, briefRow.runId)
  if (run.error !== null) return run
  const issueResult = await issues.retrieve(organizationId, run.data.issueId)
  if (issueResult.error !== null)
    return { data: null, error: getError('projects/issue-not-found') }
  const issue = issueResult.data

  const [steps, briefs, decisions, dependencies, criteria, checks] =
    await Promise.all([
      repository.listStepsByRun(tenant.id, run.data.id),
      repository.listBriefsByRun(tenant.id, run.data.id),
      repository.listDecisionsByRun(tenant.id, run.data.id),
      repository.listDependenciesByRun(tenant.id, run.data.id),
      repository.listCriteriaByIssue(tenant.id, run.data.issueId),
      repository.listChecksByRun(tenant.id, run.data.id),
    ])

  const serializedBrief = serializeImplementationBrief(briefRow)
  const serializedSteps = steps.map(serializeImplementationStep)
  const serializedBriefs = briefs.map(serializeImplementationBrief)
  const serializedDecisions = decisions.map(serializeImplementationDecision)
  const serializedDependencies = dependencies.map(
    serializeImplementationDependency
  )
  const serializedCriteria = criteria.map(serializeAcceptanceCriterion)
  const briefChecks = checks
    .map(serializeVerificationCheck)
    .filter((check) => check.briefId === briefRow.id || check.briefId === null)
  const step =
    serializedBrief.stepId === null
      ? null
      : (serializedSteps.find(
          (candidate) => candidate.id === serializedBrief.stepId
        ) ?? null)

  const markdown = formatImplementationBrief({
    issue: {
      identifier: issue.identifier,
      title: issue.title,
      description: issue.description,
    },
    run: {
      number: run.data.number,
      title: run.data.title,
      status: run.data.status,
      strategy: run.data.strategy,
      baseBranch: run.data.baseBranch,
      workingBranch: run.data.workingBranch,
      targets: run.data.targets,
    },
    steps: serializedSteps.map((candidate) => ({
      id: candidate.id,
      key: candidate.key,
      title: candidate.title,
      descriptionMarkdown: candidate.descriptionMarkdown,
      status: candidate.status,
      position: candidate.position,
    })),
    briefs: serializedBriefs.map(toBriefInput),
    focusBriefId: serializedBrief.id,
    decisions: serializedDecisions.map((decision) => ({
      title: decision.title,
      decisionMarkdown: decision.decisionMarkdown,
      rationaleMarkdown: decision.rationaleMarkdown,
      status: decision.status,
    })),
    dependencies: serializedDependencies.map((dependency) => ({
      fromType: dependency.fromType,
      fromId: dependency.fromId,
      toType: dependency.toType,
      toId: dependency.toId,
    })),
    criteria: serializedCriteria.map((criterion) => ({
      description: criterion.description,
      status: criterion.status,
      position: criterion.position,
    })),
    checks: briefChecks.map((check) => ({
      name: check.name,
      kind: check.kind,
      level: check.level,
      status: check.status,
      summary: check.summary,
    })),
  })

  return {
    data: {
      object: 'projects.implementation-brief-context',
      issue,
      run: serializeImplementationRun(run.data),
      brief: serializedBrief,
      step,
      decisions: serializedDecisions,
      dependencies: serializedDependencies,
      criteria: serializedCriteria,
      checks: briefChecks,
      markdown,
    },
    error: null,
  }
}

export async function getRunHandoff(
  organizationId: string,
  runId: string
): Promise<ServiceResult<RunHandoffPayload>> {
  const resolved = await resolveEnabledRunContext(organizationId, runId)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const { tenant, run, issue } = resolved
  if (!tenant || !run || !issue)
    return {
      data: null,
      error: getError('projects/implementation-run-not-found'),
    }

  const [steps, briefs, decisions, criteria, checks] = await Promise.all([
    repository.listStepsByRun(tenant.id, run.id),
    repository.listBriefsByRun(tenant.id, run.id),
    repository.listDecisionsByRun(tenant.id, run.id),
    repository.listCriteriaByIssue(tenant.id, run.issueId),
    repository.listChecksByRun(tenant.id, run.id),
  ])

  const serializedSteps = steps.map(serializeImplementationStep)
  const serializedBriefs = briefs.map(serializeImplementationBrief)
  const serializedDecisions = decisions.map(serializeImplementationDecision)
  const serializedCriteria = criteria.map(serializeAcceptanceCriterion)
  const serializedChecks = checks.map(serializeVerificationCheck)

  const openBriefs = serializedBriefs
    .filter(
      (brief) =>
        brief.status === 'draft' ||
        brief.status === 'ready' ||
        brief.status === 'dispatched' ||
        brief.status === 'running'
    )
    .map((brief) => `${brief.key} — ${brief.title} [${brief.status}]`)
  const failingChecks = serializedChecks
    .filter((check) => check.status === 'pending' || check.status === 'failed')
    .map((check) => `${check.name} (${check.kind}/${check.level})`)

  const tracking = issue.externalWorkItems ?? []

  const markdown = formatImplementationHandoff({
    issue: {
      identifier: issue.identifier,
      title: issue.title,
      description: issue.description,
    },
    run: {
      number: run.number,
      title: run.title,
      status: run.status,
      strategy: run.strategy,
      baseBranch: run.baseBranch,
      workingBranch: run.workingBranch,
      targets: run.targets,
    },
    steps: serializedSteps.map((step) => ({
      id: step.id,
      key: step.key,
      title: step.title,
      descriptionMarkdown: step.descriptionMarkdown,
      status: step.status,
      position: step.position,
    })),
    briefs: serializedBriefs.map(toBriefInput),
    decisions: serializedDecisions.map((decision) => ({
      title: decision.title,
      decisionMarkdown: decision.decisionMarkdown,
      rationaleMarkdown: decision.rationaleMarkdown,
      status: decision.status,
    })),
    criteria: serializedCriteria.map((criterion) => ({
      description: criterion.description,
      status: criterion.status,
      position: criterion.position,
    })),
    checks: serializedChecks.map((check) => ({
      name: check.name,
      kind: check.kind,
      level: check.level,
      status: check.status,
      summary: check.summary,
    })),
    openBriefs,
    failingChecks,
  })

  return {
    data: {
      object: 'projects.implementation-handoff',
      issue,
      run: serializeImplementationRun(run),
      steps: serializedSteps,
      briefs: serializedBriefs,
      decisions: serializedDecisions,
      criteria: serializedCriteria,
      checks: serializedChecks,
      externalWorkItems: tracking,
      markdown: [markdown, formatExternalTracking(tracking)]
        .filter(Boolean)
        .join('\n\n'),
    },
    error: null,
  }
}
