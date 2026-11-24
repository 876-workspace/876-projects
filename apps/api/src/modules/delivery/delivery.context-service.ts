import {
  delimitUntrustedExternal,
  formatExternalTracking,
  type ExternalTrackingReference,
} from '@876/projects/external-work-items'
import { formatBrief, formatRunHandoff } from '@876/projects/delivery-brief'
import { extractSections, reportSectionsForKind } from '@876/projects/guidance'
import {
  gatherBriefDecisions,
  workIntentForBriefKind,
} from './delivery.brief-snapshot.js'
import {
  findPreferenceDefinition,
  type ResolvedPreference,
} from '@876/projects/preferences'
import { briefSnapshotSchema, type BriefSnapshot } from '@876/projects'
import { getError } from '../../http/errors.js'
import * as developmentLinks from '../development-links/index.js'
import * as docs from '../docs/index.js'
import * as software from '../software/index.js'
import * as issues from '../issues/index.js'
import * as comments from '../comments/index.js'
import { agentPreferences } from '../preferences/index.js'
import * as reports from './delivery.report-repository.js'
import { reportContract } from '@876/projects/contracts'
import * as tenants from '../tenants/index.js'
import {
  modelGuidanceForExecution,
  type ModelGuidanceDeliveryStatus,
} from '../guidance/guidance.service.js'
import {
  retrieveRevision,
  recordExposure,
} from '../guidance/guidance.repository.js'
import { systemGuidanceSeed } from '@876/projects/guidance'
import { modelGuidanceInlineBudget } from '../../configuration/guidance.js'
import { getLogger } from '../../platform/logger.js'
import {
  findAdoptionUpgradeNotes,
  type AdoptionUpgradeNoteItem,
} from '../releases/index.js'
import { gateChecks } from './delivery.completion.js'

const log = getLogger('delivery-context')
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
  diffBriefRevisions,
  planWebUrl,
  trackingWarningSchema,
  workIntentSchema,
  effectiveTaskProjection,
  type BriefResumeContext,
  type PhaseNoteKind,
} from '@876/projects/contracts'
import {
  fromDbUnixSeconds,
  nullableFromDbUnixSeconds,
} from '../../platform/timestamps.js'
import * as runTaskService from '../run-tasks/index.js'
import {
  bindExecutionToCorrection,
  listCorrectionFindings,
} from '../reviews/index.js'
import { getPlan } from './delivery.plan-doc-service.js'
import { z } from 'zod'
import {
  buildBriefPhaseContext,
  formatPhaseSection,
  type BriefPhaseContext,
} from './delivery.phase-context.js'
import {
  extractDecisionDefault,
  findUnscopedOpenDecisions,
  formatDecisionDisplayId,
  isOpenDecision,
  type OpenDecisionBlocker,
  type RunOpenDecision,
} from './delivery.status-cascade.js'

export type RunContextPayload = {
  object: 'projects.run-context'
  externalWorkItems: ExternalTrackingReference[]
  issue: SerializedIssue
  run: SerializedRun
  steps: SerializedRunStep[]
  briefs: SerializedBrief[]
  decisions: SerializedDecision[]
  openDecisions?: RunOpenDecision[]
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
  known?: docs.KnownContext
  markdown: string
}

export type ExecutionContextPayload = {
  object: 'projects.execution-context'
  execution: SerializedExecution
  run: SerializedRun
  issue: SerializedIssue
  brief: SerializedBrief | null
  step: SerializedRunStep | null
  parentExecution: SerializedExecution | null
  known?: docs.KnownContext
  markdown: string
}

export type CompactRunContextPayload = CompactRunContext

