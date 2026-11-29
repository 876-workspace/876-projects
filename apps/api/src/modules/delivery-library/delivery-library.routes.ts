import express, { type NextFunction, type Request, type RequestHandler, type Response, type Router } from 'express'
import { ZodError } from 'zod'

import { createProjectsOperatorClient } from '@876/projects/operator'
import { createProjectsServiceCredential } from '@876/projects/service'
import { providerSelections } from '../../configuration/providers.js'
import { prisma as defaultPrisma } from '../../db/index.js'
import type { ExtensionRouterHelpers } from '../../extensions/types.js'
import { ACTOR_SESSION_TOKEN_HEADER } from '../../http/person-attestation.js'
import { getSessionPrincipal } from '../../http/session-auth.js'
import { providers } from '../../providers/index.js'
import { createBaselinesService } from '../customers/baselines.service.js'
import { createCustomersService } from '../customers/customers.service.js'
import {
  isPlainService,
  requireProjectAccess,
  resolveProjectActor,
  resolveProjectScope,
} from '../software/index.js'

import type { CatalogBilling } from './catalog/billing.js'
import { CatalogError, fromServiceError } from './catalog/errors.js'
import {
  createGenerationService,
  type GenerationDeps,
} from './catalog/generation.js'
import {
  catalogQuerySchema,
  createCapabilitySchema,
  createOfferingSchema,
  createPriceLinkSchema,
  createSelectionSchema,
  createStarterLinkSchema,
  generateSelectionSchema,
  listCapabilitiesQuerySchema,
  listOfferingsQuerySchema,
  listSelectionsQuerySchema,
  updateCapabilitySchema,
  updateOfferingSchema,
} from './catalog/schemas.js'
import { seedCatalog, type CatalogSeedStore } from './catalog/seed.js'
import {
  createCatalogService,
  type CatalogEngagements,
  type CatalogPrisma,
} from './catalog/service.js'
import type { GitShaResolver } from './git-pin.js'
import {
  generateDiscoveryQuestions,
  listProjectPinnedResources,
  type GenerationClients,
} from './generator/index.js'
import { type GuidanceAdminClient, indexDeliveryLibraryToProjects } from './indexer.js'
import { loadDeliveryLibrary, toDeliveryLibraryResourceDtos } from './loader.js'
import {
  discoveryRequestBodySchema,
  idParamSchema,
  linkParamSchema,
  listResourcesQuerySchema,
  organizationIdParamSchema,
  projectIdParamSchema,
  syncLibraryRequestBodySchema,
} from './delivery-library.schemas.js'

export type DeliveryLibraryRouterHelpers = Pick<
  ExtensionRouterHelpers,
  'requireInternalKey' | 'authorizeProjectsScope' | 'requireModules' | 'createRouter'
>

const getPrisma = (): CatalogPrisma => defaultPrisma

export const DELIVERY_LIBRARY_MODULE = 'delivery-library' as const

type OperatorServiceCredential = Parameters<typeof createProjectsOperatorClient>[0]['credential']

export type ProjectsApiClient = ReturnType<typeof createProjectsOperatorClient>
export type DiscoveryAiRunner = NonNullable<Parameters<typeof generateDiscoveryQuestions>[1]>
export type ProjectPinsReadClients = Parameters<typeof listProjectPinnedResources>[0]

export type DeliveryLibraryHostClients = Partial<GenerationClients> & {
  guidanceAdmin?: GuidanceAdminClient
}

export type DeliveryLibraryApiDependencies = {
  libraryRoot?: string
  repositoryId?: string
  gitShaResolver?: GitShaResolver
  apiBaseUrl?: string
  fetch?: typeof fetch
  credential?: OperatorServiceCredential
  projectsClient?: DeliveryLibraryHostClients
  projectsClientFactory?: (req: Request) => DeliveryLibraryHostClients | null | undefined
  guidanceAdmin?: GuidanceAdminClient
  aiDiscoveryRunner?: DiscoveryAiRunner
  /** Billing client the catalog reads prices from and drafts quotes through. */
  billing?: CatalogBilling
  /** Delivery catalog database client; defaults to the Projects client. */
  prisma?: () => CatalogPrisma
  /** Overrides for the Customers services generation delegates to (tests). */
  engagements?: CatalogEngagements
  baselines?: GenerationDeps['baselines']
}

