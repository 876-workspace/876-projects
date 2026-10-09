import type { Request, Response } from 'express'

import { sendProjectsList, sendProjectsResult } from '../../http/result.js'
import * as service from './ai-catalog.service.js'
import {
  catalogParamsSchema,
  resolveAttributionBodySchema,
} from './ai-catalog.schemas.js'

function catalogUrl(organizationId: string, resource: string) {
  return `/v1/organizations/${organizationId}/delivery/ai-catalog/${resource}`
}

export async function listProviders(req: Request, res: Response) {
  const params = catalogParamsSchema.parse(req.params)
  return sendProjectsList(
    res,
    await service.listProviders(params.organizationId),
    catalogUrl(params.organizationId, 'providers')
  )
}

export async function listHarnesses(req: Request, res: Response) {
  const params = catalogParamsSchema.parse(req.params)
  return sendProjectsList(
    res,
    await service.listHarnesses(params.organizationId),
    catalogUrl(params.organizationId, 'harnesses')
  )
}

export async function listModels(req: Request, res: Response) {
  const params = catalogParamsSchema.parse(req.params)
  return sendProjectsList(
    res,
    await service.listModels(params.organizationId),
    catalogUrl(params.organizationId, 'models')
  )
}

export async function listRoutes(req: Request, res: Response) {
  const params = catalogParamsSchema.parse(req.params)
  return sendProjectsList(
    res,
    await service.listRoutes(params.organizationId),
    catalogUrl(params.organizationId, 'routes')
  )
}

export async function listHarnessRoutes(req: Request, res: Response) {
  const params = catalogParamsSchema.parse(req.params)
  return sendProjectsList(
    res,
    await service.listHarnessRoutes(params.organizationId),
    catalogUrl(params.organizationId, 'harness-routes')
  )
}

export async function resolveAttribution(req: Request, res: Response) {
  const params = catalogParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.resolveAttribution(
      params.organizationId,
      resolveAttributionBodySchema.parse(req.body)
    )
  )
}
