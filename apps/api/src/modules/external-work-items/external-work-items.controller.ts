import type { Request, Response } from 'express'
import { z } from 'zod'
import {
  githubPublicationInputSchema,
  githubPublishInputSchema,
  githubLinkInputSchema,
  githubUpdateInputSchema,
  githubConfigInputSchema,
  githubRepositoryInputSchema,
} from '@876/projects/external-work-items'
import { getSessionUserId } from '../../http/session-auth.js'
import { sendProjectsList, sendProjectsResult } from '../../http/result.js'
import * as service from './external-work-items.service.js'

const issueParams = z.object({
  organizationId: z.string().min(1),
  issueRef: z.string().min(1),
  id: z.string().min(1).optional(),
})
const configParams = z.object({
  organizationId: z.string().min(1),
  projectId: z.string().min(1),
})
const connectionParams = z.object({
  organizationId: z.string().min(1),
  repositoryId: z.string().min(1),
})
const actorSchema = z.strictObject({
  actorUserId: z.string().min(1).optional(),
})
const actor = (res: Response, supplied?: string) =>
  getSessionUserId(res) ?? supplied

export async function list(req: Request, res: Response) {
  const p = issueParams.parse(req.params)
  return sendProjectsList(
    res,
    await service.list(p.organizationId, p.issueRef),
    req.originalUrl
  )
}
export async function preview(req: Request, res: Response) {
  const p = issueParams.parse(req.params)
  return sendProjectsResult(
    res,
    await service.preview(
      p.organizationId,
      p.issueRef,
      githubPublicationInputSchema.parse(req.body)
    )
  )
}
export async function publish(req: Request, res: Response) {
  const p = issueParams.parse(req.params)
  const body = githubPublishInputSchema.parse(req.body)
  return sendProjectsResult(
    res,
    await service.publish(p.organizationId, p.issueRef, {
      ...body,
      actorUserId: actor(res, body.actorUserId),
    }),
    201
  )
}
export async function link(req: Request, res: Response) {
  const p = issueParams.parse(req.params)
  const body = githubLinkInputSchema.parse(req.body)
  return sendProjectsResult(
    res,
    await service.link(p.organizationId, p.issueRef, {
      ...body,
      actorUserId: actor(res, body.actorUserId),
    }),
    201
  )
}
export async function get(req: Request, res: Response) {
  const p = issueParams.extend({ id: z.string().min(1) }).parse(req.params)
  return sendProjectsResult(
    res,
    await service.get(p.organizationId, p.issueRef, p.id)
  )
}
export async function refresh(req: Request, res: Response) {
  const p = issueParams.extend({ id: z.string().min(1) }).parse(req.params)
  const body = actorSchema.parse(req.body ?? {})
  return sendProjectsResult(
    res,
    await service.refresh(
      p.organizationId,
      p.issueRef,
      p.id,
      actor(res, body.actorUserId)
    )
  )
}
export async function update(req: Request, res: Response) {
  const p = issueParams.extend({ id: z.string().min(1) }).parse(req.params)
  const body = githubUpdateInputSchema.parse(req.body)
  return sendProjectsResult(
    res,
    await service.update(p.organizationId, p.issueRef, p.id, {
      ...body,
      actorUserId: actor(res, body.actorUserId),
    })
  )
}
export async function unlink(req: Request, res: Response) {
  const p = issueParams.extend({ id: z.string().min(1) }).parse(req.params)
  return sendProjectsResult(
    res,
    await service.unlink(
      p.organizationId,
      p.issueRef,
      p.id,
      actor(res, actorSchema.parse(req.body ?? {}).actorUserId)
    )
  )
}
export async function getConfig(req: Request, res: Response) {
  const p = configParams.parse(req.params)
  return sendProjectsResult(
    res,
    await service.getConfig(p.organizationId, p.projectId)
  )
}
export async function saveConfig(req: Request, res: Response) {
  const p = configParams.parse(req.params)
  const body = githubConfigInputSchema.parse(req.body)
  return sendProjectsResult(
    res,
    await service.saveConfig(
      p.organizationId,
      p.projectId,
      body,
      actor(res, body.actorUserId)
    )
  )
}
export async function connect(req: Request, res: Response) {
  const p = connectionParams.parse(req.params)
  return sendProjectsResult(
    res,
    await service.connectRepository(
      p.organizationId,
      p.repositoryId,
      githubRepositoryInputSchema.parse(req.body)
    )
  )
}

export async function registerInstallation(req: Request, res: Response) {
  const params = z
    .object({ organizationId: z.string().min(1) })
    .parse(req.params)
  const body = z
    .strictObject({ installationId: z.string().regex(/^[1-9]\d*$/) })
    .parse(req.body)
  return sendProjectsResult(
    res,
    await service.registerInstallation(
      params.organizationId,
      body.installationId
    )
  )
}
