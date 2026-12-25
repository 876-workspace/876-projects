import { EVIDENCE_WHERE } from './issue-dependency-satisfaction.js'
import { issueLabelTermWhere } from './label-term-where.js'
import type {
  IssueFilter,
  IssueFilterCondition,
  IssueFilterOperator,
  IssueFilterValue,
} from '@876/projects/contracts'

/**
 * Mirrors issue-links.service.ts. A blocker or predecessor unblocks when its
 * issue status is terminal in either the legacy status key or workflow state.
 */
const TERMINAL_STATUSES = ['done', 'canceled'] as const
const TERMINAL_CATEGORIES = ['completed', 'canceled'] as const

type Where = Record<string, unknown>

function assertNever(value: never): never {
  throw new Error(`Unhandled issue filter value: ${String(value)}`)
}

function unsupported(operator: IssueFilterOperator): never {
  throw new Error(`${operator} is not supported for this field`)
}

function stringValue(value: IssueFilterValue | undefined): string {
  if (typeof value !== 'string') assertNever(value as never)
  return value
}

function stringValues(value: IssueFilterValue | undefined): string[] {
  if (!Array.isArray(value)) assertNever(value as never)
  const strings = value.filter(
    (entry): entry is string => typeof entry === 'string'
  )
  if (strings.length !== value.length) assertNever(value as never)
  return strings
}

function numberValue(value: IssueFilterValue | undefined): number {
  if (typeof value !== 'number') assertNever(value as never)
  return value
}

function numberValues(value: IssueFilterValue | undefined): [number, number] {
  if (!Array.isArray(value) || value.length !== 2) assertNever(value as never)
  const first = value[0]
  const second = value[1]
  if (typeof first !== 'number' || typeof second !== 'number')
    assertNever(value as never)
  return [first, second]
}

function booleanValue(value: IssueFilterValue | undefined): boolean {
  if (typeof value !== 'boolean') assertNever(value as never)
  return value
}

function equalsWhere(column: string, value: string | number | bigint): Where {
  return { [column]: { equals: value } }
}

function nullableNotEquals(
  column: string,
  value: string,
  nullable: boolean
): Where {
  if (!nullable) return { [column]: { not: value } }
  return {
    OR: [{ [column]: null }, { [column]: { not: value } }],
  }
}

function nullableNotIn(
  column: string,
  values: string[],
  nullable: boolean
): Where {
  if (!nullable) return { [column]: { notIn: values } }
  return {
    OR: [{ [column]: null }, { [column]: { notIn: values } }],
  }
}

function selectWhere(
  column: string,
  operator: IssueFilterOperator,
  value: IssueFilterValue | undefined,
  nullable: boolean
): Where {
  switch (operator) {
    case 'is':
      return equalsWhere(column, stringValue(value))
    case 'isNot':
      return nullableNotEquals(column, stringValue(value), nullable)
    case 'isAnyOf':
      return { [column]: { in: stringValues(value) } }
    case 'isNoneOf':
      return nullableNotIn(column, stringValues(value), nullable)
    case 'isEmpty':
      return { [column]: null }
    case 'isNotEmpty':
      return { [column]: { not: null } }
    case 'before':
    case 'after':
    case 'between':
    case 'gt':
    case 'lt':
      unsupported(operator)
    default:
      return unsupported(operator)
  }
}

function numberWhere(
  column: string,
  operator: IssueFilterOperator,
  value: IssueFilterValue | undefined
): Where {
  switch (operator) {
    case 'is':
      return equalsWhere(column, numberValue(value))
    case 'isNot':
      return {
        OR: [{ [column]: null }, { [column]: { not: numberValue(value) } }],
      }
    case 'gt':
      return { [column]: { gt: numberValue(value) } }
    case 'lt':
      return { [column]: { lt: numberValue(value) } }
    case 'between': {
      const [from, to] = numberValues(value)
      return { [column]: { gte: from, lte: to } }
    }
    case 'isEmpty':
      return { [column]: null }
    case 'isNotEmpty':
      return { [column]: { not: null } }
    case 'isAnyOf':
    case 'isNoneOf':
    case 'before':
    case 'after':
      unsupported(operator)
    default:
      return unsupported(operator)
  }
}

