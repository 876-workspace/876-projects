import {
  delimitUntrustedExternal,
  formatExternalTracking,
  type ExternalTrackingReference,
} from '@876/projects/external-work-items'
import { formatBrief, formatRunHandoff } from '@876/projects/delivery-brief'
import { getError } from '../../http/errors.js'
import * as developmentLinks from '../development-links/index.js'
import * as docs from '../docs/index.js'
import * as issues from '../issues/index.js'
import * as comments from '../comments/index.js'
import * as reports from './delivery.report-repository.js'
import { reportContract } from '@876/projects/contracts'
import * as tenants from '../tenants/index.js'
import { modelGuidanceForExecution } from '../guidance/guidance.service.js'
import { gateChecks } from './delivery.completion.js'
import * as repository from './delivery.repository.js'
import {
  requireDeliveryEnabled,
  resolveRun,
  type ServiceResult,
} from './delivery.service.js'
import {
  serializeAcceptanceCriterion,
  serializeExecution,
  serializeBrief,
  serializeDecision,
  serializeRunDependency,
  serializeRunStep,
  serializeRun,
  serializeVerification,
  type SerializedAcceptanceCriterion,
  type SerializedExecution,
  type SerializedBrief,
  type SerializedDecision,
  type SerializedRunDependency,
  type SerializedRun,
  type SerializedRunStep,
  type SerializedVerification,
} from './delivery.serializers.js'
import type { SerializedDevelopmentLink } from '../development-links/development-links.serializers.js'
import type { SerializedIssue } from '../issues/issues.serializers.js'
import {
  resolveHardCompletionBlockers,
  resolveFinalizationReadiness,
  resolveTrackingHealth,
} from './delivery.completion.js'
import type {
  CompactRunContext,
  CompletionBlocker,
  TrackingHealthResult,
} from '@876/projects/contracts'
import {
  compactRunContextSchema,
  planWebUrl,
  trackingWarningSchema,
  workIntentSchema,
  effectiveTaskProjection,
} from '@876/projects/contracts'
import * as runTaskService from '../run-tasks/index.js'
import { getPlan } from './delivery.plan-doc-service.js'
import { z } from 'zod'
import {
  buildBriefPhaseContext,
  formatPhaseSection,
  type BriefPhaseContext,
} from './delivery.phase-context.js'

export type RunContextPayload = {
  object: 'projects.run-context'
  externalWorkItems: ExternalTrackingReference[]
  issue: SerializedIssue
  run: SerializedRun
  steps: SerializedRunStep[]
  briefs: SerializedBrief[]
  decisions: SerializedDecision[]
  dependencies: SerializedRunDependency[]
  criteria: SerializedAcceptanceCriterion[]
  checks: SerializedVerification[]
  executions: SerializedExecution[]
  developmentLinks: SerializedDevelopmentLink[]
  verification: {
    openChecks: string[]
    openCriteria: string[]
    failedChecks: string[]
    pendingChecks: string[]
  }
  lifecycle: {
    canTerminate: boolean
    hardBlockers: CompletionBlocker[]
  }
  trackingHealth: TrackingHealthResult
  markdown: string
}

export type CompactRunContextPayload = CompactRunContext

export type BriefContextPayload = {
  comments: comments.SerializedComment[]
  predecessorReport: {
    id: string
    kind: string
    summary: string
    result: string | null
  } | null
  reportContract: ReturnType<typeof reportContract>
  attempts: Array<{
    executionId: string
    attempt: number
    status: string
    processStatus: string | null
    reportStatus: string | null
    continuationNote: string | null
  }>
  object: 'projects.brief-context'
  issue: SerializedIssue
  run: SerializedRun
  brief: SerializedBrief
  step: SerializedRunStep | null
  decisions: SerializedDecision[]
  dependencies: SerializedRunDependency[]
  criteria: SerializedAcceptanceCriterion[]
  checks: SerializedVerification[]
  /** Present only when the Brief belongs to a Plan phase. */
  phase?: BriefPhaseContext
  /** Docs requirements predicted from the Brief's scope paths. */
  docs: docs.BriefDocs
  /** Model guides for the caller's model; present only with Model guidance on. */
  modelGuidance?: Awaited<
    ReturnType<typeof modelGuidanceForExecution>
  >['guidance']
  markdown: string
}

