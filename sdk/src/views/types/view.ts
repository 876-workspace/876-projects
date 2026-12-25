import { z } from 'zod'

import {
  isDynamicDateValue,
  isStaticDateRangeOrdered,
  isValidDateValue,
  isValidStaticDateValue,
  type DynamicDateValue,
} from '../dates.js'

/** Ordered field types supported by the view builder. */
export const VIEW_FIELD_TYPES = [
  'text',
  'number',
  'money',
  'date',
  'boolean',
  'enum',
  'relation',
] as const

/** One of the supported field types. */
export type ViewFieldType = (typeof VIEW_FIELD_TYPES)[number]

/** Zod schema accepting a supported field type. */
export const viewFieldTypeSchema = z.enum(VIEW_FIELD_TYPES)

/** Operators allowed on text fields, in builder order. */
export const TEXT_OPERATORS = [
  'is',
  'is-not',
  'contains',
  'does-not-contain',
  'starts-with',
  'ends-with',
  'is-empty',
  'is-not-empty',
] as const

/** Operators allowed on number fields, in builder order. */
export const NUMBER_OPERATORS = [
  'equals',
  'not-equals',
  'greater-than',
  'less-than',
  'between',
  'is-empty',
  'is-not-empty',
] as const

/** Operators allowed on money fields, in builder order; values are integer minor units. */
export const MONEY_OPERATORS = NUMBER_OPERATORS

/** Operators allowed on date fields; values are ISO dates, ISO instants or presets. */
export const DATE_OPERATORS = [
  'is',
  'before',
  'after',
  'between',
  'relative',
  'is-empty',
  'is-not-empty',
] as const

/** Operators allowed on boolean fields. */
export const BOOLEAN_OPERATORS = ['is'] as const

/** Operators allowed on enum fields; values are option-value lists. */
export const ENUM_OPERATORS = [
  'is-any-of',
  'is-none-of',
  'is-empty',
  'is-not-empty',
] as const

/** Operators allowed on relation fields; values are related ids or "current-user". */
export const RELATION_OPERATORS = [
  'has-any',
  'has-none',
  'is-empty',
  'is-not-empty',
] as const

/** Every operator the contract accepts, in a stable order. */
export const VIEW_OPERATORS = [
  'contains',
  'does-not-contain',
  'starts-with',
  'ends-with',
  'is-not',
  'equals',
  'not-equals',
  'is-empty',
  'is-not-empty',
  'greater-than',
  'less-than',
  'between',
  'before',
  'after',
  'relative',
  'is',
  'is-any-of',
  'is-none-of',
  'has-any',
  'has-none',
] as const

/** One of the accepted filter operators. */
export type ViewOperator = (typeof VIEW_OPERATORS)[number]

/** Zod schema accepting an accepted filter operator. */
export const viewOperatorSchema = z.enum(VIEW_OPERATORS)

/** Allowed operators per field type; the filter builder uses these lists. */
export const OPERATORS_BY_FIELD_TYPE: Readonly<
  Record<ViewFieldType, readonly ViewOperator[]>
> = {
  text: TEXT_OPERATORS,
  number: NUMBER_OPERATORS,
  money: MONEY_OPERATORS,
  date: DATE_OPERATORS,
  boolean: BOOLEAN_OPERATORS,
  enum: ENUM_OPERATORS,
  relation: RELATION_OPERATORS,
}

/** User-facing operator labels in the Zoho wording (D11). */
export const OPERATOR_LABELS: Readonly<Record<ViewOperator, string>> = {
  contains: 'contains',
  'does-not-contain': 'does not contain',
  'starts-with': 'begins with',
  'ends-with': 'ends with',
  'is-not': 'is not',
  equals: 'is',
  'not-equals': 'is not',
  'is-empty': 'is empty',
  'is-not-empty': 'is not empty',
  'greater-than': 'greater than',
  'less-than': 'less than',
  between: 'between',
  before: 'before',
  after: 'after',
  relative: 'in the last',
  is: 'is',
  'is-any-of': 'is any of',
  'is-none-of': 'is none of',
  'has-any': 'has any',
  'has-none': 'has none',
}

