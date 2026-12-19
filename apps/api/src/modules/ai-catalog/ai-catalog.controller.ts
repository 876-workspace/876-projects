import type { Request, Response } from 'express'
import {
  aiObservationResolutionInputSchema,
  aiCatalogUsageKindSchema,
} from '@876/projects/ai-runtime'

import { sendProjectsList, sendProjectsResult } from '../../http/result.js'
import * as service from './ai-catalog.service.js'
import {
  catalogEntryParamsSchema,
  catalogFamiliesQuerySchema,
  catalogListQuerySchema,
  catalogModelPricesQuerySchema,
  catalogParamsSchema,
  catalogSearchQuerySchema,
  harnessModelEntryParamsSchema,
  resolveAttributionBodySchema,
} from './ai-catalog.schemas.js'

function catalogUrl(organizationId: string, resource: string) {
  return `/v1/organizations/${organizationId}/delivery/ai-catalog/${resource}`
}

export async function listProviders(req: Request, res: Response) {
  const params = catalogParamsSchema.parse(req.params)
  const query = listQuery(req)
  return sendProjectsList(
    res,
    await service.queryProviders(params.organizationId, query),
    catalogUrl(params.organizationId, 'providers')
  )
}

export async function listHarnesses(req: Request, res: Response) {
  const params = catalogParamsSchema.parse(req.params)
  const query = listQuery(req)
  return sendProjectsList(
    res,
    await service.queryHarnesses(params.organizationId, query),
    catalogUrl(params.organizationId, 'harnesses')
  )
}

export async function listModels(req: Request, res: Response) {
  const params = catalogParamsSchema.parse(req.params)
  const query = listQuery(req)
  return sendProjectsList(
    res,
    await service.queryModels(params.organizationId, query),
    catalogUrl(params.organizationId, 'models')
  )
}

export async function listRoutes(req: Request, res: Response) {
  const params = catalogParamsSchema.parse(req.params)
  const query = listQuery(req)
  return sendProjectsList(
    res,
    await service.queryRoutes(params.organizationId, query),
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

export async function listProviderModels(req: Request, res: Response) {
  const params = catalogParamsSchema.parse(req.params)
  return sendProjectsList(
    res,
    await service.listProviderModels(params.organizationId, listQuery(req)),
    catalogUrl(params.organizationId, 'provider-models')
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

export async function listModelPrices(req: Request, res: Response) {
  const params = catalogEntryParamsSchema.parse(req.params)
  return sendProjectsList(
    res,
    await service.listModelPrices(params.organizationId, params.key),
    catalogUrl(
      params.organizationId,
      `models/${encodeURIComponent(params.key)}/prices`
    )
  )
}

export async function listModelPricesBatch(req: Request, res: Response) {
  const params = catalogParamsSchema.parse(req.params)
  const query = catalogModelPricesQuerySchema.parse(req.query)
  const result = await service.listModelPricesBatch(
    params.organizationId,
    query.models
  )
  return sendProjectsResult(
    res,
    result.error === null
      ? { data: { prices: result.data }, error: null }
      : result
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

export async function getRuntimeOptions(req: Request, res: Response) {
  const params = catalogParamsSchema.parse(req.params)
  const query = catalogListQuerySchema
    .required({ harness: true, model: true })
    .parse(req.query)
  return sendProjectsResult(
    res,
    await service.getRuntimeOptions(params.organizationId, query)
  )
}

export async function getCatalogUsage(req: Request, res: Response) {
  const params = catalogEntryParamsSchema
    .extend({ kind: aiCatalogUsageKindSchema })
    .parse(req.params)
  return sendProjectsResult(
    res,
    await service.getCatalogUsage(
      params.organizationId,
      params.kind,
      params.key
    )
  )
}

export async function reconcileObservation(req: Request, res: Response) {
  const params = harnessModelEntryParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.reconcileObservation(
      params.organizationId,
      params.id,
      aiObservationResolutionInputSchema.parse(req.body)
    )
  )
}

export async function searchCatalog(req: Request, res: Response) {
  const params = catalogParamsSchema.parse(req.params)
  const query = catalogSearchQuerySchema.parse(req.query)
  return sendProjectsResult(
    res,
    await service.searchCatalog(params.organizationId, query)
  )
}

export async function listFamilies(req: Request, res: Response) {
  const params = catalogParamsSchema.parse(req.params)
  const query = catalogFamiliesQuerySchema.parse(req.query)
  return sendProjectsList(
    res,
    await service.listFamilies(params.organizationId, query),
    catalogUrl(params.organizationId, 'families')
  )
}

export async function getFamily(req: Request, res: Response) {
  const params = catalogEntryParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.getFamily(params.organizationId, params.key)
  )
}

export async function listDevelopers(req: Request, res: Response) {
  const params = catalogParamsSchema.parse(req.params)
  return sendProjectsList(
    res,
    await service.listDevelopers(params.organizationId),
    catalogUrl(params.organizationId, 'developers')
  )
}

export async function getDeveloper(req: Request, res: Response) {
  const params = catalogEntryParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.getDeveloper(params.organizationId, params.key)
  )
}

export async function lookupObservation(req: Request, res: Response) {
  const params = harnessModelEntryParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.lookupObservation(params.organizationId, params.id)
  )
}

export async function getSyncStatus(req: Request, res: Response) {
  const params = catalogParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.getSyncStatus(params.organizationId)
  )
}

export async function listDeprecations(req: Request, res: Response) {
  const params = catalogParamsSchema.parse(req.params)
  return sendProjectsList(
    res,
    await service.listDeprecations(params.organizationId),
    catalogUrl(params.organizationId, 'deprecations')
  )
}
