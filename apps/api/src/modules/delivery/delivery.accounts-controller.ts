import type { Request, Response } from 'express'
import { z } from 'zod'
import {
  accountRefInputSchema,
  keepAliveSettingsSchema,
  listAccountsQuerySchema,
  updateAccountInputSchema,
  upsertAccountInputSchema,
  upsertAccountInstanceInputSchema,
} from '@876/projects/contracts'
import { sendProjectsResult } from '../../http/result.js'
import { getActorUserId } from '../../http/session-auth.js'
import * as service from './delivery.accounts-service.js'

const organizationParams = z.object({ organizationId: z.string().min(1) })
const accountParams = z.object({
  organizationId: z.string().min(1),
  accountRef: accountRefInputSchema,
})

export async function upsertAccount(req: Request, res: Response) {
  const { organizationId } = organizationParams.parse(req.params)
  return sendProjectsResult(
    res,
    await service.upsertAccount(
      organizationId,
      upsertAccountInputSchema.parse(req.body),
      getActorUserId(req, res)
    )
  )
}

export async function claimAccount(req: Request, res: Response) {
  const { organizationId, accountRef } = accountParams.parse(req.params)
  return sendProjectsResult(
    res,
    await service.claimAccount(
      organizationId,
      accountRef,
      getActorUserId(req, res)
    )
  )
}

export async function listAccounts(req: Request, res: Response) {
  const { organizationId } = organizationParams.parse(req.params)
  return sendProjectsResult(
    res,
    await service.listAccounts(
      organizationId,
      listAccountsQuerySchema.parse(req.query),
      { userId: getActorUserId(req, res) }
    )
  )
}

export async function retrieveAccount(req: Request, res: Response) {
  const { organizationId, accountRef } = accountParams.parse(req.params)
  return sendProjectsResult(
    res,
    await service.retrieveAccount(organizationId, accountRef, {
      userId: getActorUserId(req, res),
    })
  )
}

export async function updateAccount(req: Request, res: Response) {
  const { organizationId, accountRef } = accountParams.parse(req.params)
  return sendProjectsResult(
    res,
    await service.updateAccount(
      organizationId,
      accountRef,
      updateAccountInputSchema.parse(req.body)
    )
  )
}

export async function updateAccountKeepAlive(req: Request, res: Response) {
  const { organizationId, accountRef } = accountParams.parse(req.params)
  return sendProjectsResult(
    res,
    await service.updateAccountKeepAlive(
      organizationId,
      accountRef,
      keepAliveSettingsSchema.parse(req.body),
      getActorUserId(req, res)
    )
  )
}

export async function upsertAccountInstance(req: Request, res: Response) {
  const { organizationId } = organizationParams.parse(req.params)
  return sendProjectsResult(
    res,
    await service.upsertAccountInstance(
      organizationId,
      upsertAccountInstanceInputSchema.parse(req.body)
    )
  )
}
