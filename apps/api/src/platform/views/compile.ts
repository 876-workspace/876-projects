import {
  resolveDateRange,
  type ResolveDateRangeOptions,
} from '@876/projects/views'
import { resolveViewSort, validateDefinition } from '@876/projects/views'
import {
  DYNAMIC_USER_VALUE,
  OPERATORS_BY_FIELD_TYPE,
  VIEW_FILTER_LIMITS,
  VIEW_OPERATORS,
  countGroupConditions,
  isValidMoneyMinorAmount,
  validateConditionValueForFieldType,
  measureGroupDepth,
  type ResourceViewsDefinition,
  type ViewCondition,
  type ViewDefinition,
  type ViewFieldType,
  type ViewFilterNode,
  type ViewGroup,
  type ViewOperator,
  type ViewSort,
} from '@876/projects/views'

export type PrismaWhere = Record<string, unknown>
export type PrismaOrderBy = Record<string, unknown>

export type ViewCompileErrorCode =
  | 'views/invalid-filter'
  | 'views/unknown-field'
  | 'views/disallowed-operator'
  | 'views/invalid-value'
  | 'views/max-depth-exceeded'
  | 'views/max-conditions-exceeded'
  | 'views/missing-context'
  | 'views/invalid-sort'

/** Typed compile error, including the path of the first failing expression. */
export class ViewError extends Error {
  readonly code: ViewCompileErrorCode
  readonly field?: string
  readonly operator?: string
  readonly path?: string

  constructor(
    code: ViewCompileErrorCode,
    message: string,
    details: { field?: string; operator?: string; path?: string } = {}
  ) {
    super(message)
    this.name = 'ViewError'
    this.code = code
    this.field = details.field
    this.operator = details.operator
    this.path = details.path
  }
}

/** Compile-stage specialization of the shared error. */
export class ViewCompileError extends ViewError {}

/** Convert a view failure to the common owner API response without retrying unfiltered. */
export function toViewErrorResponse(error: ViewError) {
  return {
    status: 400 as const,
    body: {
      error: {
        code: 'views/invalid-filter' as const,
        message: error.message,
        param: 'filter' as const,
        path: error.path ?? 'filter',
      },
    },
  }
}

export interface ViewCompileContext {
  now: Date
  /** IANA timezone used to resolve calendar days; defaults to `UTC`. */
  timeZone?: string
  weekStartsOn?: ResolveDateRangeOptions['weekStartsOn']
  /** Replaces the `current-user` dynamic value. */
  userId?: string
  /** When given, field types and allowed operators come from the resource. */
  resource?: ResourceViewsDefinition
}

export interface ViewConditionInput {
  field: string
  operator: ViewOperator
  value: unknown
  context: ViewCompileContext
}

export type ViewFieldBuilder = (input: ViewConditionInput) => PrismaWhere

export interface ViewFieldPathMapping {
  /** Prisma path; dots nest, so `customer.name` becomes `{ customer: { name } }`. */
  path: string
  /** Field type when the context has no resource. */
  type?: ViewFieldType
  /** How a date field is stored; default `date` (a Prisma DateTime). */
  dateStorage?: 'date' | 'unix-seconds' | 'unix-milliseconds'
  /** Maps enum option values to stored values (for example `active` to `ACTIVE`). */
  enumValues?: Readonly<Record<string, unknown>>
  /** True for paths that may contain a database null. Unknown mappings default to non-null. */
  nullable?: boolean
}

export type ViewFieldMapEntry = string | ViewFieldPathMapping | ViewFieldBuilder
export type ViewFieldMap = Readonly<Record<string, ViewFieldMapEntry>>

/**
 * Text as a case-insensitive match reads it: PostgreSQL runs those as `ILIKE`,
 * where a percent sign or an underscore would otherwise match anything.
 */
export const literalText = (value: string): string =>
  value.replaceAll(/[\\%_]/g, String.raw`\$&`)

