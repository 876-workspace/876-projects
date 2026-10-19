import type {
  DevelopmentResumeInput,
  DevelopmentResumeResult,
} from '@876/projects/contracts'
import {
  isActionAuthorized,
  developmentResumeResultSchema,
} from '@876/projects/contracts'
import { getLogger } from '../../platform/logger.js'
import type { ServiceResult } from '../../http/result.js'
import * as sessions from '../harness-sessions/index.js'
import * as issues from '../issues/index.js'
import * as projects from '../projects/index.js'
import { nativeHarnessKey } from '../runtime/index.js'
import * as repository from './delivery.repository.js'
import * as resumeRepository from './development-resume.repository.js'
import { resolveEnabledTenant, retrieveRun } from './delivery.service.js'
import {
  createExecution,
  updateExecution,
  executionRuntimeContinuation,
} from './delivery.execution-service.js'
import { serializeExecution, serializeRun } from './delivery.serializers.js'
import { isTerminalRunStatus } from './delivery.lifecycle.js'
import { deriveExecutionAdmission } from './delivery.admission.service.js'
import { loadResumeContext } from './development-resume.reads.js'
import { resumeDelta, resumeDigest } from './development-resume.context.js'

const log = getLogger('development-resume')

function outcome(
  status: DevelopmentResumeResult['status'],
  code: NonNullable<DevelopmentResumeResult['code']>,
  nextAction: DevelopmentResumeResult['nextAction']
): DevelopmentResumeResult {
  return {
    object: 'projects.development-resume',
    status,
    code,
    blocking: true,
    retryable: false,
    nextAction,
    candidates: [],
    assignment: null,
    runtime: null,
    contextVersion: null,
    contextCompleteness: 'partial',
    delta: false,
    unchanged: [],
    implementationContext: {},
    warnings: [],
    doNotRepeat: [],
  }
}