export type BriefContextPayload = {
  resume?: BriefResumeContext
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
    briefRevisionId?: string | null
    briefRevision?: number | null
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
  /** Known documentation, decisions, and undecided questions for the scope paths. */
  known?: docs.KnownContext
  /** Model guides for the caller's model; present only with Model guidance on. */
  modelGuidance?: Awaited<
    ReturnType<typeof modelGuidanceForExecution>
  >['guidance']
  snapshot?: BriefSnapshot | null
  size?: 'small' | 'medium' | 'large' | null
  parent?: {
    id: string
    key: string
    title: string
    sections: Array<{ heading: string; text: string | null }>
  } | null
  sharedRules?: string | null
  bindingDecisions?: Array<{
    id: string
    displayId: string | null
    title: string
    revision: number
    text: string
    supersededBy: { id: string; displayId: string | null } | null
  }>
  dependencyNotes?: Array<{
    briefKey: string
    heading: string
    text: string
  }>
  settings?: ResolvedPreference[]
  upgradeNotes?: AdoptionUpgradeNoteItem[]
  correction?: {
    taskId: string
    description: string
    findings: Array<{
      id: string
      label: string
      severity: string
      category: string
      title: string
      description: string
      requirement?: string
      evidence: Array<Record<string, unknown>>
    }>
  }
  decisionBlockers?: OpenDecisionBlocker[]
  warnings?: string[]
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
  const [docsDebt, docsEnabled] = await Promise.all([
    docs.docsDebtForRun(tenant.id, run.projectId, run.id),
    software.softwareModuleEnabled(tenant.id),
  ])
  const completionState = {
    docsEnabled,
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
  // The docs gate only blocks successful completion (finalization
  // readiness). A failed, canceled or interrupted Run can always terminate.
  const canTerminate = blockers.every(
    (blocker) =>
      blocker.kind === 'docs-gate-contracts' || blocker.kind === 'docs-gate-all'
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
    planDecisions,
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
    run.planId
      ? repository.listDecisionsByScope(tenant.id, { planId: run.planId })
      : Promise.resolve([]),
    repository.listDependenciesByRun(tenant.id, run.id),
    repository.listCriteriaByIssue(tenant.id, run.issueId),
    repository.listChecksByRun(tenant.id, run.id),
    repository.listExecutionsByRun(tenant.id, run.id),
    developmentLinks.list(organizationId, run.issueId),
    repository.listCompletionReportsByRun(tenant.id, run.id),
    repository.getCompletionRequirements(tenant.id, run.id, run.projectId, run),
  ])

  const combinedDecisionsById = new Map<string, (typeof decisions)[number]>()
  for (const decision of decisions) {
    combinedDecisionsById.set(decision.id, decision)
  }
  for (const decision of planDecisions ?? []) {
    if (!combinedDecisionsById.has(decision.id)) {
      combinedDecisionsById.set(decision.id, decision)
    }
  }
  const openDecisions = await findUnscopedOpenDecisions(tenant.id, [
    ...combinedDecisionsById.values(),
  ])
  const openDecisionsMarkdown =
    openDecisions.length > 0
      ? [
          '## Open Decisions',
          'The following open Decision(s) on this Run or Plan are awaiting approval (no Brief is blocked by them):',
          openDecisions
            .map((decision) => {
              const label = decision.displayId
                ? `${decision.displayId} (${decision.decisionId})`
                : decision.decisionId
              return `- ${label} — ${decision.title}. Recorded default: ${decision.defaultChoice || 'none recorded'}`
            })
            .join('\n'),
        ].join('\n\n')
      : ''

  const serializedSteps = steps.map(serializeRunStep)
  const [docsDebt, docsEnabled] = await Promise.all([
    docs.docsDebtForRun(tenant.id, run.projectId, run.id),
    software.softwareModuleEnabled(tenant.id),
  ])
  const known = docsEnabled
    ? await docs.knownForPaths(
        tenant.id,
        run.projectId,
        (await software.listRunChanges(tenant.id, run.id)).flatMap((change) =>
          change.changedPaths.map((entry) => entry.path)
        )
      )
    : undefined
  const runWithDocsDebt = { ...run, docsDebt }
  // Tracking v2: completion gating uses hard blockers only.
  // Tracking v2: implementation lifecycle and tracking completeness are
  // separate. Hard blockers decide whether the Run may terminate;
  // trackingHealth reports record completeness without gating termination.
  const completionState = {
    docsEnabled,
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
  // The docs gate only blocks successful completion (finalization
  // readiness). A failed, canceled or interrupted Run can always terminate.
  const canTerminate = blockers.every(
    (blocker) =>
      blocker.kind === 'docs-gate-contracts' || blocker.kind === 'docs-gate-all'
  )
  const serializedBriefs = briefs.map(serializeBrief)
  const serializedDecisions = decisions.map(serializeDecision)
  const serializedDependencies = dependencies.map(serializeRunDependency)
  const serializedCriteria = criteria.map(serializeAcceptanceCriterion)
  const serializedChecks = checks.map((row) => serializeVerification(row))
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
      bodyMarkdown: decision.bodyMarkdown,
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
      ...(openDecisions.length > 0 ? { openDecisions } : {}),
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
      ...(known ? { known } : {}),
      markdown: [
        openDecisionsMarkdown,
        markdown,
        known ? docs.formatKnown(known) : '',
        `Tracking health: ${trackingHealth.status}`,
        formatExternalTracking(tracking),
      ]
        .filter(Boolean)
        .join('\n\n'),
    },
    error: null,
  }
}

/** A report section that says nothing: empty, "none", "n/a" or a dash. */
function isEmptyNote(text: string): boolean {
  return /^(none|n\/a|nothing|-+)?\.?$/i.test(text.trim())
}

const SIZE_SENTENCES = {
  small:
    'Follow it literally: every step names its file and function; do not make design choices.',
  medium:
    'Design is fixed by its Decisions; make only local choices and record them in your report.',
  large:
    'Work within its Decisions; record every architectural choice you make in your report.',
} as const

function settingsLineFor(preferences: readonly ResolvedPreference[]): string {
  const items: string[] = []
  for (const preference of preferences) {
    const definition = findPreferenceDefinition(preference.key)
    if (
      !definition?.agentVisible ||
      !definition.agentLabel ||
      !definition.display
    )
      continue
    items.push(
      `${definition.agentLabel}: ${definition.display(preference.value)}`
    )
  }
  return items.length ? `Project settings: ${items.join(' · ')}` : ''
}

export async function formatModelGuidance(
  model: string | null,
  guidance: Awaited<ReturnType<typeof modelGuidanceForExecution>>['guidance'],
  options: {
    inlineBudget?: number
    projectId?: string | null
  } = {}
): Promise<{
  markdown: string
  warnings: string[]
  deliveredRevisionIds: string[]
}> {
  const mandatory = guidance.filter((item) => item.enforcement === 'mandatory')
  const compact = guidance.filter((item) => item.enforcement !== 'mandatory')

  const budget = options.inlineBudget ?? modelGuidanceInlineBudget()
  let usedChars = 0
  const warnings: string[] = []
  const deliveredRevisionIds: string[] = []
  const mandatoryBlocks: string[] = []
  const retrievalCall = (item: (typeof guidance)[number]) =>
    `projects_read resource guidance ${JSON.stringify({
      slug: item.slug,
      revision: item.revision,
      projectId: options.projectId ?? undefined,
    })}`

  for (const item of mandatory) {
    let body = (
      await retrieveRevision(item.guidanceId, { id: item.revisionId })
    )?.bodyMarkdown
    if (!body) {
      const seedEntry = systemGuidanceSeed.find(
        (s) =>
          s.artifact.id === item.guidanceId ||
          s.revision.id === item.revisionId ||
          s.artifact.slug === item.slug
      )
      if (seedEntry) body = seedEntry.revision.bodyMarkdown
    }

    const rev = item.revision !== undefined ? item.revision : 1
    const revHeader = `### ${item.slug}@r${rev}`

    if (body !== undefined && usedChars + body.length <= budget) {
      usedChars += body.length
      mandatoryBlocks.push(`${revHeader}\n\n${body}`)
      deliveredRevisionIds.push(item.revisionId)
    } else {
      if (!warnings.includes('MODEL_GUIDANCE_OVERFLOW')) {
        warnings.push('MODEL_GUIDANCE_OVERFLOW')
      }
      mandatoryBlocks.push(
        `${revHeader}\n\nREQUIRED before starting: call ${retrievalCall(item)}`
      )
    }
  }

  const mandatorySection =
    mandatoryBlocks.length > 0
      ? [
          `## Required instructions for your model (${model})`,
          ...mandatoryBlocks,
        ].join('\n\n')
      : ''

  let compactSection = ''
  if (compact.length > 0) {
    compactSection = [
      `## Guidance for your model (${model})`,
      compact
        .map((item) =>
          [
            `- ${item.card.summary}`,
            ...item.card.rules.map((rule) => `  - ${rule}`),
          ].join('\n')
        )
        .join('\n'),
      compact
        .map(
          (item) =>
            `Read the full text with ${retrievalCall(item)} if you need it.`
        )
        .join('\n'),
    ].join('\n\n')
    deliveredRevisionIds.push(
      ...compact.map((item) => item.revisionId).filter(Boolean)
    )
  }

  const sections = [mandatorySection, compactSection].filter(Boolean)
  return {
    markdown: sections.join('\n\n'),
    warnings,
    deliveredRevisionIds,
  }
}