function nest(path: string, leaf: unknown): PrismaWhere {
  const segments = path.split('.')
  let result: unknown = leaf
  for (let i = segments.length - 1; i >= 0; i -= 1) {
    result = { [segments[i]!]: result }
  }
  return result as PrismaWhere
}

function lookup<T>(
  map: Readonly<Record<string, T>>,
  key: string
): T | undefined {
  return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : undefined
}

function inferType(operator: ViewOperator, value: unknown): ViewFieldType {
  switch (operator) {
    case 'contains':
    case 'does-not-contain':
    case 'starts-with':
    case 'ends-with':
    case 'is-not':
      return 'text'
    case 'before':
    case 'after':
    case 'relative':
      return 'date'
    case 'is':
      return typeof value === 'boolean' ? 'boolean' : 'text'
    case 'is-any-of':
    case 'is-none-of':
      return 'enum'
    case 'has-any':
    case 'has-none':
      return 'relation'
    case 'equals':
    case 'not-equals':
      return typeof value === 'number' ? 'number' : 'money'
    case 'greater-than':
    case 'less-than':
      return typeof value === 'number' ? 'number' : 'money'
    case 'between': {
      const first = Array.isArray(value) ? value[0] : undefined
      if (typeof first === 'number') return 'number'
      return typeof first === 'string' && isValidMoneyMinorAmount(first)
        ? 'money'
        : 'date'
    }
    default:
      return 'text'
  }
}

function toBigInt(value: unknown): bigint {
  return BigInt(value as string | number)
}

function toStoredDate(
  instant: Date,
  storage: ViewFieldPathMapping['dateStorage']
): Date | bigint {
  if (storage === 'unix-seconds')
    return BigInt(Math.floor(instant.getTime() / 1000))
  if (storage === 'unix-milliseconds') return BigInt(instant.getTime())
  return instant
}