export async function resumeDevelopment(
  organizationId: string,
  input: DevelopmentResumeInput
): Promise<ServiceResult<DevelopmentResumeResult>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const nativeSessions = await sessions.findNativeSessions(
    tenant.data.id,
    input.nativeSession.sessionId
  )
  const matchingSessions = nativeSessions.filter(
    (session) =>
      session.harnessKey &&
      nativeHarnessKey(session.harnessKey) ===
        nativeHarnessKey(input.nativeSession.harness)
  )
  let runs: Awaited<ReturnType<typeof repository.listRunsByIssue>> = []
  if (input.runId) {
    const run = await retrieveRun(organizationId, input.runId)
    if (run.error?.code === 'projects/run-not-found')
      return {
        data: outcome(
          'not-found',
          'projects/resume-assignment-not-found',
          'select_assignment'
        ),
        error: null,
      }
    if (run.error) return run
    const row = await repository.retrieveRun(tenant.data.id, run.data.id)
    if (row) runs = [row]
  } else if (input.ref) {
    const issue = await issues.retrieve(organizationId, input.ref)
    if (issue.error?.code === 'projects/issue-not-found')
      return {
        data: outcome(
          'not-found',
          'projects/resume-assignment-not-found',
          'select_assignment'
        ),
        error: null,
      }
    if (issue.error) return issue
    const all = await repository.listRunsByIssue(tenant.data.id, issue.data.id)
    runs = all.filter((run) => !isTerminalRunStatus(run.status))
    if (!runs.length && all.length)
      return {
        data: outcome('terminal', 'projects/resume-run-terminal', 'new_run'),
        error: null,
      }
  } else if (input.executionId) {
    const execution = await repository.retrieveExecution(
      tenant.data.id,
      input.executionId
    )
    if (execution) {
      const run = await repository.retrieveRun(tenant.data.id, execution.runId)
      if (run) runs = [run]
    }
  } else {
    if (matchingSessions.length)
      runs = await resumeRepository.findResumeRuns(tenant.data.id, {
        sessionIds: matchingSessions.map((session) => session.id),
      })
    if (!runs.length && input.sourceRef)
      runs = await resumeRepository.findResumeRuns(tenant.data.id, {
        sourceRef: input.sourceRef,
      })
    if (
      !runs.length &&
      !input.sourceRef &&
      input.repositoryId &&
      input.workingBranch
    ) {
      const userIds = [
        ...new Set(
          matchingSessions.flatMap((session) =>
            session.userId ? [session.userId] : []
          )
        ),
      ]
      if (userIds.length) {
        const projectIds = await resumeRepository.resumeRepositoryProjects(
          tenant.data.id,
          input.repositoryId
        )
        runs = await resumeRepository.findResumeRuns(tenant.data.id, {
          projectIds,
          workingBranch: input.workingBranch,
          userIds,
        })
      }
    }
    if (
      !runs.length &&
      !input.sourceRef &&
      !input.repositoryId &&
      !input.workingBranch
    )
      runs = await resumeRepository.findResumeRuns(tenant.data.id, {})
  }
  if (!runs.length)
    return {
      data: outcome(
        'not-found',
        'projects/resume-assignment-not-found',
        'select_assignment'
      ),
      error: null,
    }
  if (runs.length > 1) {
    const result = outcome(
      'ambiguous',
      'projects/resume-assignment-ambiguous',
      'select_assignment'
    )
    result.candidates = runs.map((run) => ({
      runId: run.id,
      issueId: run.issueId,
      number: run.number,
    }))
    log.info({ count: runs.length }, 'resume.ambiguous')
    return { data: result, error: null }
  }
  const run = runs[0]
  if (isTerminalRunStatus(run.status))
    return {
      data: outcome('terminal', 'projects/resume-run-terminal', 'new_run'),
      error: null,
    }
  const issue = await issues.retrieve(organizationId, run.issueId)
  if (issue.error) return issue
  if (
    input.ref &&
    input.ref !== issue.data.id &&
    input.ref !== issue.data.identifier
  )
    return {
      data: outcome(
        'not-found',
        'projects/resume-assignment-not-found',
        'select_assignment'
      ),
      error: null,
    }
  const project = await projects.retrieve(organizationId, run.projectId)
  if (project.error) return project
  const executions = await repository.listExecutionsByRun(
    tenant.data.id,
    run.id
  )
  const eligible = executions.filter(
    (execution) =>
      ['queued', 'running'].includes(execution.status) &&
      (input.executionId
        ? execution.id === input.executionId
        : execution.parentExecutionId === null) &&
      matchingSessions.some(
        (session) => session.id === execution.harnessSessionId
      ) &&
      executionRuntimeContinuation(execution, {
        ...input.runtime,
        harnessKey: execution.harnessKey ?? input.nativeSession.harness,
      }) !== 'successor'
  )
  if (eligible.length > 1)
    return {
      data: outcome(
        'ambiguous',
        'projects/resume-assignment-ambiguous',
        'select_assignment'
      ),
      error: null,
    }
  if (input.executionId && !eligible.length)
    return {
      data: outcome(
        'authorization-required',
        'projects/resume-authorization-required',
        'authorize'
      ),
      error: null,
    }
  let session =
    matchingSessions.find(
      (candidate) => candidate.id === eligible[0]?.harnessSessionId
    ) ??
    matchingSessions.find((candidate) => candidate.projectId === run.projectId)
  if (!session) {
    const created = await sessions.createOrResumeSession(organizationId, {
      projectId: run.projectId,
      harnessKey: input.nativeSession.harness,
      externalSessionId: input.nativeSession.sessionId,
      sourceRef: `resume:${resumeDigest([run.projectId, input.nativeSession])}`,
    })
    if (created.error) return created
    session = created.data.session
  }
  const authorization = await sessions.currentAuthorization(
    organizationId,
    session.id,
    issue.data.id
  )
  if (authorization.error) return authorization
  if (
    !isActionAuthorized(authorization.data.permission, 'implement') &&
    !isActionAuthorized(authorization.data.permission, 'fix')
  )
    return {
      data: outcome(
        'authorization-required',
        'projects/resume-authorization-required',
        'authorize'
      ),
      error: null,
    }
  let execution = eligible[0] ? serializeExecution(eligible[0]) : null
  if (
    execution &&
    executionRuntimeContinuation(eligible[0], {
      ...input.runtime,
      harnessKey: execution.harnessKey ?? input.nativeSession.harness,
    }) === 'refine'
  ) {
    const refined = await updateExecution(organizationId, execution.id, {
      runtime: {
        ...input.runtime,
        harnessKey: execution.harnessKey ?? input.nativeSession.harness,
      },
    })
    if (refined.error) return refined
    execution = refined.data
  }
  const predecessor = executions
    .filter(
      (candidate) =>
        candidate.parentExecutionId === null && candidate.id !== execution?.id
    )
    .sort(
      (a, b) =>
        Number(b.createdAt) - Number(a.createdAt) || b.id.localeCompare(a.id)
    )[0]
  if (!execution) {
    const created = await createExecution(organizationId, run.id, {
      role:
        predecessor?.role === 'orchestrator' ||
        run.executionPattern === 'orchestrated'
          ? 'orchestrator'
          : 'implementer',
      harnessSessionId: session.id,
      harnessKey: input.nativeSession.harness,
      ...(input.runtime
        ? {
            runtime: {
              ...input.runtime,
              harnessKey: input.nativeSession.harness,
            },
          }
        : {}),
      sourceRef: `resume:${resumeDigest([run.id, session.id, input.runtime ?? null, predecessor?.id ?? null])}`,
    })
    if (created.error) return created
    execution = created.data
  }
  if (execution.status === 'queued') {
    // The existing lifecycle transaction fences fresh owners and records takeover lineage.
    const started = await updateExecution(organizationId, execution.id, {
      status: 'running',
    })
    if (started.error?.code === 'projects/invalid-execution-transition')
      return {
        data: outcome(
          'runtime-busy',
          'projects/resume-runtime-busy',
          'wait_for_runtime_owner'
        ),
        error: null,
      }
    if (started.error) return started
    execution = started.data
  }
  const predecessorExecutionId =
    execution.parentExecutionId === null
      ? await resumeRepository.resumeExecutionLineage(
          tenant.data.id,
          run,
          execution.id,
          eligible.length === 0 ? predecessor?.id : undefined
        )
      : null
  const admission = await deriveExecutionAdmission(tenant.data.id, execution.id)
  if (admission.error) return admission
  const live =
    admission.data.state === 'admitted' &&
    admission.data.presenceObservedAt !== null
  const ready = live && admission.data.state === 'admitted'
  const result: DevelopmentResumeResult = {
    ...outcome(
      ready ? 'ready' : 'runtime-repair-required',
      'projects/resume-presence-degraded',
      ready ? 'inspect_repository' : 'runtime_repair'
    ),
    code: ready ? null : 'projects/resume-presence-degraded',
    blocking: !ready,
    assignment: {
      project: {
        id: project.data.id,
        key: project.data.key,
        name: project.data.name,
      },
      run: developmentResumeResultSchema.shape.assignment
        .unwrap()
        .shape.run.parse(serializeRun(run)),
    },
    runtime: {
      authoritative: true,
      harnessSessionId: session.id,
      executionId: execution.id,
      executionStatus: execution.status,
      reusedExecution: eligible.length === 1,
      predecessorExecutionId,
      admission: admission.data.state,
      presence: live ? 'live' : 'offline',
      observedAt: admission.data.presenceObservedAt,
    },
  }
  if (!ready) {
    log.info(
      { runId: run.id, executionId: execution.id },
      'resume.runtime_degraded'
    )
    return { data: result, error: null }
  }
  const context = await loadResumeContext(
    organizationId,
    tenant.data.id,
    run,
    issue.data,
    session.id
  )
  const restored: DevelopmentResumeResult = {
    ...result,
    ...resumeDelta(
      context.sections,
      `${session.id}:${execution.id}`,
      input.knownContextVersion
    ),
    warnings: context.warnings,
    contextCompleteness: Object.values(context.sections).some(
      (section) => !section.authoritative || section.truncated
    )
      ? 'partial'
      : 'complete',
    doNotRepeat: [
      'work-intake',
      'issue-discovery',
      'run-discovery',
      'execution-registration',
      'presence-verification',
      ...(context.sections.plan.authoritative &&
      !context.sections.plan.truncated
        ? ['plan-read']
        : []),
      ...(context.sections.tasks.authoritative &&
      !context.sections.tasks.truncated
        ? ['task-list']
        : []),
    ],
  }
  log.info(
    {
      runId: run.id,
      executionId: execution.id,
      reused: eligible.length === 1,
      truncated: Object.values(context.sections).some(
        (section) => section.truncated
      ),
    },
    'resume.ready'
  )
  return { data: restored, error: null }
}