const RESUME_SECTION_LIMITS = {
  briefBody: 1000,
  changed: 380,
  notes: 620,
  lastResult: 340,
  links: 260,
} as const

function clipResumeText(text: string, max: number): string {
  const trimmed = text.trim()
  if (trimmed.length <= max) return trimmed
  return `${trimmed.slice(0, Math.max(0, max - 1)).trimEnd()}…`
}

function buildBriefResumeMarkdown(params: {
  brief: SerializedBrief
  resume: BriefResumeContext
  decisionBlockerCount: number
}): string {
  const { brief, resume } = params
  const briefLines = [
    `## Brief ${brief.key} (r${resume.revision}) — ${brief.title}`,
  ]
  if (resume.isStale) {
    briefLines.push(
      `Notice: Your attempt is pinned to r${resume.revision}; head is now r${resume.latestRevision}. Instructions were not silently replaced.`
    )
  }
  if (params.decisionBlockerCount > 0) {
    briefLines.push(
      `Blocked by ${params.decisionBlockerCount} open Decision(s); see details below.`
    )
  }
  if (brief.objective) {
    briefLines.push(`Objective: ${clipResumeText(brief.objective, 180)}`)
  }
  if (brief.scopePaths.length > 0) {
    briefLines.push(`Scope: ${brief.scopePaths.slice(0, 8).join(', ')}`)
  }
  if (brief.forbiddenPaths.length > 0) {
    briefLines.push(
      `Forbidden: ${brief.forbiddenPaths.slice(0, 8).join(', ')}`
    )
  }
  if (brief.bodyMarkdown.trim()) {
    briefLines.push(
      '',
      clipResumeText(brief.bodyMarkdown, RESUME_SECTION_LIMITS.briefBody)
    )
  }

  const changedLines = ['## Changed since last attempt']
  if (resume.changedSinceLastAttempt) {
    const ch = resume.changedSinceLastAttempt
    const noteLines = ch.revisionNotes.map((n) => `r${n.revision}: ${n.note}`)
    const combined = [ch.summary, ...noteLines].join(' ')
    changedLines.push(clipResumeText(combined, RESUME_SECTION_LIMITS.changed))
  } else {
    changedLines.push('No Brief revision changes since the last attempt.')
  }

  const notesLines = ['## Notes']
  if (resume.notes.length === 0) {
    notesLines.push('No continuation notes or unresolved blockers.')
  } else {
    let used = 0
    for (const note of resume.notes) {
      const revTag = note.briefRevision ? ` · r${note.briefRevision}` : ''
      const stateTag =
        note.kind === 'blocker' && note.resolvedAt === null
          ? ' · unresolved'
          : ''
      const remaining = RESUME_SECTION_LIMITS.notes - used
      if (remaining < 40) break
      const flat = clipResumeText(
        note.bodyMarkdown.replace(/\s+/g, ' '),
        Math.min(280, remaining)
      )
      const line = `- [${note.kind}${revTag}${stateTag}] ${flat}`
      notesLines.push(line)
      used += line.length + 1
    }
  }

  const resultLines = ['## Last result and checks']
  if (resume.lastResult) {
    const lr = resume.lastResult
    const revLabel = lr.briefRevision ? `r${lr.briefRevision}, ` : ''
    const reportPart = lr.reportStatus
      ? ` · report ${lr.reportStatus}${lr.reportResult ? `/${lr.reportResult}` : ''}${lr.reportKind === 'recovery' ? ' (recovery)' : ''}`
      : ''
    const summaryPart = lr.summary
      ? ` — ${clipResumeText(lr.summary.replace(/\s+/g, ' '), 160)}`
      : ''
    resultLines.push(
      clipResumeText(
        `Attempt #${lr.attempt} (${revLabel}${lr.status}${reportPart})${summaryPart}`,
        RESUME_SECTION_LIMITS.lastResult
      )
    )
  } else {
    resultLines.push('No earlier attempts recorded.')
  }
  const { total, passed, failed, pending, items } = resume.checks
  if (total > 0) {
    const notable = items
      .filter((item) => item.status !== 'passed')
      .slice(0, 3)
      .map((item) => `${item.name} [${item.status}]`)
    const suffix = notable.length ? ` (${notable.join('; ')})` : ''
    resultLines.push(
      `Checks: ${passed}/${total} passed, ${failed} failed, ${pending} pending${suffix}.`
    )
  } else {
    resultLines.push('Checks: none recorded.')
  }

  const linkLines = [
    '## Links',
    `- Brief: ${resume.links.briefPath}`,
    `- Revisions: ${resume.links.revisions}`,
    `- Notes: ${resume.links.notes}`,
    `- Reports: ${resume.links.reports}`,
    ...(resume.links.run ? [`- Run: ${resume.links.run}`] : []),
  ]

  return [
    briefLines.join('\n'),
    changedLines.join('\n'),
    notesLines.join('\n'),
    resultLines.join('\n'),
    clipResumeText(linkLines.join('\n'), RESUME_SECTION_LIMITS.links + 60),
  ].join('\n\n')
}

