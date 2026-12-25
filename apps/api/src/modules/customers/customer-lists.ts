import type {
  AgreementListRow,
  ApprovalListRow,
  ClientRequestListRow,
  CustomerDocumentListRow,
  EngagementListRow,
} from '@876/projects/contracts'
import {
  agreementViews,
  approvalViews,
  clientRequestViews,
  customerDocumentViews,
  engagementViews,
} from '@876/projects/views'

import {
  fromDbUnixSeconds,
  nullableFromDbUnixSeconds,
} from '../../platform/timestamps.js'
import type {
  PrismaWhere,
  ViewFieldBuilder,
} from '../../platform/views/compile.js'
import {
  dateColumn,
  derivedCondition,
  listCondition,
  ownColumn,
  searchColumns,
} from '../../platform/views/list-condition.js'
import { readableProjects } from '../list-views/project-scope.js'
import {
  resourceListHandlers,
  type ListRequest,
} from '../list-views/resource-list.js'
import { serializeAgreement } from './agreements.serializers.js'
import { serializeApproval } from './approvals.serializers.js'
import {
  customerNames,
  customerOptions,
  database,
  engagementKey,
  ENGAGEMENT_NAME,
  engagementOptions,
  engagementRef,
  searchRecords,
  searchSubjects,
  subjectNames,
  visibleProject,
  visibleSubject,
  type CustomerListDeps,
} from './customer-list-parts.js'
import { serializeProjectSummary } from './customers.serializers.js'
import { serializeDocumentEntry } from './document-register.serializers.js'
import { serializeClientRequest } from './requests.serializers.js'

const emptyLast = (column: string) => (direction: 'asc' | 'desc') => [
  { [column]: { sort: direction, nulls: 'last' } },
]

const PROJECT = { id: true, tenantId: true, key: true, name: true } as const

/** Engagements by their projects, of which only the readable ones count. */
function engagementProject(request: ListRequest): ViewFieldBuilder {
  const readable = readableProjects(request)
  const linked = (ids?: string[]): PrismaWhere => ({
    projects: {
      some: {
        AND: [
          ...(readable ? [{ projectId: { in: readable } }] : []),
          ...(ids ? [{ projectId: { in: ids } }] : []),
        ],
      },
    },
  })
  return ({ operator, value }) => {
    const ids = value as string[] | undefined
    if (operator === 'is-empty') return { NOT: linked() }
    if (operator === 'is-not-empty') return linked()
    return operator === 'has-none' ? { NOT: linked(ids) } : linked(ids)
  }
}

export const engagementList = (deps: CustomerListDeps) =>
  resourceListHandlers<object, EngagementListRow>({
    resource: engagementViews,
    model: () => database(deps).engagement,
    where: async ({ tenantId }, { q }) => ({
      data: { AND: [{ tenantId }, searchRecords(q, 'eng', 'name')] },
      error: null,
    }),
    fieldMap: (request) => ({
      name: { path: 'name', type: 'text' },
      status: { path: 'status' },
      type: { path: 'type' },
      customer: listCondition(ownColumn, 'billingCustomerId', false),
      project: engagementProject(request),
      owner: listCondition(ownColumn, 'ownerUserId', false),
      startsAt: dateColumn('startsAt', true),
      targetEndAt: dateColumn('targetEndAt', true),
      warrantyEndsAt: dateColumn('warrantyEndsAt', true),
      createdAt: dateColumn('createdAt'),
      updatedAt: dateColumn('updatedAt'),
    }),
    sortMap: {
      number: 'number',
      name: 'name',
      targetEndAt: emptyLast('targetEndAt'),
      createdAt: 'createdAt',
      updatedAt: 'updatedAt',
    },
    groups: {
      status: 'status',
      type: 'type',
      customer: 'billingCustomerId',
      owner: 'ownerUserId',
    },
    async options({ tenantId, organizationId }) {
      const rows = await database(deps).engagement.findMany({
        where: { tenantId },
        distinct: ['billingCustomerId'],
        select: { billingCustomerId: true },
      })
      return { customer: await customerOptions(deps, organizationId, rows) }
    },
    async items(request, ids) {
      const { tenantId, organizationId } = request
      const db = database(deps)
      const rows = await db.engagement.findMany({
        where: { tenantId, id: { in: ids } },
        include: { projects: { select: { projectId: true } } },
      })
      const readable = readableProjects(request)
      const [names, projects] = await Promise.all([
        customerNames(
          deps,
          organizationId,
          rows.map((row) => row.billingCustomerId)
        ),
        db.project.findMany({
          where: {
            AND: [
              { tenantId },
              {
                id: {
                  in: rows.flatMap((row) =>
                    row.projects.map((link) => link.projectId)
                  ),
                },
              },
              ...(readable ? [{ id: { in: readable } }] : []),
            ],
          },
          select: PROJECT,
        }),
      ])
      return rows.map((row) => ({
        id: row.id,
        key: engagementKey(row.number),
        name: row.name,
        type: row.type as EngagementListRow['type'],
        status: row.status as EngagementListRow['status'],
        billingCustomerId: row.billingCustomerId,
        customerName: names.get(row.billingCustomerId) ?? null,
        ownerUserId: row.ownerUserId,
        projects: projects
          .filter(({ id }) => row.projects.some((l) => l.projectId === id))
          .map((project) => serializeProjectSummary(project)!),
        startsAt: nullableFromDbUnixSeconds(row.startsAt),
        targetEndAt: nullableFromDbUnixSeconds(row.targetEndAt),
        warrantyEndsAt: nullableFromDbUnixSeconds(row.warrantyEndsAt),
        createdAt: fromDbUnixSeconds(row.createdAt),
        updatedAt: fromDbUnixSeconds(row.updatedAt),
      }))
    },
  })