const FORWARDABLE_HEADER_NAMES = ['x-request-id', 'traceparent', 'tracestate'] as const
const ACTOR_HEADERS = [
  'x-actor-membership-id',
  'x-actor-user-id',
  'x-876-agent-session',
  'x-issue-actor-type',
  'x-issue-actor-id',
] as const

type ApiErrorPayload = {
  code: string
  message: string
  param?: string
  description?: string
  details?: Record<string, unknown>
}

function sendError(res: Response, status: number, error: ApiErrorPayload): void {
  res.status(status).json({ data: null, error })
}

function sendItem<T>(res: Response, status: number, data: T): void {
  res.status(status).json({ data, error: null })
}

function sendList<T>(res: Response, items: T[], url: string): void {
  res.status(200).json({
    data: {
      object: 'list',
      data: items,
      has_more: false,
      total_count: items.length,
      url,
    },
    error: null,
  })
}

function extractForwardedHeaders(
  req: Request,
  res: Response,
): Record<string, string> {
  const headers: Record<string, string> = {}
  for (const name of FORWARDABLE_HEADER_NAMES) {
    const value = req.header(name)?.trim()
    if (value) headers[name] = value
  }
  // Preserve the actor so the owning routes apply their normal project checks.
  // The configured credential authenticates the downstream service call.
  if (res.locals.projectsAuth?.role === 'service') {
    for (const name of ACTOR_HEADERS) {
      const value = req.header(name)?.trim()
      if (value) headers[name] = value
    }
    const sessionToken = req.header(ACTOR_SESSION_TOKEN_HEADER)?.trim()
    if (sessionToken && getSessionPrincipal(res))
      headers[ACTOR_SESSION_TOKEN_HEADER] = sessionToken
  }
  return headers
}

function createDefaultProjectsClientFactory(
  deps: DeliveryLibraryApiDependencies,
): (req: Request, res: Response) => DeliveryLibraryHostClients | null {
  let configuredCredential: OperatorServiceCredential | undefined
  return (req, res) => {
    const baseUrl = (deps.apiBaseUrl ?? process.env.PROJECTS_API_URL ?? '').trim()
    if (!URL.canParse(baseUrl)) return null

    const url = new URL(baseUrl)
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null

    const localKey = process.env.LOCAL_SERVICE_KEY?.trim()
    const baseCredential = deps.credential ?? (configuredCredential ??=
      providerSelections().identity === '876'
        ? providers.identity.serviceCredential()
        : localKey
          ? createProjectsServiceCredential({
              secretKey: localKey,
              baseUrl,
              fetch: deps.fetch,
            })
          : undefined)
    if (!baseCredential) return null

    const forwarded = extractForwardedHeaders(req, res)
    const credential: OperatorServiceCredential = {
      async headersFor(audience, options) {
        const result = await baseCredential.headersFor(audience, options)
        return result.error === null
          ? { data: { ...forwarded, ...result.data }, error: null }
          : result
      },
    }

    const fetch = deps.fetch ?? globalThis.fetch
    return createProjectsOperatorClient({
      baseUrl,
      credential,
      fetch: (input, init) => fetch(input, { ...init, redirect: 'manual' }),
      requestId: forwarded['x-request-id'],
    })
  }
}

function requireManageScope(helpers: DeliveryLibraryRouterHelpers): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const locals = res.locals as
        | {
            projectsAuth?: { role?: string; organizationId?: string | null }
            session?: { organizationId?: string | null }
          }
        | undefined
      const authRole = locals?.projectsAuth?.role
      if (req.method !== 'GET' && req.method !== 'HEAD' && authRole === 'operator-read') {
        sendError(res, 403, {
          code: 'projects/forbidden',
          message: 'Read-only operator role cannot perform delivery-library write operations.',
        })
        return
      }

      const routeOrgId =
        typeof req.params?.organizationId === 'string' &&
        req.params.organizationId.trim().length > 0
          ? req.params.organizationId.trim()
          : null
      const sessionOrgId =
        locals?.session?.organizationId ?? locals?.projectsAuth?.organizationId ?? null
      if (routeOrgId && sessionOrgId && sessionOrgId !== routeOrgId) {
        sendError(res, 403, {
          code: 'projects/forbidden',
          message: 'Active session organization does not match requested organizationId.',
        })
        return
      }

      const decision = await helpers.authorizeProjectsScope(req, 'projects.platform.manage')
      if (!decision.ok) {
        const isUnauthenticated =
          /unauthenticated|unauthorized|missing[-_ ]?(?:credential|token)|invalid[-_ ]?token/i.test(
            decision.reason ?? '',
          )
        const status = isUnauthenticated ? 401 : 403
        const code =
          status === 401 ? 'projects/unauthorized' : 'projects/forbidden'
        sendError(res, status, {
          code,
          message: decision.reason || 'Insufficient scope for delivery-library operation.',
        })
        return
      }

      const principal = getSessionPrincipal(res)
      const permission =
        req.method === 'GET' || req.method === 'HEAD' ? 'projects.view' : 'projects.edit'
      if (principal && !principal.permissions.includes(permission)) {
        sendError(res, 403, {
          code: 'projects/forbidden',
          message: 'Insufficient scope for delivery-library operation.',
        })
        return
      }

      next()
    } catch (error) {
      next(error)
    }
  }
}

