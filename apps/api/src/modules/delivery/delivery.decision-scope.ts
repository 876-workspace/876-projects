import { getError, type ProjectsError } from '../../http/errors.js'
import * as repository from './delivery.repository.js'

export type DecisionScope = {
  runId: string | null
  planId: string | null
  phaseId: string | null
}

/**
 * A Decision must belong to a Run, a Plan or a phase. Run-scoped Decisions may
 * also name the Plan or phase they concern.
 */
export function assertDecisionScope(scope: {
  runId?: string | null
  planId?: string | null
  phaseId?: string | null
}): ProjectsError | null {
  if (scope.runId || scope.planId || scope.phaseId) return null
  return getError('projects/invalid-request', {
    description: 'A decision needs a runId, planId or phaseId.',
  })
}

/**
 * Resolves the requested plan/phase against the tenant and, when a Run is
 * given, its Project. A phase implies its Plan; naming both must agree.
 */
export async function resolveDecisionScope(
  tenantId: string,
  input: {
    runId?: string | null
    runProjectId?: string | null
    planId?: string | null
    phaseId?: string | null
  }
): Promise<
  { data: DecisionScope; error: null } | { data: null; error: ProjectsError }
> {
  const missing = assertDecisionScope(input)
  if (missing) return { data: null, error: missing }
  let planId = input.planId ?? null
  const phaseId = input.phaseId ?? null
  let projectId: string | null = null
  if (phaseId) {
    const phase = await repository.retrievePlanPhase(tenantId, phaseId)
    if (!phase)
      return { data: null, error: getError('projects/plan-phase-not-found') }
    if (planId && planId !== phase.planId)
      return {
        data: null,
        error: getError('projects/invalid-request', {
          param: 'planId',
          description: 'The phase belongs to a different plan.',
        }),
      }
    planId = phase.planId
    projectId = phase.projectId
  } else if (planId) {
    const plan = await repository.retrievePlanScope(tenantId, planId)
    if (!plan) return { data: null, error: getError('projects/plan-not-found') }
    projectId = plan.projectId
  }
  if (input.runId && projectId && input.runProjectId !== projectId)
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description: 'The run and the plan must belong to the same project.',
      }),
    }
  return {
    data: { runId: input.runId ?? null, planId, phaseId },
    error: null,
  }
}