export async function getBriefContext(
  organizationId: string,
  briefId: string,
  options: { executionId?: string; correction?: string } = {}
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
  if (!briefRow.runId)
    return { data: null, error: getError('projects/brief-run-required') }
  const run = await resolveRun(tenant.id, briefRow.runId)
  if (run.error !== null) return run
  const issueResult = await issues.retrieve(organizationId, run.data.issueId)
  if (issueResult.error !== null)
    return { data: null, error: getError('projects/issue-not-found') }
  const issue = issueResult.data

  if (options.correction) {
    if (!options.executionId) {
      return {
        data: null,
        error: getError('projects/invalid-request', {
          description: 'executionId is required with correction.',
        }),
      }
    }
    const bound = await bindExecutionToCorrection(
      organizationId,
      { executionId: options.executionId },
      {
        executionId: options.executionId,
        correctionTaskId: options.correction,
      }
    )
    if (bound.error !== null) {
      return { data: null, error: bound.error }
    }
  }

  const executionRow = options.executionId
    ? await repository.retrieveExecution(tenant.id, options.executionId)
    : null

  let correction: BriefContextPayload['correction'] | undefined
  if (options.executionId || options.correction) {
    const assignedTaskId = executionRow?.taskId ?? options.correction ?? null
    if (assignedTaskId) {
      const taskResult = await runTaskService.retrieveTask(
        organizationId,
        assignedTaskId
      )
      if (
        taskResult.error === null &&
        taskResult.data &&
        taskResult.data.taskClass === 'correction'
      ) {
        const correctionFindings = await listCorrectionFindings(
          tenant.id,
          taskResult.data.id
        )
        const unverifiedFindings = [...correctionFindings]
          .filter(
            (finding) =>
              finding.status !== 'verified' && finding.status !== 'dismissed'
          )
          .sort((a, b) => a.position - b.position)
        if (unverifiedFindings.length > 0) {
          correction = {
            taskId: taskResult.data.id,
            description: taskResult.data.description,
            findings: unverifiedFindings.map((finding) => {
              const rawEvidence = Array.isArray(finding.evidence)
                ? (finding.evidence as Array<Record<string, unknown>>)
                : []
              const criterion = rawEvidence.find(
                (item) =>
                  item &&
                  typeof item === 'object' &&
                  item.kind === 'criterion' &&
                  typeof item.text === 'string'
              )
              const requirement =
                (finding as { requirement?: string | null }).requirement ??
                (criterion ? String(criterion.text) : undefined)
              const description =
                typeof finding.descriptionMarkdown === 'string'
                  ? finding.descriptionMarkdown
                  : typeof (finding as { description?: string }).description ===
                      'string'
                    ? (finding as { description: string }).description
                    : ''
              return {
                id: finding.id,
                label: `F${String(finding.position + 1).padStart(2, '0')}`,
                severity: finding.severity,
                category: finding.category,
                title: finding.title,
                description,
                ...(requirement ? { requirement } : {}),
                evidence: rawEvidence,
              }
            }),
          }
        }
      }
    }
  }

  const [
    steps,
    briefs,
    decisions,
    dependencies,
    criteria,
    checks,
    allRevisions,
    rawBriefNotes,
  ] = await Promise.all([
    repository.listStepsByRun(tenant.id, run.data.id),
    repository.listBriefsByRun(tenant.id, run.data.id),
    repository.listDecisionsByRun(tenant.id, run.data.id),
    repository.listDependenciesByRun(tenant.id, run.data.id),
    repository.listCriteriaByIssue(tenant.id, run.data.issueId),
    repository.listChecksByRun(tenant.id, run.data.id),
    repository.listBriefRevisions
      ? repository.listBriefRevisions(tenant.id, briefRow.id)
      : Promise.resolve([]),
    repository.listBriefNotes
      ? repository.listBriefNotes(
          tenant.id,
          { briefId: briefRow.id, phaseId: briefRow.phaseId ?? null },
          30
        )
      : Promise.resolve([]),
  ])

  // Work 2: a running worker stays pinned to the revision its attempt received;
  // never silently hand it newer revision text.
  const latestRevision = briefRow.currentRevision ?? 1
  const pinnedRevisionRow = executionRow?.briefRevisionId
    ? (allRevisions.find((r) => r.id === executionRow.briefRevisionId) ??
      (repository.retrieveBriefRevision
        ? await repository.retrieveBriefRevision(
            tenant.id,
            executionRow.briefRevisionId
          )
        : null))
    : (allRevisions.find((r) => r.revision === latestRevision) ??
      allRevisions.at(-1) ??
      null)
  const effectiveBriefRow = pinnedRevisionRow
    ? {
        ...briefRow,
        title: pinnedRevisionRow.title,
        objective: pinnedRevisionRow.objective,
        bodyMarkdown: pinnedRevisionRow.bodyMarkdown,
        scopePaths: [...pinnedRevisionRow.scopePaths],
        forbiddenPaths: [...pinnedRevisionRow.forbiddenPaths],
        snapshot: pinnedRevisionRow.snapshot ?? briefRow.snapshot,
      }
    : briefRow
  const attemptRevision = pinnedRevisionRow?.revision ?? latestRevision
  const isStale = latestRevision > attemptRevision

  const serializedBrief = serializeBrief(effectiveBriefRow)
  const commentResult = await comments.list(organizationId, issue.id, {
    limit: 100,
  })
  if (commentResult.error !== null)
    return { data: null, error: commentResult.error }
  // The earlier attempt on this Brief, now that a Brief is revised instead of replaced.
  const predecessor = await reports.latestFinalReportForBrief(
    tenant.id,
    run.data.id,
    briefRow.id
  )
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
  const [briefDocs, docsEnabled] = await Promise.all([
    docs.briefDocsRequirements(
      tenant.id,
      run.data.projectId,
      run.data.id,
      effectiveBriefRow.scopePaths
    ),
    software.softwareModuleEnabled(tenant.id),
  ])
  const known = docsEnabled
    ? await docs.knownForPaths(
        tenant.id,
        run.data.projectId,
        effectiveBriefRow.scopePaths.map(docs.scopeLiteralPrefix)
      )
    : undefined
  const attempts = await repository.listBriefAttemptSummaries(
    tenant.id,
    briefRow.id
  )
  const serializedSteps = steps.map(serializeRunStep)
  const serializedBriefs = briefs.map((candidate) =>
    candidate.id === briefRow.id ? serializedBrief : serializeBrief(candidate)
  )
  const serializedDecisions = decisions.map(serializeDecision)
  const serializedDependencies = dependencies.map(serializeRunDependency)
  const serializedCriteria = criteria.map(serializeAcceptanceCriterion)
  const briefChecks = checks
    .map((row) => serializeVerification(row))
    .filter((check) => check.briefId === briefRow.id || check.briefId === null)
  const step =
    serializedBrief.stepId === null
      ? null
      : (serializedSteps.find(
          (candidate) => candidate.id === serializedBrief.stepId
        ) ?? null)

  // Work 3: compute what changed since the previous attempt, ordered notes
  // (latest continuation first, then unresolved blockers), last result & checks, and links.
  const currentAttemptIndex = options.executionId
    ? attempts.findIndex((item) => item.executionId === options.executionId)
    : -1
  const previousAttempt =
    currentAttemptIndex > 0
      ? attempts[currentAttemptIndex - 1]
      : currentAttemptIndex === -1
        ? attempts.at(-1)
        : undefined
  const previousAttemptReport =
    previousAttempt && repository.retrieveLatestReport
      ? await repository.retrieveLatestReport(
          tenant.id,
          previousAttempt.executionId
        )
      : null

  let changedSinceLastAttempt: BriefResumeContext['changedSinceLastAttempt'] =
    null
  if (
    previousAttempt?.briefRevision != null &&
    previousAttempt.briefRevision !== attemptRevision
  ) {
    const fromRev = allRevisions.find(
      (r) => r.revision === previousAttempt.briefRevision
    )
    const toRev = pinnedRevisionRow ?? {
      revision: attemptRevision,
      title: effectiveBriefRow.title,
      objective: effectiveBriefRow.objective,
      bodyMarkdown: effectiveBriefRow.bodyMarkdown,
      scopePaths: effectiveBriefRow.scopePaths,
      forbiddenPaths: effectiveBriefRow.forbiddenPaths,
    }
    if (fromRev) {
      const diff = diffBriefRevisions(fromRev, toRev)
      const low = Math.min(fromRev.revision, attemptRevision)
      const high = Math.max(fromRev.revision, attemptRevision)
      const revisionNotes = allRevisions
        .filter((r) => r.revision > low && r.revision <= high && r.note?.trim())
        .map((r) => ({ revision: r.revision, note: r.note!.trim() }))
      changedSinceLastAttempt = {
        fromRevision: fromRev.revision,
        toRevision: attemptRevision,
        fieldsChanged: diff.fieldsChanged,
        revisionNotes,
        summary: diff.summary,
      }
    }
  }

  const latestContinuationNote =
    rawBriefNotes.find((n) => n.kind === 'continuation') ??
    rawBriefNotes.find((n) => n.kind === 'checkpoint') ??
    null
  const unresolvedBlockerNotes = rawBriefNotes.filter(
    (n) => n.kind === 'blocker' && n.resolvedAt == null
  )
  const orderedResumeNotes = [
    ...(latestContinuationNote ? [latestContinuationNote] : []),
    ...unresolvedBlockerNotes.filter(
      (n) => n.id !== latestContinuationNote?.id
    ),
  ].map((note) => ({
    id: note.id,
    kind: note.kind as PhaseNoteKind,
    briefRevision: note.briefRevision ?? null,
    resolvedAt: nullableFromDbUnixSeconds(note.resolvedAt ?? null),
    bodyMarkdown: note.bodyMarkdown,
    createdAt: fromDbUnixSeconds(note.createdAt),
  }))

  const lastResult: BriefResumeContext['lastResult'] = previousAttempt
    ? {
        executionId: previousAttempt.executionId,
        attempt: previousAttempt.attempt,
        briefRevision: previousAttempt.briefRevision ?? null,
        status: previousAttempt.status,
        reportId: previousAttemptReport?.id ?? null,
        reportKind: previousAttemptReport?.kind ?? null,
        reportStatus:
          previousAttemptReport?.status ?? previousAttempt.reportStatus ?? null,
        reportResult: previousAttemptReport?.result ?? null,
        summary:
          previousAttemptReport?.summary ||
          previousAttempt.continuationNote ||
          null,
      }
    : predecessorReport
      ? {
          executionId: '',
          attempt: 1,
          briefRevision: null,
          status: predecessorReport.result ?? 'completed',
          reportId: predecessorReport.id,
          reportKind: predecessorReport.kind,
          reportStatus: 'final',
          reportResult: predecessorReport.result,
          summary: predecessorReport.summary,
        }
      : null

  const checksSummary: BriefResumeContext['checks'] = {
    total: briefChecks.length,
    passed: briefChecks.filter((c) => c.status === 'passed').length,
    failed: briefChecks.filter((c) => c.status === 'failed').length,
    pending: briefChecks.filter(
      (c) => c.status === 'pending' || c.status === 'running'
    ).length,
    items: briefChecks.slice(0, 10).map((c) => ({
      id: c.id,
      name: c.name,
      status: c.status,
      result: c.status,
      summary: c.summary || null,
    })),
  }

  const resume: BriefResumeContext = {
    revision: attemptRevision,
    revisionId: pinnedRevisionRow?.id ?? executionRow?.briefRevisionId ?? null,
    latestRevision,
    isStale,
    changedSinceLastAttempt,
    notes: orderedResumeNotes,
    lastResult,
    checks: checksSummary,
    links: {
      briefPath: `/runs/briefs/${briefRow.id}`,
      revisions: `/runs/briefs/${briefRow.id}#revisions`,
      notes: `/runs/briefs/${briefRow.id}#notes`,
      reports: `/runs/briefs/${briefRow.id}#attempts`,
      run: `/runs/${run.data.id}`,
    },
  }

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
      bodyMarkdown: decision.bodyMarkdown,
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
    ...(correction ? { correction } : {}),
  })

  const snapshot = effectiveBriefRow.snapshot
    ? briefSnapshotSchema.catch(null).parse(effectiveBriefRow.snapshot)
    : null
  const size =
    (briefRow.size as 'small' | 'medium' | 'large' | null | undefined) ?? null
  const parentRow = briefRow.parentBriefId
    ? await repository.retrieveBrief(tenant.id, briefRow.parentBriefId)
    : null
  const parent = parentRow
    ? {
        id: parentRow.id,
        key: parentRow.key,
        title: parentRow.title,
        sections: extractSections(
          parentRow.bodyMarkdown,
          briefRow.parentSections ?? []
        ),
      }
    : null
  const sharedRulesBrief = briefs.find(
    (candidate) =>
      candidate.key === 'shared-rules' && candidate.id !== briefRow.id
  )
  const sharedRules = sharedRulesBrief
    ? sharedRulesBrief.bodyMarkdown.slice(0, 20000)
    : null

  const pinnedDecisions = snapshot
    ? snapshot.decisions
    : await gatherBriefDecisions(tenant.id, briefRow)

  const openDecisionBlockerMap = new Map<string, OpenDecisionBlocker>()
  const considerOpenDecision = (
    decision: {
      id: string
      number?: number | null
      title: string
      kind?: string | null
      status: string
      bodyMarkdown?: string | null
    },
    reason: OpenDecisionBlocker['reason']
  ) => {
    if (openDecisionBlockerMap.has(decision.id) || !isOpenDecision(decision)) {
      return
    }
    openDecisionBlockerMap.set(decision.id, {
      decisionId: decision.id,
      displayId: formatDecisionDisplayId(decision.number),
      title: decision.title,
      defaultChoice: extractDecisionDefault(decision),
      reason,
    })
  }
  const loadedDecisionsById = new Map<
    string,
    {
      id: string
      number?: number | null
      title: string
      kind?: string | null
      status: string
      bodyMarkdown?: string | null
    }
  >()
  for (const decision of decisions) {
    loadedDecisionsById.set(decision.id, decision)
    if (briefRow.phaseId && decision.phaseId === briefRow.phaseId) {
      considerOpenDecision(decision, 'phase')
    } else if (briefRow.stepId && decision.stepId === briefRow.stepId) {
      considerOpenDecision(decision, 'step')
    }
  }
  if (briefRow.phaseId) {
    const phaseDecisions =
      (await repository.listDecisionsByScope(tenant.id, {
        phaseId: briefRow.phaseId,
      })) ?? []
    for (const decision of phaseDecisions) {
      loadedDecisionsById.set(decision.id, decision)
      considerOpenDecision(decision, 'phase')
    }
  }
  const refTargetPairs: Array<
    ['brief' | 'phase', string, OpenDecisionBlocker['reason']]
  > = [['brief', briefRow.id, 'reference']]
  if (briefRow.phaseId) {
    refTargetPairs.push(['phase', briefRow.phaseId, 'phase'])
  }
  const refLists = await Promise.all(
    refTargetPairs.map(async ([targetType, targetId, reason]) => ({
      reason,
      refs:
        (await repository.listReferencesToTarget(
          tenant.id,
          targetType,
          targetId
        )) ?? [],
    }))
  )
  const refReasonByDecisionId = new Map<string, OpenDecisionBlocker['reason']>()
  for (const { reason, refs } of refLists) {
    for (const ref of refs) {
      if (
        openDecisionBlockerMap.has(ref.decisionId) ||
        refReasonByDecisionId.has(ref.decisionId)
      ) {
        continue
      }
      const alreadyLoaded = loadedDecisionsById.get(ref.decisionId)
      if (alreadyLoaded) {
        considerOpenDecision(alreadyLoaded, reason)
      } else {
        refReasonByDecisionId.set(ref.decisionId, reason)
      }
    }
  }
  if (refReasonByDecisionId.size > 0) {
    const missingIds = [...refReasonByDecisionId.keys()]
    const referencedDecisions = await repository.listDecisionsByIds(
      tenant.id,
      missingIds
    )
    for (const dec of referencedDecisions) {
      const reason = refReasonByDecisionId.get(dec.id)
      if (reason) considerOpenDecision(dec, reason)
    }
  }
  const decisionBlockers = [...openDecisionBlockerMap.values()].sort(
    (a, b) =>
      (a.displayId ?? a.decisionId).localeCompare(
        b.displayId ?? b.decisionId
      ) || a.decisionId.localeCompare(b.decisionId)
  )
  const decisionBlockerWarnings = decisionBlockers.map((blocker) => {
    const label = blocker.displayId
      ? `${blocker.displayId} (${blocker.decisionId})`
      : blocker.decisionId
    return `Blocked waiting on open Decision ${label}: ${blocker.title}. Recorded default: ${blocker.defaultChoice || 'none recorded'}`
  })
  const decisionBlockersMarkdown =
    decisionBlockers.length > 0
      ? [
          '## Blocked by open Decisions',
          'This Brief is waiting on the following open Decision(s). Do not proceed on the blocked part until accepted; other parts may proceed.',
          decisionBlockers
            .map((blocker) => {
              const label = blocker.displayId
                ? `${blocker.displayId} (${blocker.decisionId})`
                : blocker.decisionId
              return `- ${label} — ${blocker.title}. Recorded default: ${blocker.defaultChoice || 'none recorded'}`
            })
            .join('\n'),
        ].join('\n\n')
      : ''

  const bindingDecisions: NonNullable<BriefContextPayload['bindingDecisions']> =
    []
  for (const pin of pinnedDecisions) {
    const decRow = await repository.retrieveDecision(tenant.id, pin.id)
    if (!decRow) continue
    const dec = serializeDecision(decRow)
    let supersededBy: { id: string; displayId: string | null } | null = null
    if (dec.status === 'superseded' && dec.supersededById) {
      const supRow = await repository.retrieveDecision(
        tenant.id,
        dec.supersededById
      )
      if (supRow) {
        const sup = serializeDecision(supRow)
        supersededBy = {
          id: sup.id,
          displayId: sup.displayId ?? null,
        }
      }
    }
    // Show the revision the Brief is pinned to, not the current text.
    const pinnedRevision = (
      await repository.listDecisionRevisions(tenant.id, dec.id)
    ).find((revision) => revision.revision === pin.revision)
    bindingDecisions.push({
      id: dec.id,
      displayId: dec.displayId ?? pin.displayId ?? null,
      title: pinnedRevision?.title ?? dec.title,
      revision: pin.revision,
      text: (
        pinnedRevision?.bodyMarkdown ??
        dec.bodyMarkdown ??
        ''
      ).slice(0, 1000),
      supersededBy,
    })
  }

  const implSections = reportSectionsForKind('implementation').sections
  const noteTargets = (['not-done', 'handoff'] as const)
    .map((key) => implSections.find((s) => s.key === key))
    .filter((s): s is NonNullable<typeof s> => s !== undefined)
  const dependencyBriefIds = serializedDependencies
    .filter(
      (dep) =>
        dep.fromType === 'brief' &&
        dep.fromId === briefRow.id &&
        dep.toType === 'brief'
    )
    .map((dep) => dep.toId)
  const dependencyNotes: NonNullable<BriefContextPayload['dependencyNotes']> =
    []
  for (const depBriefId of dependencyBriefIds) {
    const depBrief =
      briefs.find((b) => b.id === depBriefId) ??
      (await repository.retrieveBrief(tenant.id, depBriefId))
    if (!depBrief) continue
    const depReport = await reports.latestFinalReportForBrief(
      tenant.id,
      run.data.id,
      depBrief.id
    )
    if (!depReport?.bodyMarkdown) continue
    for (const target of noteTargets) {
      const extracted = extractSections(depReport.bodyMarkdown, [
        target.heading,
        ...target.synonyms,
      ])
      const found = extracted.find((item) => item.text !== null)
      if (found && found.text !== null && !isEmptyNote(found.text)) {
        dependencyNotes.push({
          briefKey: depBrief.key,
          heading: target.heading,
          text: found.text.slice(0, 1500),
        })
      }
    }
  }

  const settings =
    snapshot?.preferences ??
    (await agentPreferences(organizationId, run.data.projectId))
  const upgradeNotes = await findAdoptionUpgradeNotes(
    tenant.id,
    issue.id,
    issue.releaseId ?? null
  )
  const upgradeNotesBlock =
    upgradeNotes.length > 0
      ? [
          '## Producer upgrade notes',
          upgradeNotes
            .map((item) => {
              const parts = [`### ${item.unit} ${item.version}`]
              if (item.upgradeMarkdown) parts.push(item.upgradeMarkdown)
              if (item.breakingEntries.length > 0) {
                parts.push(
                  item.breakingEntries
                    .map((entry) =>
                      entry.migration
                        ? `- Breaking: ${entry.summary} Migration: ${entry.migration}`
                        : `- Breaking: ${entry.summary}`
                    )
                    .join('\n')
                )
              }
              return parts.join('\n\n')
            })
            .join('\n\n'),
        ]
          .join('\n\n')
          .slice(0, 4000)
      : ''
  const settingsLine = settingsLineFor(settings)
  const contextBlocks = [
    size ? `## Size\n\nThis Brief is ${size}. ${SIZE_SENTENCES[size]}` : '',
    parent
      ? [
          '## Parent Brief',
          `${parent.key} "${parent.title}". This Brief implements these sections of it:`,
          ...parent.sections.map(
            (section) =>
              `### ${section.heading}\n\n${
                section.text ??
                'Section not found in the parent Brief; ask the orchestrator.'
              }`
          ),
        ].join('\n\n')
      : '',
    sharedRules ? `## Shared rules\n\n${sharedRules}` : '',
    bindingDecisions.length
      ? [
          '## Binding Decisions',
          bindingDecisions
            .map(
              (decision) =>
                `- ${decision.displayId ?? decision.id} ${decision.title} (revision ${decision.revision}): ${decision.text}${
                  decision.supersededBy
                    ? ` Superseded by ${decision.supersededBy.displayId ?? decision.supersededBy.id}; ask the orchestrator before relying on it.`
                    : ''
                }`
            )
            .join('\n'),
        ].join('\n\n')
      : '',
    dependencyNotes.length
      ? [
          '## From earlier phases',
          dependencyNotes
            .map((note) => `- ${note.briefKey}: ${note.heading}: ${note.text}`)
            .join('\n'),
        ].join('\n\n')
      : '',
    upgradeNotesBlock,
    settingsLine ? `## Settings for this Brief\n\n${settingsLine}` : '',
  ].filter(Boolean)

  const modelGuides = options.executionId
    ? await modelGuidanceForExecution(organizationId, {
        executionId: options.executionId,
        projectId: run.data.projectId,
        workIntent: workIntentForBriefKind(serializedBrief.kind),
      })
    : null

  let modelGuidanceText = ''
  let modelGuidanceWarnings: string[] = []

  if (modelGuides) {
    if (modelGuides.status === 'delivered') {
      const formatted = await formatModelGuidance(
        modelGuides.model,
        modelGuides.guidance,
        { projectId: run.data.projectId }
      )
      modelGuidanceText = formatted.markdown
      modelGuidanceWarnings = formatted.warnings

      if (options.executionId && formatted.deliveredRevisionIds.length > 0) {
        try {
          await recordExposure(
            options.executionId,
            formatted.deliveredRevisionIds,
            'brief_context',
            run.data.harnessKey ?? undefined
          )
        } catch (err) {
          log.warn('Failed to record guidance exposure for brief context', {
            executionId: options.executionId,
            error: err,
          })
        }
      }
    } else if (
      modelGuides.status === 'unresolved' ||
      modelGuides.status === 'failed'
    ) {
      modelGuidanceText = `Model guidance unavailable (${modelGuides.status}); call projects_context with your model if guidance is required.`
    }
  }

  const staleWarnings = isStale
    ? [
        `Your attempt is pinned to r${attemptRevision}, while Brief ${serializedBrief.key} head is now r${latestRevision}. Instructions were not silently replaced.`,
      ]
    : []
  const allWarnings = [
    ...new Set([
      ...staleWarnings,
      ...decisionBlockerWarnings,
      ...modelGuidanceWarnings,
    ]),
  ]
  const resumeMarkdown = buildBriefResumeMarkdown({
    brief: serializedBrief,
    resume,
    decisionBlockerCount: decisionBlockers.length,
  })

  return {
    data: {
      object: 'projects.brief-context',
      resume,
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
      ...(known ? { known } : {}),
      ...(modelGuides?.guidance.length
        ? { modelGuidance: modelGuides.guidance }
        : {}),
      ...(decisionBlockers.length > 0 ? { decisionBlockers } : {}),
      ...(allWarnings.length > 0 ? { warnings: allWarnings } : {}),
      snapshot,
      size,
      parent,
      sharedRules,
      bindingDecisions,
      dependencyNotes,
      settings,
      ...(upgradeNotes.length > 0 ? { upgradeNotes } : {}),
      ...(correction ? { correction } : {}),
      markdown: [
        resumeMarkdown,
        decisionBlockersMarkdown,
        [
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
          known ? docs.formatKnown(known) : '',
          docs.formatBriefDocs(briefDocs),
          markdown,
        ]
          .filter(Boolean)
          .join('\n\n')
          .slice(0, 12000),
        ...contextBlocks,
        modelGuidanceText,
      ]
        .filter(Boolean)
        .join('\n\n'),
    },
    error: null,
  }
}