function handleRouteError(res: Response, error: unknown): void {
  if (error instanceof ZodError) {
    const first = error.issues[0]
    sendError(res, 400, {
      code: 'projects/validation-error',
      message: first?.message ?? 'Validation failed',
      param: first?.path?.length ? first.path.join('.') : undefined,
      details: { issues: error.issues },
    })
    return
  }

  if (error && typeof error === 'object') {
    const obj = error as {
      status?: unknown
      statusCode?: unknown
      code?: unknown
      message?: unknown
      param?: unknown
      details?: unknown
    }
    const statusCandidate =
      typeof obj.statusCode === 'number'
        ? obj.statusCode
        : typeof obj.status === 'number'
          ? obj.status
          : null
    if (
      statusCandidate &&
      statusCandidate >= 400 &&
      statusCandidate < 600 &&
      typeof obj.code === 'string' &&
      typeof obj.message === 'string'
    ) {
      sendError(res, statusCandidate, {
        code: obj.code,
        message: obj.message,
        ...(typeof obj.param === 'string' ? { param: obj.param } : {}),
        ...(obj.details && typeof obj.details === 'object'
          ? { details: obj.details as Record<string, unknown> }
          : {}),
      })
      return
    }
    if (typeof obj.code === 'string' && typeof obj.message === 'string') {
      const code = obj.code
      const derivedStatus = /not-found/i.test(code)
        ? 404
        : /forbidden|module[-_ ]?disabled/i.test(code)
          ? 403
          : /unauthorized/i.test(code)
            ? 401
            : /conflict/i.test(code)
              ? 409
              : /validation|invalid/i.test(code)
                ? 400
                : 502
      sendError(res, derivedStatus, {
        code,
        message: obj.message,
        ...(typeof obj.param === 'string' ? { param: obj.param } : {}),
        ...(obj.details && typeof obj.details === 'object'
          ? { details: obj.details as Record<string, unknown> }
          : {}),
      })
      return
    }
  }

  const message = error instanceof Error ? error.message : String(error)
  if (
    message.startsWith('Commit SHA ') ||
    message.startsWith('Cannot checkout delivery-library at commitShaPin')
  ) {
    sendError(res, 400, {
      code: 'projects/validation-error',
      message,
      param: 'commitShaPin',
    })
    return
  }

  if (/not found/i.test(message) && /project/i.test(message)) {
    sendError(res, 404, {
      code: 'projects/not-found',
      message,
    })
    return
  }

  sendError(res, 500, {
    code: 'projects/delivery-library-error',
    message,
  })
}

