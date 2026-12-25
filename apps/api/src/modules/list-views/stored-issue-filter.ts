import { z } from 'zod'

/**
 * The Issue filter older saved views and project templates hold. It is only
 * read, to turn those records into list views.
 */
const ISSUE_FILTER_VERSION = 1 as const
const ISSUE_FILTER_MAX_DEPTH = 3
const ISSUE_FILTER_MAX_CONDITIONS = 20

const ISSUE_FILTER_FIELDS = [
  'status',
  'priority',
  'assignee',
  'creator',
  'project',
  'team',
  'goal',
  'cycle',
  'release',
  'type',
  'label',
  'estimate',
  'dueDate',
  'createdAt',
  'updatedAt',
  'parent',
  'blocked',
  'archived',
  'hasDevelopmentLink',
  'agentActive',
  'needsVerification',
] as const

export type IssueFilterField = (typeof ISSUE_FILTER_FIELDS)[number]

const ISSUE_FILTER_OPERATORS = [
  'is',
  'isNot',
  'isAnyOf',
  'isNoneOf',
  'isEmpty',
  'isNotEmpty',
  'before',
  'after',
  'between',
  'gt',
  'lt',
  'has',
  'none',
] as const

export type IssueFilterOperator = (typeof ISSUE_FILTER_OPERATORS)[number]

const SELECT_OPERATORS = [
  'is',
  'isNot',
  'isAnyOf',
  'isNoneOf',
  'isEmpty',
  'isNotEmpty',
] as const
const REQUIRED_SELECT_OPERATORS = [
  'is',
  'isNot',
  'isAnyOf',
  'isNoneOf',
] as const
const DATE_OPERATORS = [
  'is',
  'isNot',
  'before',
  'after',
  'between',
  'isEmpty',
  'isNotEmpty',
] as const
const NUMBER_OPERATORS = [
  'is',
  'isNot',
  'gt',
  'lt',
  'between',
  'isEmpty',
  'isNotEmpty',
] as const
const PARENT_OPERATORS = ['has', 'none', 'is', 'isNot'] as const
const BOOLEAN_OPERATORS = ['is'] as const

/**
 * Operators are field-specific, so a stored filter cannot hold an operator
 * that has no meaning for its field.
 */
const ISSUE_FILTER_OPERATORS_BY_FIELD: Readonly<
  Record<IssueFilterField, readonly IssueFilterOperator[]>
> = {
  status: REQUIRED_SELECT_OPERATORS,
  priority: REQUIRED_SELECT_OPERATORS,
  assignee: SELECT_OPERATORS,
  creator: SELECT_OPERATORS,
  project: SELECT_OPERATORS,
  team: SELECT_OPERATORS,
  goal: SELECT_OPERATORS,
  cycle: SELECT_OPERATORS,
  release: SELECT_OPERATORS,
  type: REQUIRED_SELECT_OPERATORS,
  label: SELECT_OPERATORS,
  estimate: NUMBER_OPERATORS,
  dueDate: DATE_OPERATORS,
  createdAt: DATE_OPERATORS,
  updatedAt: DATE_OPERATORS,
  parent: PARENT_OPERATORS,
  blocked: BOOLEAN_OPERATORS,
  archived: BOOLEAN_OPERATORS,
  hasDevelopmentLink: BOOLEAN_OPERATORS,
  agentActive: BOOLEAN_OPERATORS,
  needsVerification: BOOLEAN_OPERATORS,
}

export type IssueFilterValue =
  string | number | boolean | readonly string[] | readonly number[]

export type IssueFilterCondition = {
  kind: 'condition'
  field: IssueFilterField
  operator: IssueFilterOperator
  value?: IssueFilterValue
}

export type IssueFilterGroup = {
  kind: 'group'
  op: 'and' | 'or'
  children: Array<IssueFilterGroup | IssueFilterCondition>
}

export type IssueFilter = {
  v: typeof ISSUE_FILTER_VERSION
  root: IssueFilterGroup
}