export type RunHandoffPayload = {
  object: 'projects.handoff'
  externalWorkItems: ExternalTrackingReference[]
  issue: SerializedIssue
  run: SerializedRun
  steps: SerializedRunStep[]
  briefs: SerializedBrief[]
  decisions: SerializedDecision[]
  criteria: SerializedAcceptanceCriterion[]
  checks: SerializedVerification[]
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
      error: getError('projects/run-not-found'),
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
    runTaskService.listRunTasks(organizationId, run.id),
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
    planResult.error.code !== 'projects/plan-not-found'
  )
    return { data: null, error: planResult.error }
  const trackingSystemWork = issue.labels.some(
    (label) => label.name === 'tracking-system'
  )
  const runTasks = tasks.data.filter(
    (task) =>
      task.runAttempt !== null &&
      effectiveTaskProjection(task, trackingSystemWork).headlineEligible
  )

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
  const docsDebt = await docs.docsDebtForRun(tenant.id, run.projectId, run.id)
  const completionState = {
    run: { ...run, docsDebt },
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
  // The Tier 1 docs gate only blocks successful completion (finalization
  // readiness). A failed, canceled or interrupted Run can always terminate.
  const canTerminate = blockers.every(
    (blocker) => blocker.kind === 'docs-tier1-gate'
  )
  const pendingChecks = gateChecks(checks)
    .filter((check) => check.status === 'pending')
    .map((check) => check.id)
  const failedChecks = gateChecks(checks)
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
    objectiveMarkdown: step.objectiveMarkdown,
    position: step.position,
  }))

  return {
    data: compactRunContextSchema.parse({
      object: 'projects.compact-run-context',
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
        planId: run.planId,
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
      goal: issue.goal
        ? {
            id: issue.goal.id,
            key: issue.goal.key,
            name: issue.goal.name,
          }
        : null,
      ...(workIntent.success ? { workIntent: workIntent.data } : {}),
      ...(trackingWarnings.success && trackingWarnings.data.length > 0
        ? { trackingWarnings: trackingWarnings.data }
        : {}),
      steps: compactSteps,
      taskCounts,
      executions: executions.map((row) => {
        const execution = serializeExecution(row)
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
        executionId: link.executionId,
      })),
      verification: {
        openChecks: [...pendingChecks, ...failedChecks],
        openCriteria,
        failedChecks,
        pendingChecks,
      },
      lifecycle: {
        readiness: resolveFinalizationReadiness(completionState),
        canTerminate,
        hardBlockers: blockers,
      },
      trackingHealth,
    }),
    error: null,
  }
}