/** Dynamic value that resolves to the viewer's user id. */
export const DYNAMIC_USER_VALUE = 'current-user' as const
/** The literal "current-user" dynamic value. */
export type DynamicUserValue = typeof DYNAMIC_USER_VALUE
/** A dynamic date preset or the current-user value. */
export type DynamicValue = DynamicDateValue | DynamicUserValue

/** Shared filter, sort and column limits; depths are group levels and lengths are characters. */
export const VIEW_FILTER_LIMITS = {
  maxDepth: 3,
  maxConditions: 25,
  maxSortFields: 3,
  maxColumns: 100,
  maxTextValueLength: 500,
  maxListItems: 100,
  maxOptionValueLength: 160,
} as const

/** Accepted sort directions. */
export const VIEW_SORT_DIRECTIONS = ['asc', 'desc'] as const
/** "asc" or "desc". */
export type ViewSortDirection = (typeof VIEW_SORT_DIRECTIONS)[number]

/** Accepted row densities. */
export const VIEW_DENSITIES = ['compact', 'comfortable'] as const
/** One accepted row density. */
export type ViewDensity = (typeof VIEW_DENSITIES)[number]

/** Accepted view layouts. */
export const VIEW_LAYOUTS = [
  'table',
  'list',
  'board',
  'calendar',
  'gallery',
  'timeline',
] as const
/** One accepted view layout. */
export type ViewLayout = (typeof VIEW_LAYOUTS)[number]

/** Accepted filter group logics. */
export const VIEW_GROUP_LOGICS = ['and', 'or'] as const
/** "and" or "or". */
export type ViewGroupLogic = (typeof VIEW_GROUP_LOGICS)[number]

const FORBIDDEN_IDENTIFIER_SEGMENTS = new Set([
  '__proto__',
  'constructor',
  'prototype',
])

const ATTRIBUTE_PREFIX = 'attribute:'
const IDENTIFIER_PATTERN = /^[a-zA-Z][a-zA-Z0-9_.-]{0,127}$/
const INTEGER_MONEY_PATTERN = /^-?\d{1,20}$/
const MIN_BIGINT_64 = -(BigInt(1) << BigInt(63))
const MAX_BIGINT_64 = (BigInt(1) << BigInt(63)) - BigInt(1)

/** True when a field or column id is a safe dotted identifier. */
export function isSafeIdentifier(value: string): boolean {
  // Item attribute fields are named `attribute:<key>`; the key obeys the rules.
  const name = value.startsWith(ATTRIBUTE_PREFIX)
    ? value.slice(ATTRIBUTE_PREFIX.length)
    : value
  if (!IDENTIFIER_PATTERN.test(name)) return false
  if (name.includes('..') || name.endsWith('.')) return false

  const segments = name.split('.')
  for (const segment of segments) {
    if (!segment || FORBIDDEN_IDENTIFIER_SEGMENTS.has(segment)) return false
  }

  return true
}

/** Zod schema for a safe field id. */
export const fieldIdSchema = z
  .string()
  .refine(isSafeIdentifier, { message: 'Invalid field identifier.' })

/** Zod schema for a safe column id. */
export const columnIdSchema = z
  .string()
  .refine(isSafeIdentifier, { message: 'Invalid column identifier.' })

/** Zod schema for a dotted resource key such as "billing.invoices". */
export const resourceKeySchema = z
  .string()
  .max(160)
  .regex(/^[a-z][a-z0-9-]*(\.[a-z0-9-]+)*$/, {
    message: 'Invalid resource key.',
  })

/** Zod schema for a system view id. */
export const systemViewIdSchema = z
  .string()
  .max(128)
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/, {
    message: 'Invalid system view id.',
  })

