import type { Request, Response } from 'express'
import { z } from 'zod'
import {
  cleanupReportSchema,
  collectionLeaseRequestSchema,
  enrollMachineSchema,
  machineCommandRequestSchema,
  machineHeartbeatSchema,
  machineSessionsQuerySchema,
  machineSessionStatesSchema,
} from '@876/projects/contracts'
import { sendProjectsResult } from '../../http/result.js'
import { getActorUserId } from '../../http/session-auth.js'
import * as service from './delivery.machine-service.js'

const organization = z.object({ organizationId: z.string().min(1) })
const machineParams = organization.extend({
  machineId: z.string().min(1).max(200),
})
const token = (req: Request) => req.get('x-876-machine-token') ?? null

export async function enroll(req: Request, res: Response) {
  const { organizationId } = organization.parse(req.params)
  return sendProjectsResult(
    res,
    await service.enrollMachine(
      organizationId,
      enrollMachineSchema.parse(req.body),
      token(req),
      getActorUserId(req, res)
    )
  )
}

export async function heartbeat(req: Request, res: Response) {
  const { organizationId, machineId } = machineParams.parse(req.params)
  return sendProjectsResult(
    res,
    await service.machineHeartbeat(
      organizationId,
      machineId,
      token(req),
      machineHeartbeatSchema.parse(req.body)
    )
  )
}

export async function sessionStates(req: Request, res: Response) {
  const { organizationId, machineId } = machineParams.parse(req.params)
  return sendProjectsResult(
    res,
    await service.machineSessionStates(
      organizationId,
      machineId,
      token(req),
      machineSessionStatesSchema.parse(req.body)
    )
  )
}

export async function openSessions(req: Request, res: Response) {
  const { organizationId, machineId } = machineParams.parse(req.params)
  return sendProjectsResult(
    res,
    await service.machineOpenSessions(
      organizationId,
      machineId,
      token(req),
      req.query.ended === undefined
        ? null
        : machineSessionsQuerySchema.parse(req.query)
    )
  )
}

export async function fleet(req: Request, res: Response) {
  const { organizationId } = organization.parse(req.params)
  const { machine, includeDisabled } = z
    .object({
      machine: z.string().min(1).max(200).optional(),
      includeDisabled: z.enum(['true', 'false']).optional(),
    })
    .parse(req.query)
  return sendProjectsResult(
    res,
    await service.fleetStatus(
      organizationId,
      machine,
      undefined,
      { userId: getActorUserId(req, res) },
      { includeDisabled: includeDisabled === 'true' }
    )
  )
}

export async function fleetAccounts(req: Request, res: Response) {
  const { organizationId } = organization.parse(req.params)
  const { includeDisabled } = z
    .object({ includeDisabled: z.enum(['true', 'false']).optional() })
    .parse(req.query)
  const result = await service.fleetAccounts(
    organizationId,
    { userId: getActorUserId(req, res) },
    { includeDisabled: includeDisabled === 'true' }
  )
  return sendProjectsResult(
    res,
    result.error
      ? result
      : {
          data: { object: 'fleet_accounts' as const, accounts: result.data },
          error: null,
        }
  )
}

export async function drain(req: Request, res: Response) {
  const { organizationId, machineId } = machineParams.parse(req.params)
  const { draining } = z
    .object({ draining: z.boolean() })
    .strict()
    .parse(req.body)
  return sendProjectsResult(
    res,
    await service.drainMachine(organizationId, machineId, draining)
  )
}

export async function endStuckAgents(req: Request, res: Response) {
  const { organizationId, machineId } = machineParams.parse(req.params)
  return sendProjectsResult(
    res,
    await service.endStuckAgents(organizationId, machineId, {
      userId: getActorUserId(req, res),
    })
  )
}

export async function retire(req: Request, res: Response) {
  const { organizationId, machineId } = machineParams.parse(req.params)
  return sendProjectsResult(
    res,
    await service.retireMachine(organizationId, machineId)
  )
}

export async function revoke(req: Request, res: Response) {
  const { organizationId, machineId } = machineParams.parse(req.params)
  return sendProjectsResult(
    res,
    await service.revokeMachine(organizationId, machineId)
  )
}

/** Who asked: the calling Execution for a worker credential, else the user, else the service. */
function requester(res: Response): string {
  const locals = res.locals as {
    projectsDelegation?: { executionId?: string }
    projectsAuth?: { userId?: string | null; role?: string }
  }
  return (
    locals.projectsDelegation?.executionId ??
    locals.projectsAuth?.userId ??
    locals.projectsAuth?.role ??
    'service'
  )
}

export async function command(req: Request, res: Response) {
  const { organizationId, machineId } = machineParams.parse(req.params)
  return sendProjectsResult(
    res,
    await service.requestMachineCommand(
      organizationId,
      machineId,
      machineCommandRequestSchema.parse(req.body),
      requester(res)
    )
  )
}

export async function runCleanup(req: Request, res: Response) {
  const { organizationId, runId } = organization
    .extend({ runId: z.string().min(1).max(200) })
    .parse(req.params)
  return sendProjectsResult(
    res,
    await service.requestRunCleanup(organizationId, runId, requester(res))
  )
}

export async function cleanupReport(req: Request, res: Response) {
  const { organizationId, machineId } = machineParams.parse(req.params)
  return sendProjectsResult(
    res,
    await service.recordCleanupReport(
      organizationId,
      machineId,
      token(req),
      cleanupReportSchema.parse(req.body)
    )
  )
}

export async function collectionLease(req: Request, res: Response) {
  const { organizationId, machineId } = machineParams.parse(req.params)
  return sendProjectsResult(
    res,
    await service.collectionLease(
      organizationId,
      machineId,
      token(req),
      collectionLeaseRequestSchema.parse(req.body)
    )
  )
}