export function createDeliveryLibraryRouter(
  helpers: DeliveryLibraryRouterHelpers,
  deps: DeliveryLibraryApiDependencies = {},
): Router {
  const router = helpers.createRouter()
  const gate = helpers.requireModules(DELIVERY_LIBRARY_MODULE)
  const requireScope = requireManageScope(helpers)
  const defaultFactory = createDefaultProjectsClientFactory(deps)

  router.use(express.json())

  const resolveHostClient = (req: Request, res: Response): DeliveryLibraryHostClients | null => {
    if (deps.projectsClient) {
      return deps.projectsClient
    }
    if (deps.projectsClientFactory) {
      return deps.projectsClientFactory(req) ?? null
    }
    return defaultFactory(req, res)
  }

  const loadWithOptionalPin = (commitShaPin?: string) =>
    loadDeliveryLibrary({
      libraryRoot: deps.libraryRoot,
      repositoryId: deps.repositoryId,
      commitShaPin,
      gitShaResolver: deps.gitShaResolver,
    })

  const prisma = deps.prisma ?? getPrisma
  const pinnedLibraries = new Map<string, ReturnType<typeof loadWithOptionalPin>>()
  let services: {
    catalog: ReturnType<typeof createCatalogService>
    generation: ReturnType<typeof createGenerationService>
  } | null = null
  const catalogServices = () => {
    if (services) return services
    if (!deps.billing) {
      throw new CatalogError(
        503,
        'projects/billing-unavailable',
        'The billing service is not configured for the delivery catalog.',
      )
    }
    const billing = deps.billing
    const customers = createCustomersService({ billing })
    const engagements: CatalogEngagements =
      deps.engagements ?? { getEngagement: (org, id) => customers.getEngagement(org, id) }
    const baselines = deps.baselines ?? createBaselinesService({ billing })
    const catalog = createCatalogService({ prisma, billing, engagements })
    services = {
      catalog,
      generation: createGenerationService({
        catalog,
        prisma,
        billing,
        engagements,
        baselines,
        resolvePin: async (path, commitSha) => {
          // A commit SHA is immutable, so one load serves every starter pinned at it.
          let library = pinnedLibraries.get(commitSha)
          if (!library) {
            library = loadWithOptionalPin(commitSha)
            pinnedLibraries.set(commitSha, library)
            library.catch(() => pinnedLibraries.delete(commitSha))
          }
          return (await library).pinsByPath[path] ?? null
        },
      }),
    }
    return services
  }

  type Handler = (req: Request, res: Response) => Promise<void>
  const route =
    (handler: Handler): RequestHandler =>
    async (req, res) => {
      try {
        await handler(req, res)
      } catch (error) {
        handleRouteError(res, error)
      }
    }
  const listUrl = (organizationId: string, path: string) =>
    `/v1/organizations/${encodeURIComponent(organizationId)}/x/delivery-library/${path}`

  // Catalog: offerings, capabilities, price links, starter links.
  router.get('/catalog', gate, requireScope, route(async (req, res) => {
    const { organizationId } = organizationIdParamSchema.parse(req.params)
    sendItem(res, 200, await catalogServices().catalog.getCatalog(organizationId, catalogQuerySchema.parse(req.query)))
  }))

  router.post('/catalog/seed', gate, requireScope, route(async (req, res) => {
    const { organizationId } = organizationIdParamSchema.parse(req.params)
    const { catalog } = catalogServices()
    const tenantId = await catalog.tenantIdFor(organizationId)
    const library = await loadWithOptionalPin()
    const db = prisma()
    await seedCatalog(db as unknown as CatalogSeedStore, tenantId, {
      pinLibraryPath: (path) => {
        const pin = library.pinsByPath[path]
        return pin ? { commitSha: pin.commitSha } : null
      },
    })
    sendItem(res, 200, await catalog.getCatalog(organizationId))
  }))

  router.get('/offerings', gate, requireScope, route(async (req, res) => {
    const { organizationId } = organizationIdParamSchema.parse(req.params)
    const items = await catalogServices().catalog.listOfferings(organizationId, listOfferingsQuerySchema.parse(req.query))
    sendList(res, items, listUrl(organizationId, 'offerings'))
  }))
  router.post('/offerings', gate, requireScope, route(async (req, res) => {
    const { organizationId } = organizationIdParamSchema.parse(req.params)
    sendItem(res, 201, await catalogServices().catalog.createOffering(organizationId, createOfferingSchema.parse(req.body ?? {})))
  }))
  router.get('/offerings/:id', gate, requireScope, route(async (req, res) => {
    const { organizationId } = organizationIdParamSchema.parse(req.params)
    const { id } = idParamSchema.parse(req.params)
    sendItem(res, 200, await catalogServices().catalog.getOffering(organizationId, id))
  }))
  router.patch('/offerings/:id', gate, requireScope, route(async (req, res) => {
    const { organizationId } = organizationIdParamSchema.parse(req.params)
    const { id } = idParamSchema.parse(req.params)
    sendItem(res, 200, await catalogServices().catalog.updateOffering(organizationId, id, updateOfferingSchema.parse(req.body ?? {})))
  }))
  router.delete('/offerings/:id', gate, requireScope, route(async (req, res) => {
    const { organizationId } = organizationIdParamSchema.parse(req.params)
    const { id } = idParamSchema.parse(req.params)
    await catalogServices().catalog.deleteOffering(organizationId, id)
    sendItem(res, 200, { id, deleted: true })
  }))

  router.get('/capabilities', gate, requireScope, route(async (req, res) => {
    const { organizationId } = organizationIdParamSchema.parse(req.params)
    const items = await catalogServices().catalog.listCapabilities(organizationId, listCapabilitiesQuerySchema.parse(req.query))
    sendList(res, items, listUrl(organizationId, 'capabilities'))
  }))
  router.post('/capabilities', gate, requireScope, route(async (req, res) => {
    const { organizationId } = organizationIdParamSchema.parse(req.params)
    sendItem(res, 201, await catalogServices().catalog.createCapability(organizationId, createCapabilitySchema.parse(req.body ?? {})))
  }))
  router.get('/capabilities/:id', gate, requireScope, route(async (req, res) => {
    const { organizationId } = organizationIdParamSchema.parse(req.params)
    const { id } = idParamSchema.parse(req.params)
    sendItem(res, 200, await catalogServices().catalog.getCapability(organizationId, id))
  }))
  router.patch('/capabilities/:id', gate, requireScope, route(async (req, res) => {
    const { organizationId } = organizationIdParamSchema.parse(req.params)
    const { id } = idParamSchema.parse(req.params)
    sendItem(res, 200, await catalogServices().catalog.updateCapability(organizationId, id, updateCapabilitySchema.parse(req.body ?? {})))
  }))
  router.delete('/capabilities/:id', gate, requireScope, route(async (req, res) => {
    const { organizationId } = organizationIdParamSchema.parse(req.params)
    const { id } = idParamSchema.parse(req.params)
    await catalogServices().catalog.deleteCapability(organizationId, id)
    sendItem(res, 200, { id, deleted: true })
  }))
  router.post('/capabilities/:id/prices', gate, requireScope, route(async (req, res) => {
    const { organizationId } = organizationIdParamSchema.parse(req.params)
    const { id } = idParamSchema.parse(req.params)
    sendItem(res, 201, await catalogServices().catalog.addPriceLink(organizationId, id, createPriceLinkSchema.parse(req.body ?? {})))
  }))
  router.delete('/capabilities/:id/prices/:linkId', gate, requireScope, route(async (req, res) => {
    const { organizationId } = organizationIdParamSchema.parse(req.params)
    const { id, linkId } = linkParamSchema.parse(req.params)
    await catalogServices().catalog.removePriceLink(organizationId, id, linkId)
    sendItem(res, 200, { id: linkId, deleted: true })
  }))
  router.post('/capabilities/:id/starters', gate, requireScope, route(async (req, res) => {
    const { organizationId } = organizationIdParamSchema.parse(req.params)
    const { id } = idParamSchema.parse(req.params)
    const body = createStarterLinkSchema.parse(req.body ?? {})
    const library = await loadWithOptionalPin(body.commitSha)
    if (!library.pinsByPath[body.path]) {
      throw new CatalogError(400, 'projects/validation-error', `The path "${body.path}" is not a Delivery Library resource at commit ${body.commitSha}.`, { param: 'path' })
    }
    sendItem(res, 201, await catalogServices().catalog.addStarterLink(organizationId, id, body))
  }))
  router.delete('/capabilities/:id/starters/:linkId', gate, requireScope, route(async (req, res) => {
    const { organizationId } = organizationIdParamSchema.parse(req.params)
    const { id, linkId } = linkParamSchema.parse(req.params)
    await catalogServices().catalog.removeStarterLink(organizationId, id, linkId)
    sendItem(res, 200, { id: linkId, deleted: true })
  }))

  // Engagement selections and generation.
  router.post('/selections', gate, requireScope, route(async (req, res) => {
    const { organizationId } = organizationIdParamSchema.parse(req.params)
    sendItem(res, 201, await catalogServices().catalog.createSelection(organizationId, createSelectionSchema.parse(req.body ?? {})))
  }))
  router.get('/selections', gate, requireScope, route(async (req, res) => {
    const { organizationId } = organizationIdParamSchema.parse(req.params)
    const { engagementId } = listSelectionsQuerySchema.parse(req.query)
    sendList(res, await catalogServices().catalog.listSelections(organizationId, engagementId), listUrl(organizationId, 'selections'))
  }))
  router.get('/selections/:id', gate, requireScope, route(async (req, res) => {
    const { organizationId } = organizationIdParamSchema.parse(req.params)
    const { id } = idParamSchema.parse(req.params)
    sendItem(res, 200, await catalogServices().catalog.getSelection(organizationId, id))
  }))
  router.get('/selections/:id/preview', gate, requireScope, route(async (req, res) => {
    const { organizationId } = organizationIdParamSchema.parse(req.params)
    const { id } = idParamSchema.parse(req.params)
    sendItem(res, 200, await catalogServices().catalog.previewSelection(organizationId, id))
  }))
  router.post('/selections/:id/generate', gate, requireScope, route(async (req, res) => {
    const { organizationId } = organizationIdParamSchema.parse(req.params)
    const { id } = idParamSchema.parse(req.params)
    const body = generateSelectionSchema.parse(req.body ?? {})
    const hostClient = resolveHostClient(req, res)
    if (!hostClient) {
      sendError(res, 503, {
        code: 'projects/delivery-library-host-unavailable',
        message:
          'Projects host API client is not configured; cannot generate requirements without host client or PROJECTS_API_URL.',
      })
      return
    }
    const actor = await resolveProjectActor(req, res)
    const result = await catalogServices().generation.generate(
      organizationId,
      id,
      hostClient as GenerationClients,
      body,
      async (projectId) => {
        if (isPlainService(actor)) return
        const resolved = await resolveProjectScope(organizationId, projectId, actor, 'write')
        if (resolved.error) throw fromServiceError(resolved.error)
      },
    )
    sendItem(res, result.alreadyGenerated ? 200 : 201, result)
  }))

  // Delivery Library code templates (starters, stacks, skills, components, quality).
  router.get('/resources', gate, requireScope, route(async (req, res) => {
    const { organizationId } = organizationIdParamSchema.parse(req.params)
    const query = listResourcesQuerySchema.parse(req.query)
    const library = await loadWithOptionalPin(query.commitShaPin)
    sendList(res, toDeliveryLibraryResourceDtos(library, query.kind), listUrl(organizationId, 'resources'))
  }))

  router.post('/sync', gate, requireScope, route(async (req, res) => {
    const { organizationId } = organizationIdParamSchema.parse(req.params)
    const body = syncLibraryRequestBodySchema.parse(req.body ?? {})
    const dryRun = body.dryRun ?? false
    const hostClient = resolveHostClient(req, res)
    const guidanceAdmin = deps.guidanceAdmin ?? hostClient?.guidanceAdmin

    if (!guidanceAdmin && !dryRun) {
      sendError(res, 503, {
        code: 'projects/delivery-library-host-unavailable',
        message:
          'Projects host API client is not configured; cannot sync delivery library guidance without host client or PROJECTS_API_URL.',
      })
      return
    }

    const library = await loadWithOptionalPin(body.commitShaPin)
    const result = await indexDeliveryLibraryToProjects(
      { guidanceAdmin },
      { organizationId, library, channel: body.channel ?? 'stable', dryRun },
    )
    sendItem(res, 200, result)
  }))

  router.post('/discovery', gate, requireScope, route(async (req, res) => {
    const { organizationId } = organizationIdParamSchema.parse(req.params)
    const body = discoveryRequestBodySchema.parse(req.body ?? {})
    const { catalog } = catalogServices()
    const offering = await catalog.getOffering(organizationId, body.offeringId)
    const shared = (await catalog.listCapabilities(organizationId)).filter((item) => item.offeringId === null)
    const draft = await generateDiscoveryQuestions(
      {
        offering: { id: offering.id, name: offering.name, description: offering.description },
        capabilities: [...offering.capabilities, ...shared].map((item) => ({
          id: item.id,
          name: item.name,
          description: item.description,
          kind: item.kind,
        })),
        inquiry: body.inquiry,
        notes: body.notes,
        answeredCapabilities: body.answeredCapabilities,
      },
      deps.aiDiscoveryRunner,
    )
    sendItem(res, 200, draft)
  }))

  router.get('/projects/:projectId/pins', gate, requireScope, requireProjectAccess('read'), route(async (req, res) => {
    const { organizationId } = organizationIdParamSchema.parse(req.params)
    const { projectId } = projectIdParamSchema.parse(req.params)
    const hostClient = resolveHostClient(req, res)

    if (!hostClient) {
      sendError(res, 503, {
        code: 'projects/delivery-library-host-unavailable',
        message:
          'Projects host API client is not configured; cannot read project pins without host client or PROJECTS_API_URL.',
      })
      return
    }

    sendItem(
      res,
      200,
      await listProjectPinnedResources(hostClient as ProjectPinsReadClients, organizationId, projectId),
    )
  }))

  return router
}