/** The disposition an AI triage suggested, if one ran and reads as one. */
function suggestedDisposition(
  assessment: unknown
): ClientRequestListRow['suggestion'] {
  const suggested = (assessment as { recommendedDisposition?: unknown } | null)
    ?.recommendedDisposition
  return clientRequestViews.fieldsById.decision!.options!.some(
    ({ value }) => value === suggested
  )
    ? (suggested as ClientRequestListRow['suggestion'])
    : null
}

export const clientRequestList = (deps: CustomerListDeps) =>
  resourceListHandlers<object, ClientRequestListRow>({
    resource: clientRequestViews,
    model: () => database(deps).clientRequest,
    where: async (request, { q }) => ({
      data: {
        AND: [
          { tenantId: request.tenantId },
          visibleProject(request),
          searchRecords(q, 'req', 'subject', 'body'),
        ],
      },
      error: null,
    }),
    fieldMap: () => ({
      subject: { path: 'subject', type: 'text', nullable: true },
      decision: { path: 'disposition' },
      type: { path: 'classification' },
      customer: listCondition(ownColumn, 'billingCustomerId', false),
      engagement: listCondition(ownColumn, 'engagementId', true),
      project: listCondition(ownColumn, 'projectId', true),
      decidedBy: listCondition(ownColumn, 'decidedByUserId', true),
      createdAt: dateColumn('createdAt'),
      decidedAt: dateColumn('decidedAt', true),
      updatedAt: dateColumn('updatedAt'),
    }),
    sortMap: {
      number: 'number',
      createdAt: 'createdAt',
      decidedAt: emptyLast('decidedAt'),
      updatedAt: 'updatedAt',
    },
    groups: {
      decision: 'disposition',
      type: 'classification',
      customer: 'billingCustomerId',
      engagement: 'engagementId',
      project: 'projectId',
    },
    async options(request) {
      const { tenantId, organizationId } = request
      const visible = { AND: [{ tenantId }, visibleProject(request)] }
      const rows = await database(deps).clientRequest.findMany({
        where: visible,
        distinct: ['billingCustomerId'],
        select: { billingCustomerId: true },
      })
      const [customer, engagement] = await Promise.all([
        customerOptions(deps, organizationId, rows),
        engagementOptions(deps, {
          tenantId,
          clientRequests: { some: visible },
        }),
      ])
      return { customer, engagement }
    },
    async items({ tenantId, organizationId }, ids) {
      const db = database(deps)
      const rows = await db.clientRequest.findMany({
        where: { tenantId, id: { in: ids } },
        include: { engagement: { select: ENGAGEMENT_NAME } },
      })
      const [names, projects] = await Promise.all([
        customerNames(
          deps,
          organizationId,
          rows.map((row) => row.billingCustomerId)
        ),
        db.project.findMany({
          where: {
            tenantId,
            id: { in: rows.flatMap((row) => row.projectId ?? []) },
          },
          select: PROJECT,
        }),
      ])
      return rows.map(({ engagement, ...row }) => {
        const request = serializeClientRequest(row, {
          project: projects.find(({ id }) => id === row.projectId),
        })
        return {
          id: request.id,
          number: request.number,
          subject: request.subject,
          fromCrm: request.crmRequestId !== null,
          classification: request.classification,
          disposition: request.disposition,
          billingCustomerId: request.billingCustomerId,
          customerName: names.get(request.billingCustomerId) ?? null,
          engagement: engagementRef(engagement),
          project: request.project,
          suggestion: suggestedDisposition(row.aiAssessment),
          decidedByUserId: request.decidedByUserId,
          decidedAt: request.decidedAt,
          createdAt: request.createdAt,
        }
      })
    },
  })