function toBriefInput(brief: SerializedBrief) {
  return {
    kind: brief.kind,
    id: brief.id,
    key: brief.key,
    title: brief.title,
    bodyMarkdown: brief.bodyMarkdown,
    objective: brief.objective,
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
      error: getError('projects/run-not-found'),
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

  const serializedSteps = steps.map(serializeRunStep)
  const docsDebt = await docs.docsDebtForRun(tenant.id, run.projectId, run.id)
  const runWithDocsDebt = { ...run, docsDebt }
  // Tracking v2: completion gating uses hard blockers only.
  // Tracking v2: implementation lifecycle and tracking completeness are
  // separate. Hard blockers decide whether the Run may terminate;
  // trackingHealth reports record completeness without gating termination.
  const completionState = {
    run: runWithDocsDebt,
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
  // The Tier 1 docs gate only blocks successful completion (finalization
  // readiness). A failed, canceled or interrupted Run can always terminate.
  const canTerminate = blockers.every(
    (blocker) => blocker.kind === 'docs-tier1-gate'
  )
  const serializedBriefs = briefs.map(serializeBrief)
  const serializedDecisions = decisions.map(serializeDecision)
  const serializedDependencies = dependencies.map(serializeRunDependency)
  const serializedCriteria = criteria.map(serializeAcceptanceCriterion)
  const serializedChecks = checks.map(serializeVerification)
  const serializedExecutions = executions.map(serializeExecution)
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

  const markdown = formatBrief({
    issue: {
      identifier: issue.identifier,
      title: issue.title,
      description: issue.description,
      descriptionProvenance: issue.descriptionProvenance,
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
      object: 'projects.run-context',
      issue,
      run: serializeRun(run),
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

const workIntentByBriefKind = {
  research: 'investigation',
  design: 'planning',
  plan: 'planning',
  implementation: 'implementation',
  review: 'review',
  verification: 'verification',
  other: 'implementation',
} as const

function formatModelGuidance(
  model: string | null,
  guidance: Awaited<ReturnType<typeof modelGuidanceForExecution>>['guidance']
) {
  return [
    `## Guidance for your model (${model})`,
    guidance
      .map((item) =>
        [
          `- ${item.card.summary}`,
          ...item.card.rules.map((rule) => `  - ${rule}`),
        ].join('\n')
      )
      .join('\n'),
    guidance
      .map(
        (item) =>
          `Read the full text with guidance_get("${item.slug}") if you need it.`
      )
      .join('\n'),
  ].join('\n\n')
}

export async function getBriefContext(
  organizationId: string,
  briefId: string,
  options: { executionId?: string } = {}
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
      error: getError('projects/brief-not-found'),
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

  const serializedBrief = serializeBrief(briefRow)
  const commentResult = await comments.list(organizationId, issue.id, {
    limit: 100,
  })
  if (commentResult.error !== null)
    return { data: null, error: commentResult.error }
  const predecessor = briefRow.predecessorBriefId
    ? await reports.latestFinalReportForBrief(
        tenant.id,
        run.data.id,
        briefRow.predecessorBriefId
      )
    : null
  const predecessorReport = predecessor
    ? {
        id: predecessor.id,
        kind: predecessor.kind,
        summary: predecessor.summary || predecessor.bodyMarkdown.slice(0, 5000),
        result: predecessor.result,
      }
    : null
  const phase = serializedBrief.phaseId
    ? await buildBriefPhaseContext(tenant.id, {
        phaseId: serializedBrief.phaseId,
        runId: run.data.id,
        briefId: briefRow.id,
      })
    : null
  const briefDocs = await docs.briefDocsRequirements(
    tenant.id,
    run.data.projectId,
    run.data.id,
    briefRow.scopePaths
  )
  const attempts = await repository.listBriefAttemptSummaries(
    tenant.id,
    briefRow.id
  )
  const serializedSteps = steps.map(serializeRunStep)
  const serializedBriefs = briefs.map(serializeBrief)
  const serializedDecisions = decisions.map(serializeDecision)
  const serializedDependencies = dependencies.map(serializeRunDependency)
  const serializedCriteria = criteria.map(serializeAcceptanceCriterion)
  const briefChecks = checks
    .map(serializeVerification)
    .filter((check) => check.briefId === briefRow.id || check.briefId === null)
  const step =
    serializedBrief.stepId === null
      ? null
      : (serializedSteps.find(
          (candidate) => candidate.id === serializedBrief.stepId
        ) ?? null)

  const markdown = formatBrief({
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

  const modelGuides = options.executionId
    ? await modelGuidanceForExecution(organizationId, {
        executionId: options.executionId,
        projectId: run.data.projectId,
        workIntent:
          workIntentByBriefKind[
            serializedBrief.kind as keyof typeof workIntentByBriefKind
          ] ?? 'implementation',
      })
    : null

  return {
    data: {
      object: 'projects.brief-context',
      comments: commentResult.data.items,
      predecessorReport,
      reportContract: reportContract(serializedBrief.kind),
      attempts,
      issue,
      run: serializeRun(run.data),
      brief: serializedBrief,
      step,
      decisions: serializedDecisions,
      dependencies: serializedDependencies,
      criteria: serializedCriteria,
      checks: briefChecks,
      ...(phase ? { phase } : {}),
      docs: briefDocs,
      ...(modelGuides?.guidance.length
        ? { modelGuidance: modelGuides.guidance }
        : {}),
      markdown: [
        phase ? formatPhaseSection(phase).slice(0, 6000) : '',
        predecessorReport
          ? `## Predecessor final report\n\n${predecessorReport.kind}: ${predecessorReport.summary}`
          : '',
        commentResult.data.items.length
          ? `## Issue comments\n\n${commentResult.data.items
              .map((comment) =>
                comment.actorType === 'untrusted-external'
                  ? delimitUntrustedExternal(comment.body)
                  : comment.body
              )
              .join('\n\n')
              .slice(0, 3000)}`
          : '',
        docs.formatBriefDocs(briefDocs),
        markdown,
      ]
        .filter(Boolean)
        .join('\n\n')
        .slice(0, 12000)
        .concat(
          modelGuides?.guidance.length
            ? `\n\n${formatModelGuidance(modelGuides.model, modelGuides.guidance)}`
            : ''
        ),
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
      error: getError('projects/run-not-found'),
    }

  const [steps, briefs, decisions, criteria, checks] = await Promise.all([
    repository.listStepsByRun(tenant.id, run.id),
    repository.listBriefsByRun(tenant.id, run.id),
    repository.listDecisionsByRun(tenant.id, run.id),
    repository.listCriteriaByIssue(tenant.id, run.issueId),
    repository.listChecksByRun(tenant.id, run.id),
  ])

  const serializedSteps = steps.map(serializeRunStep)
  const serializedBriefs = briefs.map(serializeBrief)
  const serializedDecisions = decisions.map(serializeDecision)
  const serializedCriteria = criteria.map(serializeAcceptanceCriterion)
  const serializedChecks = checks.map(serializeVerification)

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

  const markdown = formatRunHandoff({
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
      object: 'projects.handoff',
      issue,
      run: serializeRun(run),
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
