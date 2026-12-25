import type { Request, Response } from 'express'
import type { CustomRecordListRow } from '@876/projects/contracts'
import {
  customModuleViews,
  moduleFieldId,
  moduleKeyOf,
  type ResourceViewsDefinition,
  type ViewOperator,
} from '@876/projects/views'

import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { sendProjectsError } from '../../http/result.js'
import {
  compileToPrismaWhere,
  type PrismaWhere,
  type ViewFieldBuilder,
  type ViewFieldPathMapping,
} from '../../platform/views/compile.js'
import {
  dateColumn,
  listCondition,
  ownColumn,
  searchColumns,
} from '../../platform/views/list-condition.js'
import {
  PROJECT_SCOPE,
  projectMatch,
  type ProjectScopeQuery,
} from '../list-views/project-scope.js'
import {
  resourceListHandlers,
  type ResourceListHandlers,
} from '../list-views/resource-list.js'
import {
  projectListWhere,
  requestProjectListScope,
} from '../software/project-access.js'
import * as tenants from '../tenants/index.js'
import {
  serializeCustomRecord,
  type CustomModuleRecordValueRow,
} from './custom-modules.serializers.js'
import { attestedRoleKeys, hasModuleAccess } from './module-access.js'

const MODULE_VIEW_PARTS = {
  id: true,
  key: true,
  pluralName: true,
  restrictedToRoleKeys: true,
  fields: { orderBy: [{ position: 'asc' }, { key: 'asc' }] },
  statuses: { orderBy: [{ position: 'asc' }, { key: 'asc' }] },
} satisfies Prisma.CustomModuleSelect
type ViewedModule = Prisma.CustomModuleGetPayload<{
  select: typeof MODULE_VIEW_PARTS
}>
type ModuleField = ViewedModule['fields'][number]

/** A module the caller's roles let them open, or null. */
async function openModule(
  tenantId: string,
  key: string,
  roleKeys: readonly string[]
): Promise<ViewedModule | null> {
  const found = await prisma.customModule.findFirst({
    where: { tenantId, key, deletedAt: null },
    select: MODULE_VIEW_PARTS,
  })
  return found && hasModuleAccess(found.restrictedToRoleKeys, roleKeys)
    ? found
    : null
}

/** The views of the module a resource key names, or null when it has none. */
export async function openModuleViews(
  tenantId: string,
  resourceKey: string,
  roleKeys: readonly string[]
): Promise<ResourceViewsDefinition | null> {
  const key = moduleKeyOf(resourceKey)
  const found = key && (await openModule(tenantId, key, roleKeys))
  return found ? customModuleViews(found) : null
}

/** A record without a value for a field has no row for it. */
const OPPOSITE: Partial<Record<ViewOperator, ViewOperator>> = {
  'is-not': 'is',
  'does-not-contain': 'contains',
  'not-equals': 'equals',
  'is-none-of': 'is-any-of',
  'has-none': 'has-any',
  'is-empty': 'is-not-empty',
}

type MatchValue = (operator: ViewOperator, value: unknown) => PrismaWhere

const INTEGER_LIMIT = 2_147_483_647
/** Whole numbers that a condition on any number still means. */
const whole = (value: number, round: (value: number) => number) =>
  Math.max(-INTEGER_LIMIT, Math.min(INTEGER_LIMIT, round(value)))

const matchInteger: MatchValue = (operator, value) => {
  if (operator === 'between') {
    const [from, to] = value as [number, number]
    return {
      integerValue: { gte: whole(from, Math.ceil), lte: whole(to, Math.floor) },
    }
  }
  const number = value as number
  if (operator === 'greater-than')
    return { integerValue: { gt: whole(number, Math.floor) } }
  if (operator === 'less-than')
    return { integerValue: { lt: whole(number, Math.ceil) } }
  return whole(number, Math.round) === number
    ? { integerValue: number }
    : { id: { in: [] } }
}

/** How one stored value of a field meets a condition, never its opposite. */
function valueMatch(
  fieldType: string,
  compile: (mapping: ViewFieldPathMapping) => PrismaWhere
): MatchValue {
  switch (fieldType) {
    case 'number':
      return matchInteger
    case 'decimal':
      return () => compile({ path: 'decimalValue', type: 'number' })
    case 'date':
      return () => compile(dateColumn('dateValue'))
    case 'boolean':
      return () => ({ booleanValue: true })
    case 'select':
      return (_operator, value) => ({ selectKey: { in: value as string[] } })
    case 'multi-select':
      return (_operator, value) => ({
        selectKeys: { hasSome: value as string[] },
      })
    case 'user':
      return (_operator, value) =>
        value ? { stringValue: { in: value as string[] } } : {}
    default:
      return () => compile({ path: 'stringValue', type: 'text' })
  }
}

