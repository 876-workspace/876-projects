import type { Request, Response } from 'express'
import { z } from 'zod'
import {
  acknowledgeExecutionRequestSchema,
  claimExecutionRequestSchema,
  finishExecutionRequestSchema,
  moveExecutionRequestSchema,
  postExecutionRequestSchema,
  releaseExecutionRequestSchema,
} from '@876/projects/contracts'
import { sendProjectsResult } from '../../http/result.js'
import { getActorUserId } from '../../http/session-auth.js'
import * as service from './delivery.execution-request-service.js'

const organization = z.object({ organizationId: z.string().min(1) })
const machineParams = organization.extend({
  machineId: z.string().min(1).max(200),
})
const keyParams = machineParams.extend({ key: z.string().min(1).max(200) })
const requestParams = organization.extend({ key: z.string().min(1).max(200) })
const token = (req: Request) => req.get('x-876-machine-token') ?? null

export async function post(req: Request, res: Response) {
  const { organizationId, machineId } = machineParams.parse(req.params)
  return sendProjectsResult(
    res,
    await service.postRequest(
      organizationId,
      machineId,
      token(req),
      postExecutionRequestSchema.parse(req.body)
    )
  )
}

export async function claim(req: Request, res: Response) {
  const { organizationId, machineId } = machineParams.parse(req.params)
  return sendProjectsResult(
    res,
    await service.claim(
      organizationId,
      machineId,
      token(req),
      claimExecutionRequestSchema.parse(req.body)
    )
  )
}

export async function acknowledge(req: Request, res: Response) {
  const { organizationId, machineId, key } = keyParams.parse(req.params)
  return sendProjectsResult(
    res,
    await service.acknowledge(
      organizationId,
      machineId,
      token(req),
      key,
      acknowledgeExecutionRequestSchema.parse(req.body)
    )
  )
}

export async function release(req: Request, res: Response) {
  const { organizationId, machineId, key } = keyParams.parse(req.params)
  return sendProjectsResult(
    res,
    await service.release(
      organizationId,
      machineId,
      token(req),
      key,
      releaseExecutionRequestSchema.parse(req.body)
    )
  )
}

export async function finish(req: Request, res: Response) {
  const { organizationId, machineId, key } = keyParams.parse(req.params)
  return sendProjectsResult(
    res,
    await service.finish(
      organizationId,
      machineId,
      token(req),
      key,
      finishExecutionRequestSchema.parse(req.body)
    )
  )
}

export async function cancel(req: Request, res: Response) {
  const { organizationId, key } = requestParams.parse(req.params)
  return sendProjectsResult(res, await service.cancel(organizationId, key))
}

export async function move(req: Request, res: Response) {
  const { organizationId, key } = requestParams.parse(req.params)
  return sendProjectsResult(
    res,
    await service.move(
      organizationId,
      key,
      moveExecutionRequestSchema.parse(req.body)
    )
  )
}

export async function board(req: Request, res: Response) {
  const { organizationId } = organization.parse(req.params)
  return sendProjectsResult(
    res,
    await service.board(organizationId, {
      userId: getActorUserId(req, res),
      organizationId,
    })
  )
}

export async function queue(req: Request, res: Response) {
  const { organizationId } = organization.parse(req.params)
  return sendProjectsResult(
    res,
    await service.listQueue(organizationId, {
      userId: getActorUserId(req, res),
      organizationId,
    })
  )
}