function compileCondition(
  condition: ViewCondition,
  fieldMap: ViewFieldMap,
  context: ViewCompileContext
): PrismaWhere {
  const { field, operator, value } = condition
  const entry = lookup(fieldMap, field)
  if (entry === undefined) {
    throw new ViewCompileError(
      'views/unknown-field',
      `Field "${field}" cannot be queried.`,
      { field }
    )
  }
  if (!(VIEW_OPERATORS as readonly string[]).includes(operator)) {
    throw new ViewCompileError(
      'views/disallowed-operator',
      `Unknown operator "${String(operator)}" for field "${field}".`,
      { field, operator }
    )
  }

  const mapping: ViewFieldPathMapping | null =
    typeof entry === 'string'
      ? { path: entry }
      : typeof entry === 'function'
        ? null
        : entry

  const resourceField = context.resource
    ? lookup(context.resource.fieldsById, field)
    : undefined
  if (context.resource && !resourceField) {
    throw new ViewCompileError(
      'views/unknown-field',
      `Field "${field}" is not part of resource "${context.resource.resource}".`,
      { field }
    )
  }
  if (resourceField && !resourceField.filterable) {
    throw new ViewCompileError(
      'views/unknown-field',
      `Field "${field}" is not filterable.`,
      { field }
    )
  }

  const type: ViewFieldType =
    resourceField?.type ?? mapping?.type ?? inferType(operator, value)
  const allowed = resourceField?.operators ?? OPERATORS_BY_FIELD_TYPE[type]
  if (!allowed.includes(operator)) {
    throw new ViewCompileError(
      'views/disallowed-operator',
      `Operator "${operator}" is not allowed for field "${field}" (${type}).`,
      { field, operator }
    )
  }
  const valueCheck = validateConditionValueForFieldType(
    field,
    type,
    operator,
    value,
    resourceField?.options
  )
  if (!valueCheck.valid) {
    throw new ViewCompileError(
      'views/invalid-value',
      valueCheck.message ??
        `Invalid value for operator "${operator}" on field "${field}".`,
      { field, operator }
    )
  }

  if (type === 'relation' && value === DYNAMIC_USER_VALUE && !context.userId) {
    throw new ViewCompileError(
      'views/missing-context',
      `Field "${field}" requires a user id.`,
      { field, operator }
    )
  }
  if (mapping === null) {
    const resolvedValue =
      type === 'relation' && value === DYNAMIC_USER_VALUE
        ? [context.userId]
        : value
    return (entry as ViewFieldBuilder)({
      field,
      operator,
      value: resolvedValue,
      context,
    })
  }

  const { path } = mapping
  const dateRange = (input: unknown) => {
    try {
      return resolveDateRange(input as string, context)
    } catch (cause) {
      if (!(cause instanceof RangeError)) throw cause
      throw new ViewCompileError('views/invalid-value', cause.message, {
        field,
        operator,
      })
    }
  }
  const nullable = mapping.nullable ?? false
  const includingNull = (predicate: PrismaWhere): PrismaWhere =>
    nullable ? { OR: [nest(path, null), predicate] } : predicate

  const text = () => literalText(value as string)

  switch (operator) {
    case 'contains':
      return nest(path, { contains: text(), mode: 'insensitive' })
    case 'does-not-contain':
      return includingNull({
        NOT: nest(path, { contains: text(), mode: 'insensitive' }),
      })
    case 'starts-with':
      return nest(path, { startsWith: text(), mode: 'insensitive' })
    case 'ends-with':
      return nest(path, { endsWith: text(), mode: 'insensitive' })
    case 'is-not':
      return includingNull(nest(path, { not: text(), mode: 'insensitive' }))
    case 'is-empty':
      if (type === 'relation') return nest(path, { none: {} })
      return type === 'text'
        ? includingNull(nest(path, ''))
        : nullable
          ? nest(path, null)
          : nest(path, { in: [] })
    case 'is-not-empty':
      if (type === 'relation') return nest(path, { some: {} })
      return type === 'text'
        ? nullable
          ? { AND: [nest(path, { not: null }), nest(path, { not: '' })] }
          : nest(path, { not: '' })
        : nullable
          ? nest(path, { not: null })
          : { NOT: nest(path, { in: [] }) }
    case 'equals':
      return nest(path, type === 'money' ? toBigInt(value) : value)
    case 'not-equals':
      return includingNull(
        nest(path, { not: type === 'money' ? toBigInt(value) : value })
      )
    case 'greater-than':
      return nest(path, { gt: type === 'money' ? toBigInt(value) : value })
    case 'less-than':
      return nest(path, { lt: type === 'money' ? toBigInt(value) : value })
    case 'between': {
      const [from, to] = value as [unknown, unknown]
      if (type === 'date') {
        const start = dateRange(from)
        const end = dateRange(to)
        if (
          end.isExactInstant
            ? start.start > end.start
            : start.start >= end.endExclusive
        ) {
          throw new ViewCompileError(
            'views/invalid-value',
            'Date range start must not be after its end.',
            { field, operator }
          )
        }
        return nest(
          path,
          end.isExactInstant
            ? {
                gte: toStoredDate(start.start, mapping.dateStorage),
                lte: toStoredDate(end.start, mapping.dateStorage),
              }
            : {
                gte: toStoredDate(start.start, mapping.dateStorage),
                lt: toStoredDate(end.endExclusive, mapping.dateStorage),
              }
        )
      }
      return nest(
        path,
        type === 'money'
          ? { gte: toBigInt(from), lte: toBigInt(to) }
          : { gte: from, lte: to }
      )
    }
    case 'before': {
      const range = dateRange(value)
      return nest(path, { lt: toStoredDate(range.start, mapping.dateStorage) })
    }
    case 'after': {
      const range = dateRange(value)
      return range.isExactInstant
        ? nest(path, { gt: toStoredDate(range.start, mapping.dateStorage) })
        : nest(path, {
            gte: toStoredDate(range.endExclusive, mapping.dateStorage),
          })
    }
    case 'relative': {
      const range = dateRange(value)
      return nest(path, {
        gte: toStoredDate(range.start, mapping.dateStorage),
        lt: toStoredDate(range.endExclusive, mapping.dateStorage),
      })
    }
    case 'is':
      if (type === 'text')
        return nest(path, { equals: text(), mode: 'insensitive' })
      if (type === 'date') {
        const range = dateRange(value)
        const start = toStoredDate(range.start, mapping.dateStorage)
        return nest(
          path,
          range.isExactInstant
            ? start
            : {
                gte: start,
                lt: toStoredDate(range.endExclusive, mapping.dateStorage),
              }
        )
      }
      return nest(path, value)
    case 'is-any-of':
    case 'is-none-of': {
      const stored = (value as string[]).map((item) =>
        mapping.enumValues ? (lookup(mapping.enumValues, item) ?? item) : item
      )
      return operator === 'is-any-of'
        ? nest(path, { in: stored })
        : includingNull(nest(path, { notIn: stored }))
    }
    case 'has-any':
    case 'has-none': {
      let filter: PrismaWhere = {}
      if (value === DYNAMIC_USER_VALUE) {
        if (!context.userId) {
          throw new ViewCompileError(
            'views/missing-context',
            `Field "${field}" uses "current-user" but no user id was supplied.`,
            { field, operator }
          )
        }
        filter = { id: context.userId }
      } else if (Array.isArray(value)) {
        filter = { id: { in: value } }
      }
      return nest(
        path,
        operator === 'has-any' ? { some: filter } : { none: filter }
      )
    }
  }
}

