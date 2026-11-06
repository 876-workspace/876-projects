import { z } from 'zod'

import {
  ISSUE_ORDERS,
  ISSUE_PRIORITIES,
  type IssueOrder,
  type IssuePriority,
} from './types.js'

export const ISSUE_FILTER_VERSION = 1 as const
export const ISSUE_FILTER_MAX_DEPTH = 3
export const ISSUE_FILTER_MAX_CONDITIONS = 20
export const ISSUE_FILTER_MAX_JSON_BYTES = 16 * 1024

export const ISSUE_FILTER_FIELDS = [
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

export const ISSUE_FILTER_OPERATORS = [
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
 * Operators are field-specific so the builder, schema and Prisma translator
 * cannot drift into an operator that has no meaning for that field.
 */
export const ISSUE_FILTER_OPERATORS_BY_FIELD: Readonly<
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

export const ISSUE_FILTER_FIELD_LABELS: Readonly<
  Record<IssueFilterField, string>
> = {
  status: 'Status',
  priority: 'Priority',
  assignee: 'Assignee',
  creator: 'Creator',
  project: 'Project',
  team: 'Team',
  goal: 'Goal',
  cycle: 'Cycle',
  release: 'Release',
  type: 'Type',
  label: 'Label',
  estimate: 'Estimate',
  dueDate: 'Due date',
  createdAt: 'Created',
  updatedAt: 'Updated',
  parent: 'Parent',
  blocked: 'Blocked',
  archived: 'Archived',
  hasDevelopmentLink: 'Development link',
  agentActive: 'Agent active',
  needsVerification: 'Needs verification',
}

export const ISSUE_FILTER_OPERATOR_LABELS: Readonly<
  Record<IssueFilterOperator, string>
> = {
  is: 'is',
  isNot: 'is not',
  isAnyOf: 'is any of',
  isNoneOf: 'is none of',
  isEmpty: 'is empty',
  isNotEmpty: 'is not empty',
  before: 'before',
  after: 'after',
  between: 'between',
  gt: 'greater than',
  lt: 'less than',
  has: 'has a value',
  none: 'has no value',
}

export type IssueFilterValue =
  | string
  | number
  | boolean
  | readonly string[]
  | readonly number[]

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
const booleanFields = new Set<IssueFilterField>([
  'blocked',
  'archived',
  'hasDevelopmentLink',
])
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
  if (booleanFields.has(field)) {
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

export const issueFilterConditionSchema = z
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

export const issueFilterGroupSchema: z.ZodType<IssueFilterGroup> = z.lazy(
  () =>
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

export type IssueFilterInput = z.input<typeof issueFilterSchema>

export function createIssueFilter(
  children: IssueFilterGroup['children'] = [],
  op: IssueFilterGroup['op'] = 'and'
): IssueFilter {
  return {
    v: ISSUE_FILTER_VERSION,
    root: { kind: 'group', op, children },
  }
}

export function countIssueFilterConditions(filter: IssueFilter): number {
  function count(children: IssueFilterGroup['children']): number {
    return children.reduce(
      (total, child) =>
        total +
        (child.kind === 'group' ? count(child.children) : 1),
      0
    )
  }
  return count(filter.root.children)
}

export function issueFilterMentionsField(
  filter: IssueFilter,
  field: IssueFilterField
): boolean {
  function mentions(children: IssueFilterGroup['children']): boolean {
    return children.some((child) =>
      child.kind === 'group'
        ? mentions(child.children)
        : child.field === field
    )
  }
  return mentions(filter.root.children)
}

/** Old readable URLs translate into the same AST without changing meaning. */
export type LegacyIssueFilterParams = {
  q?: string
  github?: string
  project?: string
  assignee?: string
  creator?: string
  label?: string | readonly string[]
  status?: string | readonly string[]
  priority?: string | readonly string[]
  team?: string
  team_id?: string
  goalId?: string
  cycleId?: string
  releaseId?: string
  release?: string | readonly string[]
  typeKey?: string
  parent?: string
  updated_since?: number | string
  order?: string
  group?: string
  cursor?: string
  view?: string
  archived?: string
}

function splitValues(value: string | readonly string[] | undefined): string[] {
  if (value === undefined) return []
  const values = Array.isArray(value) ? value : [value]
  return values
    .flatMap((entry) => entry.split(','))
    .map((entry) => entry.trim())
    .filter(Boolean)
}

function selectCondition(
  field: IssueFilterField,
  values: string[]
): IssueFilterCondition | null {
  if (values.length === 0) return null
  if (values.length === 1)
    return { kind: 'condition', field, operator: 'is', value: values[0] }
  return {
    kind: 'condition',
    field,
    operator: 'isAnyOf',
    value: values,
  }
}

export function legacyParamsToFilter(
  params: LegacyIssueFilterParams
): IssueFilter {
  const children: IssueFilterCondition[] = []
  const push = (condition: IssueFilterCondition | null) => {
    if (condition) children.push(condition)
  }

  push(selectCondition('project', splitValues(params.project)))
  const assignee = params.assignee?.trim()
  if (assignee === 'none')
    children.push({ kind: 'condition', field: 'assignee', operator: 'isEmpty' })
  else push(selectCondition('assignee', splitValues(assignee)))
  push(selectCondition('creator', splitValues(params.creator)))
  push(selectCondition('status', splitValues(params.status)))
  push(selectCondition('priority', splitValues(params.priority)))
  push(selectCondition('team', splitValues(params.team ?? params.team_id)))
  push(selectCondition('goal', splitValues(params.goalId)))
  push(selectCondition('cycle', splitValues(params.cycleId)))
  push(
    selectCondition('release', splitValues(params.releaseId ?? params.release))
  )
  push(selectCondition('type', splitValues(params.typeKey)))
  push(selectCondition('label', splitValues(params.label)))

  const parent = params.parent?.trim()
  if (parent === 'none')
    children.push({ kind: 'condition', field: 'parent', operator: 'none' })
  else if (parent)
    children.push({
      kind: 'condition',
      field: 'parent',
      operator: 'is',
      value: parent,
    })

  if (params.updated_since !== undefined) {
    const updatedSince = Number(params.updated_since)
    if (Number.isFinite(updatedSince))
      children.push({
        kind: 'condition',
        field: 'updatedAt',
        operator: 'after',
        value: updatedSince,
      })
  }

  // q, github, workKind, order, group, cursor, view and archived are either
  // flat query controls or have no AST field; callers continue sending them.
  return createIssueFilter(children)
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

function base64UrlToBytes(value: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null
  const padded = value.replace(/-/g, '+').replace(/_/g, '/')
  const remainder = padded.length % 4
  if (remainder === 1) return null
  try {
    const binary = atob(padded + '='.repeat((4 - remainder) % 4))
    const bytes = new Uint8Array(binary.length)
    for (let index = 0; index < binary.length; index += 1)
      bytes[index] = binary.charCodeAt(index)
    return bytes
  } catch {
    return null
  }
}

function encodeJson(value: unknown): string {
  return bytesToBase64Url(new TextEncoder().encode(JSON.stringify(value)))
}

function decodeJson(value: string, maxBytes: number): unknown {
  const bytes = base64UrlToBytes(value)
  if (!bytes || bytes.byteLength > maxBytes) return null
  try {
    return JSON.parse(new TextDecoder().decode(bytes))
  } catch {
    return null
  }
}

export function encodeIssueFilterParam(filter: IssueFilter): string {
  return encodeJson(filter)
}

export function decodeIssueFilterParam(value: string): IssueFilter | null {
  const parsed = issueFilterSchema.safeParse(
    decodeJson(value, ISSUE_FILTER_MAX_JSON_BYTES)
  )
  return parsed.success ? parsed.data : null
}

/** The API receives JSON, not the compact base64url URL representation. */
export function parseIssueFilterJson(value: string): IssueFilter | null {
  if (new TextEncoder().encode(value).byteLength > ISSUE_FILTER_MAX_JSON_BYTES)
    return null
  try {
    const parsed = issueFilterSchema.safeParse(JSON.parse(value))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

export const ISSUE_DISPLAY_PROPERTIES = [
  'identifier',
  'status',
  'priority',
  'assignee',
  'project',
  'dueDate',
  'estimate',
  'labels',
  'parent',
  'subIssueProgress',
  'updated',
] as const

export type IssueDisplayProperty = (typeof ISSUE_DISPLAY_PROPERTIES)[number]

export const ISSUE_DISPLAY_PROPERTIES_LABELS: Readonly<
  Record<IssueDisplayProperty, string>
> = {
  identifier: 'ID',
  status: 'Status',
  priority: 'Priority',
  assignee: 'Assignee',
  project: 'Project',
  dueDate: 'Due date',
  estimate: 'Estimate',
  labels: 'Labels',
  parent: 'Parent',
  subIssueProgress: 'Sub-issue progress',
  updated: 'Updated',
}

export const ISSUE_DISPLAY_GROUPS = [
  'none',
  'status',
  'project',
  'priority',
  'assignee',
  'type',
  'goal',
] as const

export type IssueDisplayGroup = (typeof ISSUE_DISPLAY_GROUPS)[number]

export const ISSUE_DISPLAY_GROUP_LABELS: Readonly<
  Record<IssueDisplayGroup, string>
> = {
  none: 'No grouping',
  status: 'Workflow state',
  project: 'Project',
  priority: 'Priority',
  assignee: 'Assignee',
  type: 'Work item type',
  goal: 'Goal',
}

export const ISSUE_DISPLAY_ORDER_LABELS: Readonly<Record<IssueOrder, string>> =
  {
    updated: 'Recently updated',
    created: 'Recently created',
    priority: 'Priority',
    manual: 'Manual',
  }

export const DEFAULT_ISSUE_DISPLAY_PROPERTIES: readonly IssueDisplayProperty[] =
  ['identifier', 'status', 'priority', 'assignee', 'project', 'updated']

export type IssueDisplayState = {
  properties: IssueDisplayProperty[]
  group: IssueDisplayGroup
  order: IssueOrder
  showSubIssues: boolean
  showEmptyGroups: boolean
}

export const issueDisplaySchema = z.strictObject({
  properties: z
    .array(z.enum(ISSUE_DISPLAY_PROPERTIES))
    .min(1)
    .max(ISSUE_DISPLAY_PROPERTIES.length)
    .refine(
      (properties) => new Set(properties).size === properties.length,
      'Properties must be unique.'
    ),
  group: z.enum(ISSUE_DISPLAY_GROUPS),
  order: z.enum(ISSUE_ORDERS),
  showSubIssues: z.boolean(),
  showEmptyGroups: z.boolean(),
})

export const DEFAULT_ISSUE_DISPLAY: IssueDisplayState = {
  properties: [...DEFAULT_ISSUE_DISPLAY_PROPERTIES],
  group: 'none',
  order: 'updated',
  showSubIssues: true,
  showEmptyGroups: false,
}

export function createIssueDisplayState(
  overrides: Partial<IssueDisplayState> = {}
): IssueDisplayState {
  return {
    ...DEFAULT_ISSUE_DISPLAY,
    ...overrides,
    properties: overrides.properties
      ? [...new Set(overrides.properties)]
      : [...DEFAULT_ISSUE_DISPLAY.properties],
  }
}

export function encodeIssueDisplayParam(display: IssueDisplayState): string {
  return encodeJson(display)
}

export function decodeIssueDisplayParam(
  value: string
): IssueDisplayState | null {
  const parsed = issueDisplaySchema.safeParse(decodeJson(value, 4 * 1024))
  return parsed.success ? parsed.data : null
}

export const ISSUE_VIEW_STATE_VERSION = 1 as const

export type IssueViewState = {
  v: typeof ISSUE_VIEW_STATE_VERSION
  filter: IssueFilter | null
  display: IssueDisplayState
}

export const issueViewStateSchema = z.strictObject({
  v: z.literal(ISSUE_VIEW_STATE_VERSION),
  filter: issueFilterSchema.nullable(),
  display: issueDisplaySchema,
})

export function createIssueViewState({
  filter,
  display,
}: {
  filter?: IssueFilter | null
  display?: Partial<IssueDisplayState>
} = {}): IssueViewState {
  return {
    v: ISSUE_VIEW_STATE_VERSION,
    filter: filter ?? null,
    display: createIssueDisplayState(display),
  }
}

/**
 * One serialisation seam for later Saved Views: the same payload can store a
 * filter and its display options without adding persistence now.
 */
export function serializeIssueViewState(state: IssueViewState): string {
  return encodeJson(issueViewStateSchema.parse(state))
}

export function parseIssueViewState(value: string): IssueViewState | null {
  const parsed = issueViewStateSchema.safeParse(decodeJson(value, 64 * 1024))
  return parsed.success ? parsed.data : null
}

export function isIssuePriority(value: string): value is IssuePriority {
  return ISSUE_PRIORITIES.includes(value as IssuePriority)
}
