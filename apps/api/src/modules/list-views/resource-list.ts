import type {
  NextFunction,
  Request,
  RequestHandler,
  Response,
  Router,
} from 'express'
import { z, type ZodType } from 'zod'
import {
  findCollectionNeighbours,
  type CollectionNeighbours,
  type ResourceViewsDefinition,
  type ViewGroup,
} from '@876/projects/views'

import { getError } from '../../http/errors.js'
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
import {
  inIdOrder,
  pageOfIds,
  type IdPageRequest,
} from '../../platform/views/id-page.js'
import { listCounts, viewFields } from '../../platform/views/list-counts.js'
import {
  filterConditions,
  selectsView,
  type ListViewParams,
  type ResolvedListQuery,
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
  /**
   * For a list that can hold many thousands of rows: the database reads only
   * the page. Every column it sorts by must always have a value.
   */
  long?: boolean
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
    request: ListRequest,
    query: Scope
  ) => Promise<Record<string, Array<{ value: string; label: string }>>>
  /** Sums over every row a view matches, for a list of time or amounts. */
  totals?: (where: PrismaWhere) => Promise<unknown>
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
/** What a request for rows may ask, beside the list's own scope. */
export const pageSchema = {
  ...viewSchema,
  /** Reads the named rows as they are now; the view does not limit them. */
  ids: z
    .string()
    .transform((value) => value.split(',').filter(Boolean))
    .pipe(z.array(z.string().max(160)).min(1).max(100))
    .optional(),
  sort: text(200),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  starting_after: text(160),
  ending_before: text(160),
}
/** What a request for counts may ask. */
export const countsSchema = {
  ...viewSchema,
  views: text(2000),
  group: text(100),
}

/** What a request for the records beside one may ask. */
const neighbourSchema = {
  ...viewSchema,
  sort: text(200),
  anchor: z.string().trim().min(1).max(160),
}

/** True when a list request selects a view, not an older set of fields. */
export const asksForView = (req: Request) =>
  selectsView(req.query as ListViewParams)

/*
 * Lists are defined while modules load, and what reads views reaches back into
 * those modules, so it is imported when a request asks for it.
 */

