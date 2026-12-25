import type { NextFunction, Request, RequestHandler, Response } from 'express'
import { z, type ZodType } from 'zod'
import type { ResourceViewsDefinition, ViewGroup } from '@876/projects/views'

import { getError, type ProjectsError } from '../../http/errors.js'
import {
  sendProjectsList,
  sendProjectsResult,
  type ServiceResult,
} from '../../http/result.js'
import type {
  PrismaWhere,
  ViewFieldMap,
  ViewSortMap,
} from '../../platform/views/compile.js'
import { inIdOrder, pageOfIds } from '../../platform/views/id-page.js'
import { listCounts, viewFields } from '../../platform/views/list-counts.js'
import {
  filterConditions,
  selectsView,
  type ListViewParams,
} from '../../platform/views/resolve-list-query.js'
import type { ListViewer } from './list-views.access.js'

/** One request for a list: whose it is, and who asks. */
export type ListRequest = {
  req: Request
  res: Response
  organizationId: string
  tenantId: string
  viewer: ListViewer
}

/** The parts of a Prisma model a list on views reads. */
type ListModel = {
  // Prisma's own argument types differ for each model.
  findMany: (args: never) => PromiseLike<unknown>
  count: (args: never) => PromiseLike<unknown>
  groupBy: (args: never) => PromiseLike<unknown>
}

type GroupCount = { value: unknown; count: number }

/** A list that runs views on the server: its rows, counts and fields. */
export type ResourceList<Scope, Item extends { id: string }> = {
  resource: ResourceViewsDefinition
  /** Archived rows show only when a view's filter asks about them. */
  archives?: boolean
  /** Query fields that keep the list inside another record. */
  scope?: { [Key in keyof Scope]-?: ZodType<Scope[Key]> }
  model: () => ListModel
  /**
   * Which rows exist for this caller, before any view: the organization, what
   * they may read, the scope and the search. No filter can widen it.
   */
  where: (
    request: ListRequest,
    query: Scope & { q?: string }
  ) => Promise<ServiceResult<PrismaWhere>>
  fieldMap: (
    request: ListRequest,
    filter: ViewGroup | undefined
  ) => ViewFieldMap | Promise<ViewFieldMap>
  sortMap: ViewSortMap
  /** The column of each field the list groups by, or how to count its groups. */
  groups?: Readonly<
    Record<string, string | ((where: PrismaWhere) => Promise<GroupCount[]>)>
  >
  /** Choices only this organization has, for the fields that offer them. */
  options?: (
    request: ListRequest
  ) => Promise<Record<string, Array<{ value: string; label: string }>>>
  /** The rows of one page, in any order. */
  items: (request: ListRequest, ids: string[]) => Promise<Item[]>
}

/** The record a list is kept inside, as its query names it. */
export const scopeIdSchema = z.string().trim().min(1).max(160).optional()

const text = (max: number) => z.string().trim().min(1).max(max).optional()
const viewSchema = {
  view: text(200),
  filter: z.string().min(1).optional(),
  q: text(200),
}
const pageSchema = {
  ...viewSchema,
  sort: text(200),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  starting_after: text(160),
  ending_before: text(160),
}
const countsSchema = { ...viewSchema, views: text(2000), group: text(100) }

/** True when a list request selects a view, not an older set of fields. */
export const asksForView = (req: Request) =>
  selectsView(req.query as ListViewParams)

/**
 * The three endpoints of a list on views. Lists are defined while modules
 * load, and what reads views reaches back into those modules, so it is
 * imported when a request asks for it.
 */
export function resourceListHandlers<
  Scope extends object,
  Item extends { id: string },