/** A condition on a field's values. Field IDs come from the module's rows. */
function fieldCondition(field: ModuleField): ViewFieldBuilder {
  const some = (match: PrismaWhere): PrismaWhere => ({
    values: { some: { fieldId: field.id, ...match } },
  })
  return ({ field: id, operator, value, context }) => {
    const positive = OPPOSITE[operator] ?? operator
    // Clearing a value removes its row, so any row is a value.
    if (positive === 'is-not-empty')
      return operator === 'is-empty' ? { NOT: some({}) } : some({})
    const match = valueMatch(field.fieldType, (mapping) =>
      compileToPrismaWhere(
        {
          logic: 'and',
          conditions: [{ field: id, operator: positive, value } as never],
        },
        { [id]: mapping },
        // The type comes from how the value is stored.
        { ...context, resource: undefined }
      )
    )(positive, value)
    // A box nobody ticked reads as "no".
    const negative =
      field.fieldType === 'boolean' ? value === false : positive !== operator
    return negative ? { NOT: some(match) } : some(match)
  }
}

/** How many records hold each choice of a select field, and how many none. */
const choiceCounts = (field: ModuleField) => async (where: PrismaWhere) => {
  const values = { fieldId: field.id, selectKey: { not: null } }
  const [chosen, none] = await Promise.all([
    prisma.customModuleRecordValue.groupBy({
      by: ['selectKey'],
      where: { ...values, record: { is: where } },
      _count: { _all: true },
    }),
    prisma.customModuleRecord.count({
      where: { AND: [where, { NOT: { values: { some: values } } }] },
    }),
  ])
  return [
    ...chosen.map((row) => ({ value: row.selectKey, count: row._count._all })),
    { value: null, count: none },
  ]
}

/** The records of one module, by the fields and statuses it has right now. */
function recordList(module: ViewedModule): ResourceListHandlers {
  return resourceListHandlers<ProjectScopeQuery, CustomRecordListRow>({
    resource: customModuleViews(module),
    scope: PROJECT_SCOPE,
    model: () => prisma.customModuleRecord,
    async where(request, query) {
      const project = query.project ? await projectMatch(request, query) : null
      if (project && project.error !== null) return project
      const scope = await requestProjectListScope(request.req, request.res)
      return {
        data: {
          AND: [
            {
              tenantId: request.tenantId,
              moduleId: module.id,
              deletedAt: null,
            },
            projectListWhere(scope),
            project?.data ?? {},
            searchColumns(query.q, 'title'),
          ],
        },
        error: null,
      }
    },
    fieldMap: () => ({
      title: { path: 'title', type: 'text' },
      status: { path: 'statusKey' },
      project: listCondition(ownColumn, 'projectId', true),
      createdBy: listCondition(ownColumn, 'createdBy', true),
      createdAt: dateColumn('createdAt'),
      updatedAt: dateColumn('updatedAt'),
      ...Object.fromEntries(
        module.fields.map((field) => [
          moduleFieldId(field.key),
          fieldCondition(field),
        ])
      ),
    }),
    sortMap: {
      createdAt: 'createdAt',
      updatedAt: 'updatedAt',
      title: 'title',
    },
    groups: {
      status: 'statusKey',
      project: 'projectId',
      ...Object.fromEntries(
        module.fields
          .filter((field) => field.fieldType === 'select')
          .map((field) => [moduleFieldId(field.key), choiceCounts(field)])
      ),
    },
    async items({ tenantId }, ids) {
      const rows = await prisma.customModuleRecord.findMany({
        where: { tenantId, moduleId: module.id, id: { in: ids } },
        include: { values: { include: { field: true } } },
      })
      const projects = await prisma.project.findMany({
        where: {
          tenantId,
          id: { in: rows.flatMap((row) => row.projectId ?? []) },
        },
        select: { id: true, name: true },
      })
      return rows.map(({ values, ...row }) => ({
        ...serializeCustomRecord(
          row,
          module.key,
          values as unknown as CustomModuleRecordValueRow[]
        ),
        projectName:
          projects.find(({ id }) => id === row.projectId)?.name ?? null,
      }))
    },
  })
}

/** Finds the module a request names, then serves its list. */
const forModule =
  (endpoint: keyof ResourceListHandlers) =>
  async (req: Request, res: Response) => {
    const tenant = await tenants.resolveTenant(
      String(req.params.organizationId)
    )
    if (!tenant) return sendProjectsError(res, 'projects/tenant-not-found')
    const found = await openModule(
      tenant.id,
      String(req.params.moduleKey),
      attestedRoleKeys(req, res)
    )
    return found
      ? recordList(found)[endpoint](req, res)
      : sendProjectsError(res, 'projects/custom-module-not-found')
  }

export const customRecordList: ResourceListHandlers = {
  list: forModule('list'),
  counts: forModule('counts'),
  viewFields: forModule('viewFields'),
}
