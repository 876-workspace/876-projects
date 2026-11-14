import type { Request, Response } from 'express'
import { z } from 'zod'
import {
  enrollMachineSchema,
  machineHeartbeatSchema,
} from '@876/projects/contracts'
import { sendProjectsResult } from '../../http/result.js'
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
      token(req)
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

export async function fleet(req: Request, res: Response) {
  const { organizationId } = organization.parse(req.params)
  const { machine } = z
    .object({ machine: z.string().min(1).max(200).optional() })
    .parse(req.query)
  return sendProjectsResult(
    res,
    await service.fleetStatus(organizationId, machine)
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

export async function revoke(req: Request, res: Response) {
  const { organizationId, machineId } = machineParams.parse(req.params)
  return sendProjectsResult(
    res,
    await service.revokeMachine(organizationId, machineId)
  )
}