>(list: ResourceList<Scope, Item>) {
  const scope = (list.scope ?? {}) as z.ZodRawShape
  const { resource } = list

  async function open(
    req: Request,
    res: Response
  ): Promise<ServiceResult<ListRequest>> {
    const organizationId = String(req.params.organizationId)
    const [tenants, { listViewerFrom }] = await Promise.all([
      import('../tenants/index.js'),
      import('./list-views.viewer.js'),
    ])
    const tenant = await tenants.resolveTenant(organizationId)
    if (!tenant)
      return { data: null, error: getError('projects/tenant-not-found') }
    return {
      data: {
        req,
        res,
        organizationId,
        tenantId: tenant.id,
        viewer: listViewerFrom(req, res),
      },
      error: null,
    }
  }

  async function resolve(request: ListRequest, query: ListViewParams) {
    const { resolveResourceView } = await import('./resolve-resource-view.js')
    const view = await resolveResourceView({
      organizationId: request.organizationId,
      tenantId: request.tenantId,
      resource,
      sortMap: list.sortMap,
      fieldMap: (filter) => list.fieldMap(request, filter),
      query: { ...query, view: query.view ?? `system:${resource.defaultView}` },
      legacy: [],
      viewer: request.viewer,
    })
    if (view.error !== null)
      return { data: null, error: view.error as ProjectsError }
    const { where, orderBy, filter } = view.data!
    const live =
      list.archives &&
      !filterConditions(filter).some(({ field }) => field === 'archived')
    return {
      data: {
        where: live ? { AND: [{ archivedAt: null }, where] } : where,
        orderBy,
      },
      error: null,
    }
  }

  const ids = async (where: PrismaWhere, orderBy: unknown[]) => {
    const rows = await list.model().findMany({
      where,
      orderBy: [...orderBy, { id: 'asc' }],
      select: { id: true },
    } as never)
    return (rows as Array<{ id: string }>).map((row) => row.id)
  }

  return {
    async list(req: Request, res: Response) {
      const query = z.strictObject({ ...scope, ...pageSchema }).parse(req.query)
      const opened = await open(req, res)
      if (opened.error !== null) return sendProjectsResult(res, opened)
      const request = opened.data
      const [view, rows] = await Promise.all([
        resolve(request, query),
        list.where(request, query as unknown as Scope & { q?: string }),
      ])
      if (view.error !== null) return sendProjectsResult(res, view)
      if (rows.error !== null) return sendProjectsResult(res, rows)
      const page = pageOfIds(
        await ids({ AND: [rows.data, view.data.where] }, view.data.orderBy),
        {
          startingAfter: query.starting_after,
          endingBefore: query.ending_before,
          limit: query.limit,
        }
      )
      const items = page.ids.length ? await list.items(request, page.ids) : []
      return sendProjectsList(
        res,
        {
          data: { items: inIdOrder(items, page.ids), hasMore: page.hasMore },
          error: null,
        },
        `${req.baseUrl}${req.path}`
      )
    },

    async counts(req: Request, res: Response) {
      const query = z
        .strictObject({ ...scope, ...countsSchema })
        .parse(req.query)
      const opened = await open(req, res)
      if (opened.error !== null) return sendProjectsResult(res, opened)
      const request = opened.data
      const rows = await list.where(
        request,
        query as unknown as Scope & { q?: string }
      )
      if (rows.error !== null) return sendProjectsResult(res, rows)
      const groups = list.groups ?? {}
      return sendProjectsResult(
        res,
        await listCounts({
          resource,
          params: query,
          groupColumns: Object.fromEntries(
            Object.keys(groups).map((field) => [field, field])
          ),
          resolve: async (params) => {
            const view = await resolve(request, params)
            return view.error !== null
              ? view
              : { data: { AND: [rows.data, view.data.where] }, error: null }
          },
          countAll: (wheres) =>
            Promise.all(
              wheres.map(
                async (where) =>
                  (await list.model().count({ where } as never)) as number
              )
            ),
          countBy: async (field, where) => {
            const group = groups[field]!
            if (typeof group === 'function') return group(where)
            const counted = (await list.model().groupBy({
              by: [group],
              where,
              _count: { _all: true },
            } as never)) as Array<
              Record<string, unknown> & { _count: { _all: number } }
            >
            return counted.map((row) => ({
              value: row[group],
              count: row._count._all,
            }))
          },
        })
      )
    },

    async viewFields(req: Request, res: Response) {
      const opened = await open(req, res)
      if (opened.error !== null) return sendProjectsResult(res, opened)
      const options = (await list.options?.(opened.data)) ?? {}
      return sendProjectsResult(res, {
        data: viewFields(resource, options),
        error: null,
      })
    },
  }
}

type Handler = (req: Request, res: Response, next: NextFunction) => unknown

/** Runs a view when the request names one, and the older list otherwise. */
export function viewOr(view: Handler, older: Handler): RequestHandler {
  return (req, res, next) =>
    (asksForView(req) ? view : older)(req, res, next) as void
}