function dateWhere(
  column: string,
  operator: IssueFilterOperator,
  value: IssueFilterValue | undefined
): Where {
  switch (operator) {
    case 'is':
      return equalsWhere(column, BigInt(numberValue(value)))
    case 'isNot':
      return {
        OR: [
          { [column]: null },
          { [column]: { not: BigInt(numberValue(value)) } },
        ],
      }
    case 'before':
      return { [column]: { lt: BigInt(numberValue(value)) } }
    case 'after':
      return { [column]: { gt: BigInt(numberValue(value)) } }
    case 'between': {
      const [from, to] = numberValues(value)
      return { [column]: { gte: BigInt(from), lte: BigInt(to) } }
    }
    case 'isEmpty':
      return { [column]: null }
    case 'isNotEmpty':
      return { [column]: { not: null } }
    case 'gt':
    case 'lt':
    case 'isAnyOf':
    case 'isNoneOf':
      unsupported(operator)
    default:
      return unsupported(operator)
  }
}

function projectWhere(
  operator: IssueFilterOperator,
  value: IssueFilterValue | undefined
): Where {
  const matches = (entry: string): Where =>
    entry.startsWith('prj_')
      ? { projectId: entry }
      : {
          project: {
            key: { equals: entry, mode: 'insensitive' },
          },
        }
  switch (operator) {
    case 'is':
      return matches(stringValue(value))
    case 'isNot':
      return { NOT: matches(stringValue(value)) }
    case 'isAnyOf':
      return { OR: stringValues(value).map(matches) }
    case 'isNoneOf':
      return { NOT: { OR: stringValues(value).map(matches) } }
    case 'isEmpty':
      return { projectId: null }
    case 'isNotEmpty':
      return { projectId: { not: null } }
    case 'before':
    case 'after':
    case 'between':
    case 'gt':
    case 'lt':
      unsupported(operator)
    default:
      return unsupported(operator)
  }
}

function statusWhere(
  operator: IssueFilterOperator,
  value: IssueFilterValue | undefined
): Where {
  const matches = (entries: string[]): Where => {
    const ids = entries.filter((entry) => entry.startsWith('wfs_'))
    const keys = entries.filter((entry) => !entry.startsWith('wfs_'))
    const conditions: Where[] = []
    if (keys.length) conditions.push({ status: { in: keys } })
    if (ids.length) conditions.push({ workflowStateId: { in: ids } })
    return conditions.length === 1 ? conditions[0]! : { OR: conditions }
  }
  switch (operator) {
    case 'is':
    case 'isAnyOf':
      return matches(
        operator === 'is' ? [stringValue(value)] : stringValues(value)
      )
    case 'isNot':
      return { NOT: matches([stringValue(value)]) }
    case 'isNoneOf':
      return { NOT: matches(stringValues(value)) }
    case 'isEmpty':
    case 'isNotEmpty':
    case 'before':
    case 'after':
    case 'between':
    case 'gt':
    case 'lt':
      unsupported(operator)
    default:
      return unsupported(operator)
  }
}

function typeWhere(
  operator: IssueFilterOperator,
  value: IssueFilterValue | undefined
): Where {
  switch (operator) {
    case 'is': {
      const entry = stringValue(value)
      return entry.startsWith('wit_')
        ? { workItemTypeId: entry }
        : { typeKey: entry }
    }
    case 'isNot': {
      const entry = stringValue(value)
      return {
        NOT: entry.startsWith('wit_')
          ? { workItemTypeId: entry }
          : { typeKey: entry },
      }
    }
    case 'isAnyOf': {
      const entries = stringValues(value)
      const ids = entries.filter((entry) => entry.startsWith('wit_'))
      const keys = entries.filter((entry) => !entry.startsWith('wit_'))
      const conditions: Where[] = []
      if (keys.length) conditions.push({ typeKey: { in: keys } })
      if (ids.length) conditions.push({ workItemTypeId: { in: ids } })
      return conditions.length === 1 ? conditions[0]! : { OR: conditions }
    }
    case 'isNoneOf': {
      const entries = stringValues(value)
      const ids = entries.filter((entry) => entry.startsWith('wit_'))
      const keys = entries.filter((entry) => !entry.startsWith('wit_'))
      const conditions: Where[] = []
      if (keys.length) conditions.push({ typeKey: { in: keys } })
      if (ids.length) conditions.push({ workItemTypeId: { in: ids } })
      return {
        NOT: conditions.length === 1 ? conditions[0]! : { OR: conditions },
      }
    }
    case 'isEmpty':
    case 'isNotEmpty':
    case 'before':
    case 'after':
    case 'between':
    case 'gt':
    case 'lt':
      unsupported(operator)
    default:
      return unsupported(operator)
  }
}

