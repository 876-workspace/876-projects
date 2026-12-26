import type { IssueOrder } from '@876/projects/contracts'
import type { ViewOperator, ViewSort } from '@876/projects/views'

import type {
  PrismaWhere,
  ViewConditionInput,
  ViewFieldBuilder,
  ViewFieldMap,
  ViewSortMap,
} from '../../platform/views/compile.js'
import {
  listCondition,
  ownColumn,
} from '../../platform/views/list-condition.js'
import type {
  IssueFilterCondition,
  IssueFilterField,
  IssueFilterOperator,
} from '../list-views/index.js'
import { issueConditionWhere } from './issue-filter-query.js'

/** A view's operator, in the words the existing Issue conditions use. */
const OPERATORS: Partial<Record<ViewOperator, IssueFilterOperator>> = {
  'has-any': 'isAnyOf',
  'is-any-of': 'isAnyOf',
  'has-none': 'isNoneOf',
  'is-none-of': 'isNoneOf',
  'is-empty': 'isEmpty',
  'is-not-empty': 'isNotEmpty',
  is: 'is',
}

/** A field whose meaning the Issue conditions already know. */
function issueCondition(
  tenantId: string,
  field: IssueFilterField
): ViewFieldBuilder {
  return ({ operator, value }: ViewConditionInput): PrismaWhere => {
    let mapped = OPERATORS[operator]!
    // "has any" with no list means "has a value at all".
    if (value === undefined && operator === 'has-any') mapped = 'isNotEmpty'
    if (value === undefined && operator === 'has-none') mapped = 'isEmpty'
    const condition: IssueFilterCondition = {
      kind: 'condition',
      field,
      operator: mapped,
      ...(value === undefined
        ? {}
        : { value: value as IssueFilterCondition['value'] }),
    }
    return issueConditionWhere(tenantId, condition)
  }
}

/** Every filterable Issue field, scoped to one tenant. */
export function issueFieldMap(tenantId: string): ViewFieldMap {
  const condition = (field: IssueFilterField) => issueCondition(tenantId, field)
  const date = (path: string, nullable: boolean) => ({
    path,
    type: 'date' as const,
    dateStorage: 'unix-seconds' as const,
    nullable,
  })
  return {
    title: { path: 'title', type: 'text' },
    status: condition('status'),
    category: ({ operator, value }) => {
      const match = {
        workflowState: { is: { category: { in: value as string[] } } },
      }
      if (operator === 'is-empty') return { id: { in: [] } }
      if (operator === 'is-not-empty') return {}
      return operator === 'is-any-of' ? match : { NOT: match }
    },
    priority: condition('priority'),
    type: condition('type'),
    workKind: listCondition(ownColumn, 'workKind', true),
    assignee: condition('assignee'),
    creator: condition('creator'),
    project: condition('project'),
    team: condition('team'),
    goal: condition('goal'),
    cycle: condition('cycle'),
    release: condition('release'),
    taskList: listCondition(ownColumn, 'taskListId', true),
    label: condition('label'),
    parent: listCondition(ownColumn, 'parentIssueId', true),
    estimate: { path: 'estimate', type: 'number', nullable: true },
    dueDate: date('dueDate', true),
    createdAt: date('createdAt', false),
    updatedAt: date('updatedAt', false),
    completedAt: date('completedAt', true),
    blocked: condition('blocked'),
    archived: condition('archived'),
    hasDevelopmentLink: condition('hasDevelopmentLink'),
    agentActive: condition('agentActive'),
    needsVerification: condition('needsVerification'),
  }
}

export const ISSUE_SORT_MAP: ViewSortMap = {
  updatedAt: 'updatedAt',
  createdAt: 'createdAt',
  completedAt: 'completedAt',
  position: 'position',
  priority: 'priority',
}

export const ISSUE_GROUP_COLUMNS: Readonly<Record<string, string>> = {
  status: 'status',
  category: 'category',
  priority: 'priority',
  type: 'typeKey',
  workKind: 'workKind',
  assignee: 'assigneeUserId',
  project: 'projectId',
  team: 'teamId',
  goal: 'goalId',
  cycle: 'cycleId',
  release: 'releaseId',
}

/**
 * The older named order a sort asks for, so priority, manual and closed keep
 * their tie-breaks and paging. Undefined when the sort is something else.
 */
export function namedIssueOrder(sort: ViewSort): IssueOrder | undefined {
  if (sort.length !== 1) return undefined
  const [{ field, direction }] = sort as [ViewSort[number]]
  if (field === 'priority' && direction === 'asc') return 'priority'
  if (field === 'position' && direction === 'asc') return 'manual'
  if (direction !== 'desc') return undefined
  if (field === 'updatedAt') return 'updated'
  if (field === 'createdAt') return 'created'
  if (field === 'completedAt') return 'completed'
  return undefined
}
