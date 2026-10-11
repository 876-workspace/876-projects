import type { Request, Response } from 'express'

import { sendProjectsList, sendProjectsResult } from '../../http/result.js'
import * as service from './ai-catalog.service.js'
import {
  catalogEntryParamsSchema,
  catalogListQuerySchema,
  catalogParamsSchema,
  harnessModelEntryParamsSchema,
  resolveAttributionBodySchema,
} from './ai-catalog.schemas.js'

function catalogUrl(organizationId: string, resource: string) {
  return `/v1/organizations/${organizationId}/delivery/ai-catalog/${resource}`
}

export async function listProviders(req: Request, res: Response) {
  const params = catalogParamsSchema.parse(req.params)
  const query = listQuery(req)
  if (hasCatalogFilters(query))
    return sendProjectsList(
      res,
      await service.queryProviders(params.organizationId, query),
      catalogUrl(params.organizationId, 'providers')
    )
  return sendProjectsList(
    res,
    await service.listProviders(params.organizationId),
    catalogUrl(params.organizationId, 'providers')
  )
}

export async function listHarnesses(req: Request, res: Response) {
  const params = catalogParamsSchema.parse(req.params)
  const query = listQuery(req)
  if (hasCatalogFilters(query))
    return sendProjectsList(
      res,
      await service.queryHarnesses(params.organizationId, query),
      catalogUrl(params.organizationId, 'harnesses')
    )
  return sendProjectsList(
    res,
    await service.listHarnesses(params.organizationId),
    catalogUrl(params.organizationId, 'harnesses')
  )
}

export async function listModels(req: Request, res: Response) {
  const params = catalogParamsSchema.parse(req.params)
  const query = listQuery(req)
  if (hasCatalogFilters(query))
    return sendProjectsList(
      res,
      await service.queryModels(params.organizationId, query),
      catalogUrl(params.organizationId, 'models')
    )
  return sendProjectsList(
    res,
    await service.listModels(params.organizationId),
    catalogUrl(params.organizationId, 'models')
  )
}

export async function listRoutes(req: Request, res: Response) {
  const params = catalogParamsSchema.parse(req.params)
  const query = listQuery(req)
  if (hasCatalogFilters(query))
    return sendProjectsList(
      res,
      await service.queryRoutes(params.organizationId, query),
      catalogUrl(params.organizationId, 'routes')
    )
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

function listQuery(req: Request) {
  return catalogListQuerySchema.parse(req.query)
}

function hasCatalogFilters(query: ReturnType<typeof listQuery>): boolean {
  return Object.values(query).some((value) => value !== undefined)
}

export async function listOrganizations(req: Request, res: Response) {
  const params = catalogParamsSchema.parse(req.params)
  return sendProjectsList(
    res,
    await service.listOrganizations(params.organizationId, listQuery(req)),
    catalogUrl(params.organizationId, 'organizations')
  )
}

export async function listHarnessModels(req: Request, res: Response) {
  const params = catalogParamsSchema.parse(req.params)
  return sendProjectsList(
    res,
    await service.listHarnessModels(params.organizationId, listQuery(req)),
    catalogUrl(params.organizationId, 'harness-models')
  )
}

export async function listObservations(req: Request, res: Response) {
  const params = catalogParamsSchema.parse(req.params)
  return sendProjectsList(
    res,
    await service.listObservations(params.organizationId, listQuery(req)),
    catalogUrl(params.organizationId, 'observations')
  )
}

export async function getProvider(req: Request, res: Response) {
  const params = catalogEntryParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.getProvider(params.organizationId, params.key)
  )
}

export async function getHarness(req: Request, res: Response) {
  const params = catalogEntryParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.getHarness(params.organizationId, params.key)
  )
}

export async function getModel(req: Request, res: Response) {
  const params = catalogEntryParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.getModel(params.organizationId, params.key)
  )
}

export async function getRoute(req: Request, res: Response) {
  const params = catalogEntryParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.getRoute(params.organizationId, params.key)
  )
}

export async function getOrganization(req: Request, res: Response) {
  const params = catalogEntryParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.getOrganization(params.organizationId, params.key)
  )
}

export async function getHarnessModel(req: Request, res: Response) {
  const params = harnessModelEntryParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.getHarnessModel(params.organizationId, params.id)
  )
}