function labelWhere(
  operator: IssueFilterOperator,
  value: IssueFilterValue | undefined
): Where {
  const matches = (entries: string[]) => ({
    labels: {
      some: {
        OR: entries.map((entry) => issueLabelTermWhere(entry)),
      },
    },
  })
  switch (operator) {
    case 'is':
    case 'isAnyOf':
      return matches(
        operator === 'is' ? [stringValue(value)] : stringValues(value)
      )
    case 'isNot':
      return { labels: { none: matches([stringValue(value)]).labels.some } }
    case 'isNoneOf':
      return { labels: { none: matches(stringValues(value)).labels.some } }
    case 'isEmpty':
      return { labels: { none: {} } }
    case 'isNotEmpty':
      return { labels: { some: {} } }
    case 'before':
    case 'after':
    case 'between':
    case 'gt':
    case 'lt':
      unsupported(operator)
    default:
      return unsupported(operator)
  }
}

function parentWhere(
  operator: IssueFilterOperator,
  value: IssueFilterValue | undefined
): Where {
  switch (operator) {
    case 'has':
      return { parentIssueId: { not: null } }
    case 'none':
      return { parentIssueId: null }
    case 'is':
      return { parentIssueId: stringValue(value) }
    case 'isNot':
      return {
        OR: [
          { parentIssueId: null },
          { parentIssueId: { not: stringValue(value) } },
        ],
      }
    case 'isAnyOf':
    case 'isNoneOf':
    case 'isEmpty':
    case 'isNotEmpty':
    case 'before':
    case 'after':
    case 'between':
    case 'gt':
    case 'lt':
      unsupported(operator)
    default:
      return unsupported(operator)
  }
}

/**
 * Read-derived `blocked`, expressed as a bounded EXISTS subquery. It matches
 * summarizeLinks: a predecessor blocks this issue until its dependency's
 * satisfiedWhen rule holds (done, merged, deployed or accepted); a canceled
 * predecessor never blocks.
 */
export function blockedIssueWhere(tenantId: string): Where {
  const activeSource = {
    tenantId,
    status: { notIn: [...TERMINAL_STATUSES] },
    workflowState: { category: { notIn: [...TERMINAL_CATEGORIES] } },
  }
  return {
    OR: [
      {
        successorLinks: {
          some: {
            tenantId,
            OR: [
              { satisfiedWhen: 'completed', predecessor: activeSource },
              ...(['merged', 'deployed', 'accepted'] as const).map(
                (rule) => ({
                  satisfiedWhen: rule,
                  predecessor: {
                    tenantId,
                    status: { not: 'canceled' },
                    workflowState: { category: { not: 'canceled' } },
                    NOT: EVIDENCE_WHERE[rule],
                  },
                })
              ),
            ],
          },
        },
      },
    ],
  }
}

/**
 * Open Issues of one Project that a not-done blocker holds up. A finished or
 * deleted Issue is never counted, whatever still points at it.
 */
export function openBlockedProjectIssuesWhere(
  tenantId: string,
  projectId: string
): Where {
  return {
    tenantId,
    projectId,
    deletedAt: null,
    archivedAt: null,
    status: { notIn: [...TERMINAL_STATUSES] },
    workflowState: { category: { notIn: [...TERMINAL_CATEGORIES] } },
    ...blockedIssueWhere(tenantId),
  }
}