export async function getExecutionContext(
  organizationId: string,
  executionId: string
): Promise<ServiceResult<ExecutionContextPayload>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const disabled = await requireDeliveryEnabled(tenant.id)
  if (disabled !== null) return { data: null, error: disabled }
  const executionRow = await repository.retrieveExecution(
    tenant.id,
    executionId
  )
  if (!executionRow)
    return {
      data: null,
      error: getError('projects/execution-not-found'),
    }
  const run = await resolveRun(tenant.id, executionRow.runId)
  if (run.error !== null) return run
  const issueResult = await issues.retrieve(organizationId, run.data.issueId)
  if (issueResult.error !== null)
    return { data: null, error: getError('projects/issue-not-found') }
  const issue = issueResult.data

  const [briefRow, steps, parentExecutionRow, docsEnabled] = await Promise.all([
    executionRow.briefId
      ? repository.retrieveBrief(tenant.id, executionRow.briefId)
      : Promise.resolve(null),
    executionRow.stepId
      ? repository.listStepsByRun(tenant.id, run.data.id)
      : Promise.resolve([]),
    executionRow.parentExecutionId
      ? repository.retrieveExecution(tenant.id, executionRow.parentExecutionId)
      : Promise.resolve(null),
    software.softwareModuleEnabled(tenant.id),
  ])

  const serializedExecution = serializeExecution(executionRow)
  const serializedRun = serializeRun(run.data)
  const serializedBrief = briefRow ? serializeBrief(briefRow) : null
  const serializedStep =
    executionRow.stepId === null
      ? null
      : (steps
          .map(serializeRunStep)
          .find((candidate) => candidate.id === executionRow.stepId) ?? null)
  const serializedParent = parentExecutionRow
    ? serializeExecution(parentExecutionRow)
    : null

  let known: docs.KnownContext | undefined
  if (docsEnabled) {
    const paths = briefRow
      ? briefRow.scopePaths.map(docs.scopeLiteralPrefix)
      : (await software.listRunChanges(tenant.id, run.data.id)).flatMap(
          (change) => change.changedPaths.map((entry) => entry.path)
        )
    known = await docs.knownForPaths(tenant.id, run.data.projectId, paths)
  }

  const summaryLines = [
    `# Execution ${serializedExecution.id} (${serializedExecution.role})`,
    `Issue: ${issue.identifier} — ${issue.title}`,
    `Run #${serializedRun.number}: ${serializedRun.title} [${serializedRun.status}]`,
    serializedBrief
      ? `Brief: ${serializedBrief.key} — ${serializedBrief.title}`
      : '',
    serializedStep
      ? `Step: ${serializedStep.key} — ${serializedStep.title}`
      : '',
  ].filter(Boolean)

  return {
    data: {
      object: 'projects.execution-context',
      execution: serializedExecution,
      run: serializedRun,
      issue,
      brief: serializedBrief,
      step: serializedStep,
      parentExecution: serializedParent,
      ...(known ? { known } : {}),
      markdown: [summaryLines.join('\n'), known ? docs.formatKnown(known) : '']
        .filter(Boolean)
        .join('\n\n'),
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
  const serializedChecks = checks.map((row) => serializeVerification(row))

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
      bodyMarkdown: decision.bodyMarkdown,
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