function compileNode(
  node: ViewFilterNode,
  fieldMap: ViewFieldMap,
  context: ViewCompileContext,
  path: string
): PrismaWhere | null {
  if ('logic' in node) {
    const parts: PrismaWhere[] = []
    for (const [index, child] of node.conditions.entries()) {
      const compiled = compileNode(
        child,
        fieldMap,
        context,
        `${path}.conditions.${index}`
      )
      if (compiled) parts.push(compiled)
    }
    if (parts.length === 0) return null
    return node.logic === 'and' ? { AND: parts } : { OR: parts }
  }
  try {
    return compileCondition(node, fieldMap, context)
  } catch (error) {
    if (!(error instanceof ViewError) || error.path) throw error
    throw new ViewCompileError(error.code, error.message, {
      field: error.field,
      operator: error.operator,
      path,
    })
  }
}

/**
 * Compiles a validated condition tree into a Prisma `where` fragment through
 * the owning API's allowlist. Tenant scoping and permissions are applied by
 * the caller around this fragment. An empty tree returns `{}`.
 */
export function compileToPrismaWhere(
  tree: ViewGroup | undefined,
  fieldMap: ViewFieldMap,
  context: ViewCompileContext
): PrismaWhere {
  if (!tree) return {}
  if (measureGroupDepth(tree) > VIEW_FILTER_LIMITS.maxDepth) {
    throw new ViewCompileError(
      'views/max-depth-exceeded',
      `Filter groups may be nested at most ${VIEW_FILTER_LIMITS.maxDepth} levels deep.`
    )
  }
  if (countGroupConditions(tree) > VIEW_FILTER_LIMITS.maxConditions) {
    throw new ViewCompileError(
      'views/max-conditions-exceeded',
      `Filter may contain at most ${VIEW_FILTER_LIMITS.maxConditions} conditions.`
    )
  }
  return compileNode(tree, fieldMap, context, 'filter') ?? {}
}

/** A builder may return several clauses, as first name, last name then email. */
export type ViewSortBuilder = (
  direction: 'asc' | 'desc'
) => PrismaOrderBy | PrismaOrderBy[]
export type ViewSortMapEntry = string | ViewSortBuilder
export type ViewSortMap = Readonly<Record<string, ViewSortMapEntry>>

/**
 * Compiles sort rules into Prisma `orderBy`, followed by a tiebreak on `id`
 * (in the first rule's direction) so pages are stable.
 */
