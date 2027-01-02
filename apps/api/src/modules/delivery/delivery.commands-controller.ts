import {
  ackDaemonCommandSchema,
  cancelExecutionInputSchema,
  relaunchExecutionInputSchema,
  reportDaemonCommandResultSchema,
  submitDelegateStartSchema,
  submitHeavyJobSchema,
} from '@876/projects/contracts'
import type { Request, Response } from 'express'
import { z } from 'zod'
import { sendProjectsList, sendProjectsResult } from '../../http/result.js'
import { personProof } from '../agent-sessions/agent-session.access.js'
import * as service from './delivery.commands-service.js'

const organizationParamsSchema = z.object({ organizationId: z.string().min(1) })
const commandParamsSchema = z.object({
  organizationId: z.string().min(1),
  commandId: z.string().min(1),
})
const executionParamsSchema = z.object({
  organizationId: z.string().min(1),
  executionId: z.string().min(1),
})
const machineCommandsQuerySchema = z.object({
  machineId: z.string().trim().min(1),
})

const machineToken = (req: Request) => req.get('x-876-machine-token') ?? null

const callerExecutionId = (res: Response): string | undefined =>
  (res.locals.projectsDelegation as { executionId?: string } | undefined)
    ?.executionId

export async function submitDaemonCommand(req: Request, res: Response) {
  const { organizationId } = organizationParamsSchema.parse(req.params)
  const body =
    (req.body as { kind?: unknown } | undefined)?.kind === 'delegate_start'
      ? submitDelegateStartSchema.parse(req.body)
      : submitHeavyJobSchema.parse(req.body)
  return sendProjectsResult(
    res,
    await service.submitDaemonCommand(
      organizationId,
      body,
      callerExecutionId(res)
    ),
    201
  )
}

export async function listMachineCommands(req: Request, res: Response) {
  const { organizationId } = organizationParamsSchema.parse(req.params)
  const { machineId } = machineCommandsQuerySchema.parse(req.query)
  return sendProjectsList(
    res,
    await service.listMachineCommands(
      organizationId,
      machineId,
      machineToken(req)
    ),
    `/v1/organizations/${organizationId}/delivery/daemon/commands`
  )
}

export async function retrieveDaemonCommand(req: Request, res: Response) {
  const { organizationId, commandId } = commandParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.retrieveDaemonCommand(organizationId, commandId)
  )
}

export async function acknowledgeDaemonCommand(req: Request, res: Response) {
  const { organizationId, commandId } = commandParamsSchema.parse(req.params)
  const body = ackDaemonCommandSchema.parse(req.body ?? {})
  return sendProjectsResult(
    res,
    await service.acknowledgeDaemonCommand(
      organizationId,
      commandId,
      body,
      machineToken(req)
    )
  )
}

export async function reportDaemonCommandResult(req: Request, res: Response) {
  const { organizationId, commandId } = commandParamsSchema.parse(req.params)
  const body = reportDaemonCommandResultSchema.parse(req.body)
  return sendProjectsResult(
    res,
    await service.reportDaemonCommandResult(
      organizationId,
      commandId,
      body,
      machineToken(req)
    )
  )
}

export async function cancelExecution(req: Request, res: Response) {
  const { organizationId, executionId } = executionParamsSchema.parse(
    req.params
  )
  const body = cancelExecutionInputSchema.parse(req.body ?? {})
  return sendProjectsResult(
    res,
    await service.cancelExecution(
      organizationId,
      executionId,
      body,
      callerExecutionId(res)
    )
  )
}

export async function relaunchExecution(req: Request, res: Response) {
  const { organizationId, executionId } = executionParamsSchema.parse(
    req.params
  )
  const body = relaunchExecutionInputSchema.parse(req.body ?? {})
  // Loaded on demand: it pulls in the whole delegation service.
  const { relaunchExecution: relaunch } =
    await import('./delivery.relaunch-service.js')
  return sendProjectsResult(
    res,
    await relaunch(
      organizationId,
      executionId,
      body,
      callerExecutionId(res),
      await personProof(req, res, organizationId)
    )
  )
}