/** Zod schema for a "system:<id>" or "saved:<id>" view reference. */
export const viewRefSchema = z
  .string()
  .max(160)
  .regex(/^(system|saved):[a-zA-Z0-9][a-zA-Z0-9_-]*$/, {
    message: 'Invalid view reference.',
  })

/** A validated "system:<id>" or "saved:<id>" view reference. */
export type ViewRef = z.infer<typeof viewRefSchema>

/** Money as an integer minor-unit amount (for example cents), as a number or decimal string. */
export type MoneyMinorAmount = number | string

/** True when a value is an integer minor-unit amount within signed 64-bit range. */
export function isValidMoneyMinorAmount(
  value: unknown
): value is MoneyMinorAmount {
  if (typeof value === 'number') return Number.isSafeInteger(value)
  if (typeof value !== 'string') return false
  if (!INTEGER_MONEY_PATTERN.test(value)) return false
  const parsed = BigInt(value)
  return parsed >= MIN_BIGINT_64 && parsed <= MAX_BIGINT_64
}

/** True when a value is non-empty text within the length limit. */
export function isValidTextValue(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    value.length <= VIEW_FILTER_LIMITS.maxTextValueLength
  )
}

/** True when a value is a finite number. */
export function isValidNumberValue(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

/** True when a value is a non-empty list of non-empty strings within the limits. */
export function isValidStringList(value: unknown): value is string[] {
  if (!Array.isArray(value)) return false
  if (value.length === 0 || value.length > VIEW_FILTER_LIMITS.maxListItems) {
    return false
  }
  return value.every(
    (item) =>
      typeof item === 'string' &&
      item.trim().length > 0 &&
      item.length <= VIEW_FILTER_LIMITS.maxOptionValueLength
  )
}

/** True when a value has the shape an operator expects, before field-type checks. */
export function isValidValueForOperatorShape(
  operator: ViewOperator,
  value: unknown
): boolean {
  switch (operator) {
    case 'is-empty':
    case 'is-not-empty':
      return value === undefined

    case 'contains':
    case 'does-not-contain':
    case 'starts-with':
    case 'ends-with':
    case 'is-not':
      return isValidTextValue(value)

    case 'equals':
    case 'not-equals':
      return isValidNumberValue(value) || isValidMoneyMinorAmount(value)

    case 'greater-than':
    case 'less-than':
      return isValidNumberValue(value) || isValidMoneyMinorAmount(value)

    case 'between': {
      if (!Array.isArray(value) || value.length !== 2) return false
      const [from, to] = value
      if (isValidNumberValue(from) && isValidNumberValue(to)) {
        return from <= to
      }
      if (isValidMoneyMinorAmount(from) && isValidMoneyMinorAmount(to)) {
        return BigInt(from) <= BigInt(to)
      }
      if (isValidDateValue(from) && isValidDateValue(to)) {
        if (isValidStaticDateValue(from) && isValidStaticDateValue(to)) {
          return isStaticDateRangeOrdered(from, to)
        }
        return true
      }
      return false
    }

    case 'before':
    case 'after':
      return isValidDateValue(value)

    case 'relative':
      return isDynamicDateValue(value)

    case 'is':
      return typeof value === 'boolean' || isValidTextValue(value)

    case 'is-any-of':
    case 'is-none-of':
      return isValidStringList(value)

    case 'has-any':
    case 'has-none':
      return (
        value === undefined ||
        value === DYNAMIC_USER_VALUE ||
        isValidStringList(value)
      )
  }
}

/** Value shapes a condition may carry; money uses integer minor units and dates use ISO values. */
export type ViewConditionValue =
  | string
  | number
  | boolean
  | string[]
  | [number, number]
  | [MoneyMinorAmount, MoneyMinorAmount]
  | [string, string]

const conditionValueSchema: z.ZodType<ViewConditionValue> = z.union([
  z.string(),
  z.number().finite(),
  z.boolean(),
  z.array(z.string()),
  z.tuple([z.number().finite(), z.number().finite()]),
  z.tuple([
    z.union([z.number().finite(), z.string()]),
    z.union([z.number().finite(), z.string()]),
  ]),
])

/** One filter condition on a field with an operator and an optional value. */
export interface ViewCondition {
  field: string
  operator: ViewOperator
  value?: ViewConditionValue
}

/** A filter group combining conditions or nested groups with "and" or "or". */
export interface ViewGroup {
  logic: ViewGroupLogic
  conditions: Array<ViewCondition | ViewGroup>
}

/** A condition or a nested group inside a filter tree. */
export type ViewFilterNode = ViewCondition | ViewGroup

/** Zod schema for one condition; rejects values that do not fit its operator. */
export const viewConditionSchema: z.ZodType<ViewCondition> = z
  .strictObject({
    field: fieldIdSchema,
    operator: viewOperatorSchema,
    value: conditionValueSchema.optional(),
  })
  .superRefine((condition, ctx) => {
    if (!isValidValueForOperatorShape(condition.operator, condition.value)) {
      ctx.addIssue({
        code: 'custom',
        path: ['value'],
        message: `Invalid value for operator "${condition.operator}" on field "${condition.field}".`,
      })
    }
  })

function buildGroupSchemaAtDepth(depth: number): z.ZodType<ViewGroup> {
  if (depth > VIEW_FILTER_LIMITS.maxDepth) {
    return z.any().superRefine((_val, ctx) => {
      ctx.addIssue({
        code: 'custom',
        message: `Filter groups may be nested at most ${VIEW_FILTER_LIMITS.maxDepth} levels deep.`,
      })
    }) as z.ZodType<ViewGroup>
  }

  const childSchema: z.ZodType<ViewFilterNode> = z.union([
    viewConditionSchema,
    z.lazy(() => buildGroupSchemaAtDepth(depth + 1)),
  ])

  return z.strictObject({
    logic: z.enum(VIEW_GROUP_LOGICS),
    conditions: z.array(childSchema),
  })
}

/** Counts leaf conditions in a filter tree. */
export function countGroupConditions(group: ViewGroup): number {
  let total = 0
  const stack: ViewFilterNode[] = [...group.conditions]
  while (stack.length > 0) {
    const current = stack.pop()!
    if ('logic' in current) {
      for (const child of current.conditions) stack.push(child)
    } else {
      total += 1
    }
  }
  return total
}

/** Returns the deepest group level in a filter tree (a flat group is 1). */
export function measureGroupDepth(group: ViewGroup): number {
  let maxDepth = 1
  const stack: Array<{ node: ViewGroup; depth: number }> = [
    { node: group, depth: 1 },
  ]
  while (stack.length > 0) {
    const current = stack.pop()!
    if (current.depth > maxDepth) maxDepth = current.depth
    for (const child of current.node.conditions) {
      if ('logic' in child) {
        stack.push({ node: child, depth: current.depth + 1 })
      }
    }
  }
  return maxDepth
}

/** Zod schema for a filter tree within the depth and condition limits. */
export const viewGroupSchema: z.ZodType<ViewGroup> = buildGroupSchemaAtDepth(
  1
).superRefine((group, ctx) => {
  const depth = measureGroupDepth(group)
  if (depth > VIEW_FILTER_LIMITS.maxDepth) {
    ctx.addIssue({
      code: 'custom',
      path: ['conditions'],
      message: `Filter groups may be nested at most ${VIEW_FILTER_LIMITS.maxDepth} levels deep.`,
    })
  }

  const total = countGroupConditions(group)
  if (total > VIEW_FILTER_LIMITS.maxConditions) {
    ctx.addIssue({
      code: 'custom',
      path: ['conditions'],
      message: `Filter may contain at most ${VIEW_FILTER_LIMITS.maxConditions} conditions (received ${total}).`,
    })
  }
})

/** Zod schema for one sort rule. */
export const viewSortItemSchema = z.strictObject({
  field: fieldIdSchema,
  direction: z.enum(VIEW_SORT_DIRECTIONS),
})

/** One field and direction in a sort. */
export type ViewSortItem = z.infer<typeof viewSortItemSchema>

/** Zod schema for a sort list within the field limit with unique fields. */
export const viewSortSchema = z
  .array(viewSortItemSchema)
  .max(VIEW_FILTER_LIMITS.maxSortFields, {
    message: `Sort may contain at most ${VIEW_FILTER_LIMITS.maxSortFields} fields.`,
  })
  .refine(
    (items) => new Set(items.map((item) => item.field)).size === items.length,
    { message: 'Sort fields must be unique.' }
  )

/** A validated list of sort rules. */
export type ViewSort = z.infer<typeof viewSortSchema>

/** Zod schema for a non-empty, unique column id list within the limit. */
export const viewColumnsSchema = z
  .array(columnIdSchema)
  .min(1, { message: 'Columns must contain at least one column id.' })
  .max(VIEW_FILTER_LIMITS.maxColumns, {
    message: `Columns may contain at most ${VIEW_FILTER_LIMITS.maxColumns} ids.`,
  })
  .refine((ids) => new Set(ids).size === ids.length, {
    message: 'Column ids must be unique.',
  })

/** A validated list of visible column ids. */
export type ViewColumns = z.infer<typeof viewColumnsSchema>

/** Zod schema accepting a supported layout. */
export const viewLayoutSchema = z.enum(VIEW_LAYOUTS)

/** Zod schema for display options; every field is optional. */
export const viewDisplaySchema = z.strictObject({
  density: z.enum(VIEW_DENSITIES).optional(),
  layout: viewLayoutSchema.optional(),
  groupBy: fieldIdSchema.nullable().optional(),
  collapsedGroups: z
    .array(z.string().max(VIEW_FILTER_LIMITS.maxOptionValueLength))
    .max(200)
    .optional(),
  wrapText: z.boolean().optional(),
  columnWidths: z
    .record(columnIdSchema, z.number().finite().positive())
    .refine(
      (widths) => Object.keys(widths).length <= VIEW_FILTER_LIMITS.maxColumns
    )
    .optional(),
  pinnedColumns: z
    .array(columnIdSchema)
    .max(VIEW_FILTER_LIMITS.maxColumns)
    .refine((ids) => new Set(ids).size === ids.length)
    .optional(),
})

/** Display options such as density, layout and grouping. */
export type ViewDisplay = z.infer<typeof viewDisplaySchema>

/** Zod schema for a view definition; every part is optional. */
export const viewDefinitionSchema = z.strictObject({
  filter: viewGroupSchema.optional(),
  sort: viewSortSchema.optional(),
  columns: viewColumnsSchema.optional(),
  display: viewDisplaySchema.optional(),
})

/** A validated view definition with optional filter, sort, columns and display. */
export type ViewDefinition = z.infer<typeof viewDefinitionSchema>

/** One selectable option of an enum field. */
export interface ResourceViewFieldOption {
  value: string
  label: string
}

/** What a relation field points at, so its values can be searched and named. */
export type ViewRecordKind =
  | 'person'
  | 'customer'
  | 'project'
  | 'initiative'
  | 'goal'
  | 'cycle'
  | 'release'
  | 'task-list'
  | 'issue'

/** A filterable or displayable field declared by a resource. */
export interface ResourceViewField {
  id: string
  label: string
  type: ViewFieldType
  options?: readonly ResourceViewFieldOption[]
  filterable: boolean
  group: string
  groupable?: boolean
  operators?: readonly ViewOperator[]
  /** Set on relation fields whose values are searched for, not listed. */
  record?: ViewRecordKind
}

/** A column declared by a resource. */
export interface ResourceViewColumn {
  id: string
  label: string
  field?: string
  defaultVisible: boolean
  hideable?: boolean
  align?: 'left' | 'right'
  /** Usual width in px, shared by the table and its loading rows. */
  width?: number
  /** Names the record, so a table gives it the spare width. */
  grow?: boolean
}

/** Which view features a resource enables. */
export interface ResourceViewCapabilities {
  filter: boolean
  sort: boolean
  columns: boolean
  grouping: boolean
  density: boolean
  savedViews: boolean
  counts: boolean
  export: boolean
  customFields?: boolean
}

/** A named system view; placement defaults to "menu". */
export interface SystemViewDefinition {
  id: string
  label: string
  headingLabel: string
  description: string
  section: string
  /** Menu by default; footer entries cannot be the resource default. */
  placement?: 'menu' | 'footer'
  icon?: string
  definition: ViewDefinition
}

/** Input accepted by defineResourceViews before lookup indexes are built. */
export interface ResourceViewsConfig {
  resource: string
  label: string
  fields: readonly ResourceViewField[]
  columns: readonly ResourceViewColumn[]
  sortable: readonly string[]
  defaultSort?: ViewSort
  layouts: readonly ViewLayout[]
  systemViews: readonly SystemViewDefinition[]
  defaultView: string
  capabilities: ResourceViewCapabilities
  /** Scope argument names mapped to declared, non-filterable resource fields. */
  scopes?: Readonly<Record<string, { field: string }>>
}

/** A validated resource definition with lookup indexes attached. */
export interface ResourceViewsDefinition extends ResourceViewsConfig {
  readonly fieldsById: Readonly<Record<string, ResourceViewField>>
  readonly columnsById: Readonly<Record<string, ResourceViewColumn>>
  readonly sortableSet: ReadonlySet<string>
  readonly layoutSet: ReadonlySet<ViewLayout>
  readonly systemViewsById: Readonly<Record<string, SystemViewDefinition>>
}

/** Machine-readable validation error codes. */
export type ViewValidationErrorCode =
  | 'views/invalid-definition'
  | 'views/unknown-field'
  | 'views/field-not-filterable'
  | 'views/disallowed-operator'
  | 'views/invalid-value'
  | 'views/max-depth-exceeded'
  | 'views/max-conditions-exceeded'
  | 'views/field-not-sortable'
  | 'views/max-sort-fields-exceeded'
  | 'views/duplicate-sort-field'
  | 'views/unknown-column'
  | 'views/duplicate-column'
  | 'views/unsupported-layout'
  | 'views/field-not-groupable'
  | 'views/capability-disabled'

/** One validation failure with its definition path. */
export interface ViewValidationError {
  code: ViewValidationErrorCode
  path: string
  message: string
  field?: string
  operator?: string
  value?: unknown
}

/** Validation outcome: the definition on success, typed errors otherwise. */
export type ViewValidationResult =
  | { valid: true; definition: ViewDefinition; errors: [] }
  | { valid: false; definition: null; errors: ViewValidationError[] }

/** Decoded view state carried in the URL. */
export interface ViewUrlState {
  view?: ViewRef
  filter?: ViewGroup
  sort?: ViewSort
  columns?: ViewColumns
  group?: string | null
  density?: ViewDensity
  wrapText?: boolean
  layout?: ViewLayout
}

/** Query parameter names that carry view state. */
export type ViewUrlParam =
  | 'view'
  | 'filter'
  | 'sort'
  | 'columns'
  | 'group'
  | 'density'
  | 'wrapText'
  | 'layout'

/** Machine-readable URL decode error codes. */
export type ViewUrlDecodeErrorCode =
  | 'views/invalid-view-ref'
  | 'views/unknown-system-view'
  | 'views/invalid-filter-encoding'
  | 'views/invalid-filter-json'
  | 'views/invalid-filter-tree'
  | 'views/invalid-sort-param'
  | 'views/invalid-columns-param'
  | 'views/invalid-group-param'
  | 'views/invalid-display-param'

/** One URL decode failure for a single parameter. */
export interface ViewUrlDecodeError {
  param: ViewUrlParam
  code: ViewUrlDecodeErrorCode
  message: string
  raw?: string
}

/** Decoded state, or every error when any part was invalid. */
export interface ViewUrlDecodeResult {
  state: ViewUrlState | null
  errors: ViewUrlDecodeError[]
}