function booleanWhere(
  field:
    | 'blocked'
    | 'archived'
    | 'hasDevelopmentLink'
    | 'agentActive'
    | 'needsVerification',
  tenantId: string,
  value: IssueFilterValue | undefined
): Where {
  const enabled = booleanValue(value)
  switch (field) {
    case 'blocked': {
      const blocked = blockedIssueWhere(tenantId)
      return enabled ? blocked : { NOT: blocked }
    }
    case 'archived':
      return { archivedAt: enabled ? { not: null } : null }
    case 'hasDevelopmentLink':
      return enabled
        ? { developmentLinks: { some: { tenantId } } }
        : { developmentLinks: { none: { tenantId } } }
    case 'agentActive':
      return enabled
        ? {
            runs: {
              some: {
                tenantId,
                status: {
                  in: [
                    'proposed',
                    'planning',
                    'ready',
                    'implementing',
                    'verifying',
                    'blocked',
                  ],
                },
              },
            },
          }
        : {
            runs: {
              none: {
                tenantId,
                status: {
                  in: [
                    'proposed',
                    'planning',
                    'ready',
                    'implementing',
                    'verifying',
                    'blocked',
                  ],
                },
              },
            },
          }
    case 'needsVerification':
      return enabled
        ? {
            OR: [
              {
                acceptanceCriteria: {
                  some: {
                    tenantId,
                    status: 'pending',
                  },
                },
              },
              {
                runs: {
                  some: {
                    tenantId,
                    status: { not: 'canceled' },
                    verifications: {
                      some: {
                        tenantId,
                        status: 'pending',
                      },
                    },
                  },
                },
              },
            ],
          }
        : {
            AND: [
              {
                acceptanceCriteria: {
                  none: {
                    tenantId,
                    status: 'pending',
                  },
                },
              },
              {
                runs: {
                  none: {
                    tenantId,
                    status: { not: 'canceled' },
                    verifications: {
                      some: {
                        tenantId,
                        status: 'pending',
                      },
                    },
                  },
                },
              },
            ],
          }
    default:
      return assertNever(field)
  }
}

export function issueConditionWhere(
  tenantId: string,
  condition: IssueFilterCondition
): Where {
  const { field, operator, value } = condition
  switch (field) {
    case 'status':
      return statusWhere(operator, value)
    case 'priority':
      return selectWhere('priority', operator, value, false)
    case 'assignee':
      return selectWhere('assigneeUserId', operator, value, true)
    case 'creator':
      return selectWhere('creatorUserId', operator, value, true)
    case 'project':
      return projectWhere(operator, value)
    case 'team':
      return selectWhere('teamId', operator, value, true)
    case 'goal':
      return selectWhere('goalId', operator, value, true)
    case 'cycle':
      return selectWhere('cycleId', operator, value, true)
    case 'release':
      return selectWhere('releaseId', operator, value, true)
    case 'type':
      return typeWhere(operator, value)
    case 'label':
      return labelWhere(operator, value)
    case 'estimate':
      return numberWhere('estimate', operator, value)
    case 'dueDate':
      return dateWhere('dueDate', operator, value)
    case 'createdAt':
      return dateWhere('createdAt', operator, value)
    case 'updatedAt':
      return dateWhere('updatedAt', operator, value)
    case 'parent':
      return parentWhere(operator, value)
    case 'blocked':
      return booleanWhere('blocked', tenantId, value)
    case 'archived':
      return booleanWhere('archived', tenantId, value)
    case 'hasDevelopmentLink':
      return booleanWhere('hasDevelopmentLink', tenantId, value)
    case 'agentActive':
      return booleanWhere('agentActive', tenantId, value)
    case 'needsVerification':
      return booleanWhere('needsVerification', tenantId, value)
    default:
      return assertNever(field)
  }
}

function groupToWhere(tenantId: string, group: IssueFilter['root']): Where {
  const children = group.children.map((child) =>
    child.kind === 'group'
      ? groupToWhere(tenantId, child)
      : issueConditionWhere(tenantId, child)
  )
  if (children.length === 0) return {}
  if (group.op === 'and') return { AND: children }
  return { OR: children }
}

export function issueFilterToPrismaWhere(
  tenantId: string,
  filter: IssueFilter
): Where {
  return groupToWhere(tenantId, filter.root)
}
