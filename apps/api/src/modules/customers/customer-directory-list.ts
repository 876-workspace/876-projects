import type { Request, Response } from 'express'
import { z } from 'zod'
import type { CustomerListRow } from '@876/projects/contracts'
import { customerViews } from '@876/projects/views'

import type { ProjectsError } from '../../http/errors.js'
import {
  sendProjectsList,
  sendProjectsResult,
  type ServiceResult,
} from '../../http/result.js'
import type { PrismaWhere } from '../../platform/views/compile.js'
import { listCounts, viewFields } from '../../platform/views/list-counts.js'
import { readableProjects } from '../list-views/project-scope.js'
import {
  countsSchema,
  openListRequest,
  pageSchema,
  resolveListView,
  type ListRequest,
  type ResourceListHandlers,
} from '../list-views/resource-list.js'
import {
  listBillingCustomers,
  type CustomersBillingCustomerList,
  type CustomersBillingCustomerListParams,
} from './billing.js'
import { database, type CustomerListDeps } from './customer-list-parts.js'
import { serializeCustomerSummary } from './customers.serializers.js'

const STATUSES = { active: 'ACTIVE', archived: 'ARCHIVED' } as const
type Status = keyof typeof STATUSES

/** Whether a view's condition lets customers of one status through. */
function allows(where: unknown, status: Status): boolean {
  return Object.entries(where as PrismaWhere).every(([key, value]) => {
    if (key === 'AND' || key === 'OR') {
      const parts = [value].flat()
      return key === 'AND'
        ? parts.every((part) => allows(part, status))
        : parts.some((part) => allows(part, status))
    }
    return (value as { in: string[] }).in.includes(status)
  })
}

const NO_CUSTOMERS: CustomersBillingCustomerList = {
  object: 'list',
  data: [],
  has_more: false,
  total_count: 0,
  url: '',
}

/**
 * Customers belong to the billing provider, so a view becomes a question it
 * can answer; the page it returns is never filtered here.
 */
export function customerDirectoryList(
  deps: CustomerListDeps
): ResourceListHandlers {
  async function read(
    { organizationId }: ListRequest,
    where: PrismaWhere,
    params: CustomersBillingCustomerListParams
  ): Promise<ServiceResult<CustomersBillingCustomerList>> {
    const allowed = (Object.keys(STATUSES) as Status[]).filter((status) =>
      allows(where, status)
    )
    if (allowed.length === 0) return { data: NO_CUSTOMERS, error: null }
    const page = await listBillingCustomers(deps.billing, organizationId, {
      ...params,
      ...(allowed.length === 1 ? { status: STATUSES[allowed[0]!] } : {}),
    })
    // Standalone installs have no customer directory: show an empty list.
    if (page.error?.code === 'projects/customers-billing-not-configured')
      return { data: NO_CUSTOMERS, error: null }
    return page.error === null
      ? page
      : { data: null, error: page.error as ProjectsError }
  }

  /** What this app adds to a page, without projects the caller can't open. */
  async function rows(
    request: ListRequest,
    { data }: CustomersBillingCustomerList
  ): Promise<CustomerListRow[]> {
    const { tenantId } = request
    const db = database(deps)
    const ids = { in: data.map((customer) => customer.id) }
    const readable = readableProjects(request)
    const [links, engagements] = await Promise.all([
      db.customerProjectLink.groupBy({
        by: ['billingCustomerId'],
        where: {
          tenantId,
          billingCustomerId: ids,
          ...(readable ? { projectId: { in: readable } } : {}),
        },
        _count: { _all: true },
      }),
      db.engagement.groupBy({
        by: ['billingCustomerId', 'status'],
        where: { tenantId, billingCustomerId: ids },
        _count: { _all: true },
      }),
    ])
    return data.map((customer) => {
      const own = engagements.filter(
        (row) => row.billingCustomerId === customer.id
      )
      const total = (counted: typeof own) =>
        counted.reduce((sum, row) => sum + row._count._all, 0)
      return serializeCustomerSummary(customer, {
        projectLinkCount:
          links.find((row) => row.billingCustomerId === customer.id)?._count
            ._all ?? 0,
        engagementCount: total(own),
        activeEngagementCount: total(
          own.filter((row) => row.status === 'active')
        ),
      })
    })
  }

  const resolve = (request: ListRequest, query: { view?: string }) =>
    resolveListView(request, query, {
      resource: customerViews,
      fieldMap: () => ({
        status: ({ value }) => ({ status: { in: value as string[] } }),
      }),
      sortMap: {},
    })

  return {
    async list(req: Request, res: Response) {
      const query = z.strictObject(pageSchema).parse(req.query)
      const opened = await openListRequest(req, res)
      if (opened.error !== null) return sendProjectsResult(res, opened)
      const request = opened.data
      const view = query.ids ? null : await resolve(request, query)
      if (view && view.error !== null) return sendProjectsResult(res, view)
      const page = await read(
        request,
        view?.data.where ?? {},
        query.ids
          ? { ids: query.ids, limit: query.ids.length }
          : {
              q: query.q,
              limit: query.limit,
              starting_after: query.starting_after,
              ending_before: query.ending_before,
            }
      )
      if (page.error !== null) return sendProjectsResult(res, page)
      return sendProjectsList(
        res,
        {
          data: {
            items: await rows(request, page.data),
            hasMore: page.data.has_more,
            totalCount: page.data.total_count,
          },
          error: null,
        },
        `${req.baseUrl}${req.path}`
      )
    },

    async counts(req: Request, res: Response) {
      const query = z.strictObject(countsSchema).parse(req.query)
      const opened = await openListRequest(req, res)
      if (opened.error !== null) return sendProjectsResult(res, opened)
      const request = opened.data
      const counted = await listCounts({
        resource: customerViews,
        params: query,
        groupColumns: {},
        resolve: async (params) => {
          const view = await resolve(request, params)
          return view.error !== null
            ? view
            : { data: view.data.where, error: null }
        },
        // A provider that doesn't count its customers gives no counts.
        countAll: (wheres) =>
          Promise.all(
            wheres.map(async (where) => {
              const page = await read(request, where, { q: query.q, limit: 1 })
              return page.data?.total_count ?? null
            })
          ),
        countBy: async () => [],
      })
      return sendProjectsResult(res, counted)
    },

    async viewFields(_req: Request, res: Response) {
      return sendProjectsResult(res, {
        data: viewFields(customerViews, {}),
        error: null,
      })
    },
  }
}