const emptyOperators = new Set<IssueFilterOperator>([
  'isEmpty',
  'isNotEmpty',
  'has',
  'none',
])
const multiOperators = new Set<IssueFilterOperator>(['isAnyOf', 'isNoneOf'])
const numberFields = new Set<IssueFilterField>(['estimate'])
const dateFields = new Set<IssueFilterField>([
  'dueDate',
  'createdAt',
  'updatedAt',
])

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== ''
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function validateValue(
  condition: IssueFilterCondition,
  context: z.RefinementCtx
): void {
  const { field, operator, value } = condition
  if (emptyOperators.has(operator)) {
    if (value !== undefined)
      context.addIssue({
        code: 'custom',
        path: ['value'],
        message: `${operator} does not take a value.`,
      })
    return
  }
  if (value === undefined) {
    context.addIssue({
      code: 'custom',
      path: ['value'],
      message: `${operator} requires a value.`,
    })
    return
  }
  if (ISSUE_FILTER_OPERATORS_BY_FIELD[field] === BOOLEAN_OPERATORS) {
    if (typeof value !== 'boolean')
      context.addIssue({
        code: 'custom',
        path: ['value'],
        message: `${field} expects true or false.`,
      })
    return
  }
  if (numberFields.has(field) || dateFields.has(field)) {
    if (operator === 'between') {
      if (
        !Array.isArray(value) ||
        value.length !== 2 ||
        !value.every(isFiniteNumber) ||
        Number(value[0]) > Number(value[1])
      )
        context.addIssue({
          code: 'custom',
          path: ['value'],
          message: 'between expects two ascending numbers.',
        })
      return
    }
    if (!isFiniteNumber(value))
      context.addIssue({
        code: 'custom',
        path: ['value'],
        message: `${field} expects a number.`,
      })
    return
  }
  if (multiOperators.has(operator)) {
    if (
      !Array.isArray(value) ||
      value.length === 0 ||
      !value.every(isNonEmptyString)
    )
      context.addIssue({
        code: 'custom',
        path: ['value'],
        message: `${operator} expects at least one value.`,
      })
    return
  }
  if (!isNonEmptyString(value))
    context.addIssue({
      code: 'custom',
      path: ['value'],
      message: `${field} expects a non-empty value.`,
    })
}

const issueFilterConditionSchema = z
  .strictObject({
    kind: z.literal('condition'),
    field: z.enum(ISSUE_FILTER_FIELDS),
    operator: z.enum(ISSUE_FILTER_OPERATORS),
    value: z
      .union([
        z.string(),
        z.number(),
        z.boolean(),
        z.array(z.string()),
        z.array(z.number()),
      ])
      .optional(),
  })
  .superRefine((condition, context) => {
    const allowed = ISSUE_FILTER_OPERATORS_BY_FIELD[condition.field]
    if (!allowed.includes(condition.operator))
      context.addIssue({
        code: 'custom',
        path: ['operator'],
        message: `${condition.operator} is not valid for ${condition.field}.`,
      })
    validateValue(condition as IssueFilterCondition, context)
  })

const issueFilterGroupSchema: z.ZodType<IssueFilterGroup> = z.lazy(() =>
  z.strictObject({
    kind: z.literal('group'),
    op: z.enum(['and', 'or']),
    children: z
      .array(z.union([issueFilterGroupSchema, issueFilterConditionSchema]))
      .max(ISSUE_FILTER_MAX_CONDITIONS),
  })
)

function validateTree(root: IssueFilterGroup, context: z.RefinementCtx): void {
  let conditions = 0

  function visit(group: IssueFilterGroup, depth: number): void {
    if (depth > ISSUE_FILTER_MAX_DEPTH) {
      context.addIssue({
        code: 'custom',
        path: ['root'],
        message: `Filters support at most ${ISSUE_FILTER_MAX_DEPTH} levels.`,
      })
      return
    }
    for (const child of group.children) {
      if (child.kind === 'group') visit(child, depth + 1)
      else conditions += 1
    }
  }

  visit(root, 1)
  if (conditions > ISSUE_FILTER_MAX_CONDITIONS)
    context.addIssue({
      code: 'custom',
      path: ['root'],
      message: `Filters support at most ${ISSUE_FILTER_MAX_CONDITIONS} conditions.`,
    })
}

export const issueFilterSchema = z
  .strictObject({
    v: z.literal(ISSUE_FILTER_VERSION),
    root: issueFilterGroupSchema,
  })
  .superRefine((filter, context) => validateTree(filter.root, context))