/** The organization and the person a list request is for. */
export async function openListRequest(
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

/** The conditions and the order of the view a request names. */
export async function resolveListView(
  request: ListRequest,
  query: ListViewParams,
  list: Pick<
    ResourceList<object, { id: string }>,
    'resource' | 'fieldMap' | 'sortMap'
  >
): Promise<ServiceResult<ResolvedListQuery>> {
  const { resolveResourceView } = await import('./resolve-resource-view.js')
  const view = await resolveResourceView({
    organizationId: request.organizationId,
    tenantId: request.tenantId,
    resource: list.resource,
    sortMap: list.sortMap,
    fieldMap: (filter) => list.fieldMap(request, filter),
    query: {
      ...query,
      view: query.view ?? `system:${list.resource.defaultView}`,
    },
    legacy: [],
    viewer: request.viewer,
  })
  // The request always names a view here, so there is always one.
  return view.error !== null ? view : { data: view.data!, error: null }
}

/** The records before and after `id` in a list read in full, in its order. */
function neighboursIn(
  ids: readonly string[],
  id: string
): CollectionNeighbours {
  const at = ids.indexOf(id)
  return {
    previousId: at > 0 ? ids[at - 1]! : null,
    nextId: at < 0 ? null : (ids[at + 1] ?? null),
    position: at < 0 ? null : at + 1,
    total: ids.length,
    stillInView: at >= 0,
  }
}

/** The endpoints of a list on views. */
export function resourceListHandlers<
  Scope extends object,
  Item extends { id: string },
>(list: ResourceList<Scope, Item>) {
  const scope = (list.scope ?? {}) as z.ZodRawShape
  const { resource } = list

  async function resolve(request: ListRequest, query: ListViewParams) {
    const view = await resolveListView(request, query, list)
    if (view.error !== null) return view
    const { where, orderBy, filter } = view.data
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

  const readIds = async (
    where: PrismaWhere,
    orderBy: unknown[],
    range: Record<string, unknown> = {}
  ) => {
    const rows = await list.model().findMany({
      where,
      orderBy: [...orderBy, { id: 'asc' }],
      select: { id: true },
      ...range,
    } as never)
    return (rows as Array<{ id: string }>).map((row) => row.id)
  }

  async function pageIds(
    where: PrismaWhere,
    orderBy: unknown[],
    page: IdPageRequest
  ) {
    const { startingAfter, endingBefore, limit } = page
    const cursor = startingAfter ?? endingBefore
    if (cursor === undefined) {
      const found = await readIds(where, orderBy, { take: limit + 1 })
      return pageOfIds(found, page)
    }
    if (!list.long) return pageOfIds(await readIds(where, orderBy), page)
    const back = startingAfter === undefined
    const found = await readIds(where, orderBy, {
      cursor: { id: cursor },
      skip: 1,
      take: back ? -(limit + 1) : limit + 1,
    })
    return {
      ids: back ? found.slice(-limit) : found.slice(0, limit),
      hasMore: found.length > limit,
    }
  }

  return {
    async list(req: Request, res: Response) {
      const query = z.strictObject({ ...scope, ...pageSchema }).parse(req.query)
      const opened = await openListRequest(req, res)
      if (opened.error !== null) return sendProjectsResult(res, opened)
      const request = opened.data
      const [view, rows] = await Promise.all([
        query.ids ? null : resolve(request, query),
        list.where(request, query as unknown as Scope & { q?: string }),
      ])
      if (view && view.error !== null) return sendProjectsResult(res, view)
      if (rows.error !== null) return sendProjectsResult(res, rows)
      const page = view
        ? await pageIds(
            { AND: [rows.data, view.data.where] },
            view.data.orderBy,
            {
              startingAfter: query.starting_after,
              endingBefore: query.ending_before,
              limit: query.limit,
            }
          )
        : {
            ids: await readIds(
              { AND: [rows.data, { id: { in: query.ids } }] },
              []
            ),
            hasMore: false,
          }
      const [items, totals] = await Promise.all([
        page.ids.length ? list.items(request, page.ids) : [],
        view ? list.totals?.({ AND: [rows.data, view.data.where] }) : undefined,
      ])
      return sendProjectsList(
        res,
        {
          data: {
            items: inIdOrder(items, page.ids),
            hasMore: page.hasMore,
            totals,
          },
          error: null,
        },
        `${req.baseUrl}${req.path}`
      )
    },

    async counts(req: Request, res: Response) {
      const query = z
        .strictObject({ ...scope, ...countsSchema })
        .parse(req.query)
      const opened = await openListRequest(req, res)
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

    /**
     * The records before and after one in the list it was opened from. A record
     * the view no longer matches, or the caller can't see, has neither.
     */
    async neighbours(req: Request, res: Response) {
      const { anchor, ...query } = z
        .strictObject({ ...scope, ...neighbourSchema })
        .parse(req.query)
      const opened = await openListRequest(req, res)
      if (opened.error !== null) return sendProjectsResult(res, opened)
      const request = opened.data
      const [view, rows] = await Promise.all([
        resolve(request, query as ListViewParams),
        list.where(request, query as unknown as Scope & { q?: string }),
      ])
      if (view.error !== null) return sendProjectsResult(res, view)
      if (rows.error !== null) return sendProjectsResult(res, rows)
      const where = { AND: [rows.data, view.data.where] }
      // A list read in full may sort by a column with no value, which a
      // database cursor can't step across, so it is stepped here instead.
      const data = list.long
        ? await findCollectionNeighbours({
            where,
            orderBy: [...view.data.orderBy, { id: 'asc' }] as never,
            id: anchor,
            count: async (args) =>
              (await list.model().count(args as never)) as number,
            first: async (args) => {
              const found = (await list.model().findMany({
                ...args,
                take: 1,
                select: { id: true },
              } as never)) as Array<{ id: string }>
              return found[0] ?? null
            },
          })
        : neighboursIn(await readIds(where, view.data.orderBy), anchor)
      return sendProjectsResult(res, { data, error: null })
    },

    async viewFields(req: Request, res: Response) {
      const query = z.strictObject(scope).parse(req.query)
      const opened = await openListRequest(req, res)
      if (opened.error !== null) return sendProjectsResult(res, opened)
      const options = (await list.options?.(opened.data, query as Scope)) ?? {}
      return sendProjectsResult(res, {
        data: viewFields(resource, options),
        error: null,
      })
    },
  }
}

/** What every list answers, whether or not its records step. */
export type ResourceListHandlers = Pick<
  ReturnType<typeof resourceListHandlers>,
  'list' | 'counts' | 'viewFields'
>

/** Serves a list's rows, counts and fields at one path, behind one guard. */
export function routeResourceList(
  router: Router,
  path: string,
  guards: RequestHandler[],
  handlers: ResourceListHandlers,
  /** The older list at the same path, for requests that name no view. */
  older?: Handler
) {
  const under = path === '/' ? '' : path
  router.get(`${under}/counts`, guards, handlers.counts)
  router.get(`${under}/view-fields`, guards, handlers.viewFields)
  router.get(path, guards, older ? viewOr(handlers.list, older) : handlers.list)
}

type Handler = (req: Request, res: Response, next: NextFunction) => unknown

/** Runs a view when the request names one, and the older list otherwise. */
export function viewOr(view: Handler, older: Handler): RequestHandler {
  return (req, res, next) =>
    (asksForView(req) ? view : older)(req, res, next) as void
}