export function compileToPrismaOrderBy(
  sort: ViewSort | undefined,
  sortMap: ViewSortMap,
  options: { tiebreak?: string } = {}
): PrismaOrderBy[] {
  const tiebreak = options.tiebreak ?? 'id'
  const result: PrismaOrderBy[] = []

  for (const item of sort ?? []) {
    const entry = lookup(sortMap, item.field)
    if (entry === undefined) {
      throw new ViewCompileError(
        'views/invalid-sort',
        `Field "${item.field}" cannot be sorted.`,
        { field: item.field }
      )
    }
    const clauses =
      typeof entry === 'function'
        ? entry(item.direction)
        : nest(entry, item.direction)
    if (Array.isArray(clauses)) result.push(...clauses)
    else result.push(clauses)
  }

  const hasTiebreak = result.some((entry) => tiebreak in entry)
  if (!hasTiebreak) {
    result.push({ [tiebreak]: sort?.[0]?.direction ?? 'asc' })
  }
  return result
}

/** Inputs supplied by an owning API; view definitions are resolved before compilation. */
export interface CompileViewQueryInput {
  resource: ResourceViewsDefinition
  fieldMap: ViewFieldMap
  sortMap?: ViewSortMap
  /** Resolved system or saved-view definition, not an untrusted reference string. */
  view?: ViewDefinition
  /** Standard-view sort when the selected saved view has no sort of its own. */
  standardSort?: ViewSort
  filter?: ViewGroup
  sort?: ViewSort
  /** Parent IDs supplied by the owning API, never taken from the filter tree. */
  scope?: Readonly<Record<string, string>>
  context: Omit<ViewCompileContext, 'resource'>
}

/**
 * Compile fixed parent scope, the selected definition and ad hoc conditions
 * independently and join them with AND. The owning API must also AND its own
 * tenant and authorization predicates and authorize relation options.
 */
export function compileViewQuery({
  resource,
  fieldMap,
  sortMap,
  view,
  standardSort,
  filter,
  sort,
  scope = {},
  context,
}: CompileViewQueryInput): {
  where: PrismaWhere
  orderBy: PrismaOrderBy[]
  sort?: ViewSort
} {
  const scopeBindings = resource.scopes ?? {}
  for (const key of Object.keys(scope)) {
    if (!Object.hasOwn(scopeBindings, key)) {
      throw new ViewError('views/invalid-filter', 'Unknown fixed scope.', {
        path: `scope.${key}`,
      })
    }
  }
  const whereParts: PrismaWhere[] = []
  for (const [key, { field }] of Object.entries(scopeBindings)) {
    const value = lookup(scope, key)
    const entry = lookup(fieldMap, field)
    const path =
      typeof entry === 'string'
        ? entry
        : typeof entry === 'object'
          ? entry.path
          : undefined
    if (typeof value !== 'string' || value.trim().length === 0 || !path) {
      throw new ViewError(
        'views/missing-context',
        'Fixed scope is missing or unmapped.',
        { path: `scope.${key}` }
      )
    }
    whereParts.push(nest(path, value))
  }

  const checked = (definition: unknown) => {
    const result = validateDefinition(resource, definition)
    if (!result.valid) {
      const issue = result.errors[0]
      throw new ViewError(
        'views/invalid-filter',
        issue?.message ?? 'Invalid view filter.',
        { path: issue?.path }
      )
    }
    return result.definition
  }
  const saved = checked(view ?? {})
  const adHoc = checked({ filter, sort })
  for (const tree of [saved.filter, adHoc.filter]) {
    const fragment = compileToPrismaWhere(tree, fieldMap, {
      ...context,
      resource,
    })
    if (Object.keys(fragment).length > 0) whereParts.push(fragment)
  }

  const sortable =
    sortMap ??
    Object.fromEntries(
      resource.sortable.flatMap((field) => {
        const entry = lookup(fieldMap, field)
        if (typeof entry === 'string') return [[field, entry] as const]
        return typeof entry === 'object' ? [[field, entry.path] as const] : []
      })
    )
  const effectiveSort = resolveViewSort(
    resource,
    adHoc.sort,
    saved.sort,
    standardSort
  )
  const orderBy = compileToPrismaOrderBy(effectiveSort, sortable)
  return {
    where: whereParts.length === 0 ? {} : { AND: whereParts },
    orderBy,
    sort: effectiveSort,
  }
}
