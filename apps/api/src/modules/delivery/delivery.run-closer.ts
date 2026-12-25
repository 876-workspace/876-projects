/**
 * Who may complete a Run through `run.complete`. A Run's own finalizing root
 * does, as before. Any other session may only when every session of the Run has
 * ended and it is an orchestrator of the same person, or of an organization
 * admin.
 */
import type { Request, Response } from 'express'
import { prisma } from '../../db/index.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import { isAgentRequest } from '../../http/person-attestation.js'
import { isWorkspaceAdmin } from '../../platform/workspace-membership.js'
import { isTerminalExecutionStatus } from './delivery.lifecycle.js'
import { resolveEnabledTenant, resolveRun } from './delivery.service.js'

/** The sessions a request says it comes from; a delegated credential names one. */
export function callerSessionIds(req: Request, res: Response): string[] {
  const delegated = res.locals.projectsDelegation as
    { executionId: string } | undefined
  if (delegated) return [delegated.executionId]
  if (!isAgentRequest(req, res)) return []
  return ['x-876-agent-session', 'x-issue-actor-id'].flatMap((name) => {
    const id = req.header(name)?.trim()
    return id ? [id] : []
  })
}

export type RunCompletionAdmission =
  | {
      error: null
      /** Set when a session off the Run closes it on the server's behalf. */
      closedByExecutionId: string | null
    }
  | { error: ProjectsError; closedByExecutionId: null }

const ASKED = { error: null, closedByExecutionId: null } as const

export async function admitRunCompletion(input: {
  organizationId: string
  runId: string
  finalizingExecutionId: string | undefined
  callerIds: readonly string[]
  /**
   * The person the request itself names. The calling session's Run creator
   * stands in for it, but a Run that sessions join is not always its caller's.
   */
  requestUserId?: string | null
}): Promise<RunCompletionAdmission> {
  const { organizationId, finalizingExecutionId } = input
  const refuse = (error: ProjectsError) => ({
    error,
    closedByExecutionId: null,
  })
  // A request naming no session is a service caller, judged as before.
  if (!input.callerIds.length) return ASKED
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return refuse(tenant.error)
  const tenantId = tenant.data.id
  const callers = await prisma.execution.findMany({
    where: { tenantId, id: { in: [...input.callerIds] } },
    select: {
      id: true,
      runId: true,
      role: true,
      status: true,
      run: { select: { createdByUserId: true } },
    },
  })
  const caller =
    callers.find((row) => row.id === finalizingExecutionId) ??
    input.callerIds
      .map((id) => callers.find((row) => row.id === id))
      .find((row) => row !== undefined)
  if (!caller) return ASKED
  const run = await resolveRun(tenantId, input.runId)
  if (run.error !== null) return refuse(run.error)
  if (
    caller.runId === run.data.id &&
    (finalizingExecutionId ?? caller.id) === caller.id
  )
    return ASKED

  if (
    caller.role !== 'orchestrator' ||
    isTerminalExecutionStatus(caller.status) ||
    (finalizingExecutionId ?? caller.id) !== caller.id
  )
    return refuse(getError('projects/forbidden'))
  const person = input.requestUserId ?? caller.run.createdByUserId
  if (
    !person ||
    (person !== run.data.createdByUserId &&
      (await isWorkspaceAdmin(organizationId, person)) !== true)
  )
    return refuse(getError('projects/forbidden'))
  const running = await prisma.execution.findMany({
    where: {
      tenantId,
      runId: run.data.id,
      status: { in: ['queued', 'running'] },
    },
    select: { id: true },
  })
  if (running.length)
    return refuse(
      getError('projects/completion-blocked', {
        blockers: [{ kind: 'executions', ids: running.map((row) => row.id) }],
      })
    )
  return { error: null, closedByExecutionId: caller.id }
}
