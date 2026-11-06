import { getError, type ProjectsError } from '../../http/errors.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as tenants from '../tenants/index.js'
import * as repository from './team-workflow.repository.js'
import type { WorkflowActor } from './team-workflow.repository.js'
import type {
  CreateWorkflowStateBody,
  UpdateWorkflowStateBody,
} from './work-structure.schemas.js'
import {
  serializeWorkflowState,
  type SerializedWorkflowState,
} from './work-structure.serializers.js'

type Result<T> = { data: T; error: null } | { data: null; error: ProjectsError }

const failureCodes = {
  'team-not-customized': 'projects/team-workflow-not-customized',
  'key-taken': 'projects/workflow-state-key-taken',
  'state-not-found': 'projects/workflow-state-not-found',
  'default-required': 'projects/default-workflow-state-required',
  'last-state': 'projects/workflow-state-required',
  'replacement-required': 'projects/workflow-state-replacement-required',
  'replacement-invalid': 'projects/workflow-state-replacement-invalid',
  'invalid-order': 'projects/invalid-request',
} as const

const categories = ['triage', 'backlog', 'unstarted', 'started', 'completed', 'canceled']

function now() {
  return toDbUnixSeconds(nowUnixSeconds())
}

async function run<T>(
  organizationId: string,
  work: (tenantId: string) => Promise<T>
): Promise<Result<T>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant) return { data: null, error: getError('projects/tenant-not-found') }
  try {
    return { data: await work(tenant.id), error: null }
  } catch (error) {
    if (error instanceof repository.TeamWorkflowError)
      return { data: null, error: getError(failureCodes[error.failure]) }
    throw error
  }
}

function serializeAll(
  rows: Parameters<typeof serializeWorkflowState>[0][]
): SerializedWorkflowState[] {
  return [...rows]
    .sort(
      (a, b) =>
        categories.indexOf(a.category) - categories.indexOf(b.category) ||
        a.position - b.position ||
        a.key.localeCompare(b.key)
    )
    .map(serializeWorkflowState)
}

/** Team-owned states only; empty when the Team still uses the tenant defaults. */
export function listTeamWorkflowStates(organizationId: string, teamId: string) {
  return run(organizationId, async (tenantId) =>
    serializeAll(await repository.listTeamStates(tenantId, teamId))
  )
}

export function customizeTeamWorkflow(organizationId: string, teamId: string) {
  return run(organizationId, async (tenantId) =>
    serializeAll(await repository.customizeTeamStates(tenantId, teamId, now()))
  )
}

export function createTeamWorkflowState(
  organizationId: string,
  teamId: string,
  body: CreateWorkflowStateBody
) {
  return run(organizationId, async (tenantId) =>
    serializeWorkflowState(
      await repository.createTeamState(tenantId, teamId, body, now())
    )
  )
}

export function updateTeamWorkflowState(
  organizationId: string,
  teamId: string,
  id: string,
  body: Omit<UpdateWorkflowStateBody, 'category'>
) {
  return run(organizationId, async (tenantId) =>
    serializeWorkflowState(
      await repository.updateTeamState(tenantId, teamId, id, body, now())
    )
  )
}

export function reorderTeamWorkflowStates(
  organizationId: string,
  teamId: string,
  stateIds: string[]
) {
  return run(organizationId, async (tenantId) =>
    serializeAll(
      await repository.reorderTeamStates(tenantId, teamId, stateIds, now())
    )
  )
}

export function archiveTeamWorkflowState(
  organizationId: string,
  teamId: string,
  id: string,
  replacementStateId: string | undefined,
  actor: WorkflowActor
) {
  return run(organizationId, async (tenantId) => {
    const { moved } = await repository.archiveTeamState(
      tenantId,
      teamId,
      id,
      replacementStateId ?? null,
      actor,
      now()
    )
    return {
      object: 'projects.workflow-state' as const,
      id,
      archived: true as const,
      movedIssueCount: moved,
    }
  })
}

/** Ensures the Team has a triage-category state; call inside the locked Team transaction that enables triage. */
export function ensureTeamTriageState(
  ...args: Parameters<typeof repository.ensureTeamTriageState>
) {
  return repository.ensureTeamTriageState(...args)
}