export const approvalList = (deps: CustomerListDeps) =>
  resourceListHandlers<object, ApprovalListRow>({
    resource: approvalViews,
    model: () => database(deps).approval,
    where: async (request, { q }) => ({
      data: {
        AND: [
          { tenantId: request.tenantId },
          await visibleSubject(deps, request),
          await searchSubjects(deps, request, q),
        ],
      },
      error: null,
    }),
    fieldMap: () => ({
      decision: { path: 'decision' },
      subject: { path: 'subjectType' },
      kind: { path: 'kind' },
      method: { path: 'method', nullable: true },
      requestedBy: listCondition(ownColumn, 'requestedByUserId', false),
      requestedAt: dateColumn('requestedAt'),
      decidedAt: dateColumn('decidedAt', true),
    }),
    sortMap: {
      requestedAt: 'requestedAt',
      decidedAt: emptyLast('decidedAt'),
    },
    groups: {
      decision: 'decision',
      subject: 'subjectType',
      kind: 'kind',
      method: 'method',
      requestedBy: 'requestedByUserId',
    },
    async items(request, ids) {
      const rows = await database(deps).approval.findMany({
        where: { tenantId: request.tenantId, id: { in: ids } },
      })
      const subjectOf = await subjectNames(deps, request, rows)
      return rows.map((row) => {
        const subject = subjectOf(row)
        const approval = serializeApproval(row)
        return {
          id: approval.id,
          subjectType: approval.subjectType,
          subjectId: approval.subjectId,
          subjectName: subject?.name ?? null,
          subjectHash: approval.subjectHash,
          engagement: engagementRef(subject?.engagement ?? null),
          kind: approval.kind,
          decision: approval.decision,
          exceptions: approval.exceptions,
          method: approval.method,
          requestedByUserId: approval.requestedByUserId,
          requestedAt: approval.requestedAt,
          decidedAt: approval.decidedAt,
        }
      })
    },
  })

export const agreementList = (deps: CustomerListDeps) =>
  resourceListHandlers<object, AgreementListRow>({
    resource: agreementViews,
    model: () => database(deps).agreement,
    where: async ({ tenantId }, { q }) => ({
      data: { AND: [{ tenantId }, searchRecords(q, 'agr', 'title')] },
      error: null,
    }),
    fieldMap: () => ({
      title: { path: 'title', type: 'text' },
      status: { path: 'status' },
      type: { path: 'type' },
      customer: listCondition(ownColumn, 'billingCustomerId', false),
      engagement: listCondition(ownColumn, 'engagementId', true),
      effectiveAt: dateColumn('effectiveAt', true),
      expiresAt: dateColumn('expiresAt', true),
      executedAt: dateColumn('executedAt', true),
      createdAt: dateColumn('createdAt'),
    }),
    sortMap: {
      number: 'number',
      title: 'title',
      effectiveAt: emptyLast('effectiveAt'),
      expiresAt: emptyLast('expiresAt'),
      createdAt: 'createdAt',
    },
    groups: {
      status: 'status',
      type: 'type',
      customer: 'billingCustomerId',
      engagement: 'engagementId',
    },
    async options({ tenantId, organizationId }) {
      const rows = await database(deps).agreement.findMany({
        where: { tenantId },
        distinct: ['billingCustomerId'],
        select: { billingCustomerId: true },
      })
      const [customer, engagement] = await Promise.all([
        customerOptions(deps, organizationId, rows),
        engagementOptions(deps, { tenantId, agreements: { some: {} } }),
      ])
      return { customer, engagement }
    },
    async items({ tenantId, organizationId }, ids) {
      const rows = await database(deps).agreement.findMany({
        where: { tenantId, id: { in: ids } },
        include: { engagement: { select: ENGAGEMENT_NAME } },
      })
      const names = await customerNames(
        deps,
        organizationId,
        rows.map((row) => row.billingCustomerId)
      )
      return rows.map(({ engagement, ...row }) => ({
        ...serializeAgreement(row),
        customerName: names.get(row.billingCustomerId) ?? null,
        engagement: engagementRef(engagement),
      }))
    },
  })

export const customerDocumentList = (deps: CustomerListDeps) =>
  resourceListHandlers<object, CustomerDocumentListRow>({
    resource: customerDocumentViews,
    model: () => database(deps).documentRegisterEntry,
    where: async (request, { q }) => ({
      data: {
        AND: [
          { tenantId: request.tenantId },
          await visibleSubject(deps, request),
          searchColumns(q, 'title', 'docType'),
        ],
      },
      error: null,
    }),
    fieldMap: () => ({
      title: { path: 'title', type: 'text' },
      type: { path: 'docType', type: 'text' },
      status: { path: 'status' },
      audience: { path: 'audience' },
      subject: { path: 'subjectType' },
      required: derivedCondition({
        yes: { required: true },
        no: { required: false },
      }),
      createdAt: dateColumn('createdAt'),
      updatedAt: dateColumn('updatedAt'),
    }),
    sortMap: {
      updatedAt: 'updatedAt',
      createdAt: 'createdAt',
      title: 'title',
    },
    groups: {
      status: 'status',
      audience: 'audience',
      subject: 'subjectType',
      required: async (where) =>
        (
          await database(deps).documentRegisterEntry.groupBy({
            by: ['required'],
            where,
            _count: { _all: true },
          })
        ).map((row) => ({
          value: row.required ? 'yes' : 'no',
          count: row._count._all,
        })),
    },
    async items(request, ids) {
      const rows = await database(deps).documentRegisterEntry.findMany({
        where: { tenantId: request.tenantId, id: { in: ids } },
      })
      const subjectOf = await subjectNames(deps, request, rows)
      return rows.map((row) => ({
        ...serializeDocumentEntry(row),
        subjectName: subjectOf(row)?.name ?? null,
      })) as CustomerDocumentListRow[]
    },
  })
