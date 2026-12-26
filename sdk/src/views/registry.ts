import {
  OPERATORS_BY_FIELD_TYPE,
  VIEW_DENSITIES,
  VIEW_FILTER_LIMITS,
  VIEW_GROUP_LOGICS,
  VIEW_OPERATORS,
  VIEW_SORT_DIRECTIONS,
  columnIdSchema,
  fieldIdSchema,
  resourceKeySchema,
  systemViewIdSchema,
  validateConditionValueForFieldType,
  viewLayoutSchema,
  type ResourceViewColumn,
  type ResourceViewField,
  type ResourceViewsConfig,
  type ResourceViewsDefinition,
  type SystemViewDefinition,
  type ViewDefinition,
  type ViewGroup,
  type ViewLayout,
  type ViewOperator,
  type ViewSort,
  type ViewValidationError,
  type ViewValidationResult,
} from './schemas.js'

const ALLOWED_TOP_LEVEL_KEYS = new Set(['filter', 'sort', 'columns', 'display'])
const ALLOWED_GROUP_KEYS = new Set(['logic', 'conditions'])
const ALLOWED_CONDITION_KEYS = new Set(['field', 'operator', 'value'])
const ALLOWED_SORT_ITEM_KEYS = new Set(['field', 'direction'])
const ALLOWED_DISPLAY_KEYS = new Set([
  'density',
  'layout',
  'groupBy',
  'collapsedGroups',
  'wrapText',
  'columnWidths',
  'pinnedColumns',
])
const VALID_OPERATORS = new Set<string>(VIEW_OPERATORS)
const VALID_LOGICS = new Set<string>(VIEW_GROUP_LOGICS)
const VALID_SORT_DIRECTIONS = new Set<string>(VIEW_SORT_DIRECTIONS)
const VALID_DENSITIES = new Set<string>(VIEW_DENSITIES)

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function findUnknownKey(
  obj: Record<string, unknown>,
  allowed: ReadonlySet<string>
): string | undefined {
  return Object.keys(obj).find((key) => !allowed.has(key))
}

function getFieldAllowedOperators(
  field: ResourceViewField
): readonly ViewOperator[] {
  return field.operators ?? OPERATORS_BY_FIELD_TYPE[field.type]
}

function validateFilterGroup(
  resource: ResourceViewsDefinition,
  rawGroup: unknown,
  path: string,
  depth: number,
  counter: { count: number },
  errors: ViewValidationError[]
): void {
  if (!isPlainRecord(rawGroup)) {
    errors.push({
      code: 'views/invalid-definition',
      path,
      value: rawGroup,
      message: 'Filter group must be an object with "logic" and "conditions".',
    })
    return
  }

  const unknownKey = findUnknownKey(rawGroup, ALLOWED_GROUP_KEYS)
  if (unknownKey) {
    errors.push({
      code: 'views/invalid-definition',
      path: `${path}.${unknownKey}`,
      value: rawGroup[unknownKey],
      message: `Unknown property "${unknownKey}" in filter group.`,
    })
  }

  if (depth > VIEW_FILTER_LIMITS.maxDepth) {
    errors.push({
      code: 'views/max-depth-exceeded',
      path,
      message: `Filter groups may be nested at most ${VIEW_FILTER_LIMITS.maxDepth} levels deep.`,
    })
    return
  }

  if (typeof rawGroup.logic !== 'string' || !VALID_LOGICS.has(rawGroup.logic)) {
    errors.push({
      code: 'views/invalid-definition',
      path: `${path}.logic`,
      value: rawGroup.logic,
      message: 'Filter group logic must be "and" or "or".',
    })
  }

  if (!Array.isArray(rawGroup.conditions)) {
    errors.push({
      code: 'views/invalid-definition',
      path: `${path}.conditions`,
      value: rawGroup.conditions,
      message: 'Filter group conditions must be an array.',
    })
    return
  }

  for (let i = 0; i < rawGroup.conditions.length; i += 1) {
    const child = rawGroup.conditions[i]
    const childPath = `${path}.conditions[${i}]`

    if (!isPlainRecord(child)) {
      errors.push({
        code: 'views/invalid-definition',
        path: childPath,
        value: child,
        message: 'Filter entry must be a condition or nested group.',
      })
      continue
    }

    if ('logic' in child || 'conditions' in child) {
      validateFilterGroup(
        resource,
        child,
        childPath,
        depth + 1,
        counter,
        errors
      )
      continue
    }

    counter.count += 1
    if (counter.count > VIEW_FILTER_LIMITS.maxConditions) {
      if (counter.count === VIEW_FILTER_LIMITS.maxConditions + 1) {
        errors.push({
          code: 'views/max-conditions-exceeded',
          path: childPath,
          message: `Filter may contain at most ${VIEW_FILTER_LIMITS.maxConditions} conditions.`,
        })
      }
      continue
    }

    validateCondition(resource, child, childPath, errors)
  }
}

function validateCondition(
  resource: ResourceViewsDefinition,
  rawCondition: Record<string, unknown>,
  path: string,
  errors: ViewValidationError[]
): void {
  const unknownKey = findUnknownKey(rawCondition, ALLOWED_CONDITION_KEYS)
  if (unknownKey) {
    errors.push({
      code: 'views/invalid-definition',
      path: `${path}.${unknownKey}`,
      value: rawCondition[unknownKey],
      message: `Unknown property "${unknownKey}" in filter condition.`,
    })
  }

  const rawField = rawCondition.field
  if (
    typeof rawField !== 'string' ||
    !fieldIdSchema.safeParse(rawField).success
  ) {
    errors.push({
      code: 'views/unknown-field',
      path: `${path}.field`,
      value: rawField,
      message: `Invalid field identifier "${String(rawField)}".`,
    })
    return
  }

  const fieldDef = Object.prototype.hasOwnProperty.call(
    resource.fieldsById,
    rawField
  )
    ? resource.fieldsById[rawField]
    : undefined

  if (!fieldDef) {
    errors.push({
      code: 'views/unknown-field',
      path: `${path}.field`,
      field: rawField,
      message: `Unknown field "${rawField}" for resource "${resource.resource}".`,
    })
    return
  }

  if (!fieldDef.filterable) {
    errors.push({
      code: 'views/field-not-filterable',
      path: `${path}.field`,
      field: rawField,
      message: `Field "${rawField}" is not filterable on resource "${resource.resource}".`,
    })
    return
  }

  const rawOperator = rawCondition.operator
  if (typeof rawOperator !== 'string' || !VALID_OPERATORS.has(rawOperator)) {
    errors.push({
      code: 'views/disallowed-operator',
      path: `${path}.operator`,
      field: rawField,
      operator: typeof rawOperator === 'string' ? rawOperator : undefined,
      value: rawOperator,
      message: `Unknown operator "${String(rawOperator)}" for field "${rawField}".`,
    })
    return
  }

  const operator = rawOperator as ViewOperator
  const allowedOperators = getFieldAllowedOperators(fieldDef)
  if (!allowedOperators.includes(operator)) {
    errors.push({
      code: 'views/disallowed-operator',
      path: `${path}.operator`,
      field: rawField,
      operator,
      message: `Operator "${operator}" is not allowed for field "${rawField}" (${fieldDef.type}).`,
    })
    return
  }

  const valueCheck = validateConditionValueForFieldType(
    rawField,
    fieldDef.type,
    operator,
    rawCondition.value,
    fieldDef.options
  )

  if (!valueCheck.valid) {
    errors.push({
      code: 'views/invalid-value',
      path: `${path}.value`,
      field: rawField,
      operator,
      value: rawCondition.value,
      message:
        valueCheck.message ??
        `Invalid value for operator "${operator}" on field "${rawField}".`,
    })
  }
}

function validateSort(
  resource: ResourceViewsDefinition,
  rawSort: unknown,
  errors: ViewValidationError[]
): void {
  if (!Array.isArray(rawSort)) {
    errors.push({
      code: 'views/invalid-definition',
      path: 'sort',
      value: rawSort,
      message: 'Sort must be an array of sort rules.',
    })
    return
  }

  if (rawSort.length > 0 && !resource.capabilities.sort) {
    errors.push({
      code: 'views/capability-disabled',
      path: 'sort',
      message: `Sorting is not enabled for resource "${resource.resource}".`,
    })
    return
  }

  if (rawSort.length > VIEW_FILTER_LIMITS.maxSortFields) {
    errors.push({
      code: 'views/max-sort-fields-exceeded',
      path: 'sort',
      message: `Sort may contain at most ${VIEW_FILTER_LIMITS.maxSortFields} fields.`,
    })
  }

  const seenFields = new Set<string>()
  for (let i = 0; i < rawSort.length; i += 1) {
    const item = rawSort[i]
    const itemPath = `sort[${i}]`

    if (!isPlainRecord(item)) {
      errors.push({
        code: 'views/invalid-definition',
        path: itemPath,
        value: item,
        message: 'Sort rule must be an object with "field" and "direction".',
      })
      continue
    }

    const unknownKey = findUnknownKey(item, ALLOWED_SORT_ITEM_KEYS)
    if (unknownKey) {
      errors.push({
        code: 'views/invalid-definition',
        path: `${itemPath}.${unknownKey}`,
        value: item[unknownKey],
        message: `Unknown property "${unknownKey}" in sort rule.`,
      })
    }

    if (
      typeof item.field !== 'string' ||
      !resource.sortableSet.has(item.field)
    ) {
      errors.push({
        code: 'views/field-not-sortable',
        path: `${itemPath}.field`,
        field: typeof item.field === 'string' ? item.field : undefined,
        value: item.field,
        message: `Field "${String(item.field)}" is not sortable on resource "${resource.resource}".`,
      })
    } else if (seenFields.has(item.field)) {
      errors.push({
        code: 'views/duplicate-sort-field',
        path: `${itemPath}.field`,
        field: item.field,
        message: `Duplicate sort field "${item.field}".`,
      })
    } else {
      seenFields.add(item.field)
    }

    if (
      typeof item.direction !== 'string' ||
      !VALID_SORT_DIRECTIONS.has(item.direction)
    ) {
      errors.push({
        code: 'views/invalid-value',
        path: `${itemPath}.direction`,
        field: typeof item.field === 'string' ? item.field : undefined,
        value: item.direction,
        message: `Invalid sort direction "${String(item.direction)}". Expected "asc" or "desc".`,
      })
    }
  }
}

function validateColumns(
  resource: ResourceViewsDefinition,
  rawColumns: unknown,
  errors: ViewValidationError[]
): void {
  if (!Array.isArray(rawColumns)) {
    errors.push({
      code: 'views/invalid-definition',
      path: 'columns',
      value: rawColumns,
      message: 'Columns must be an array of column ids.',
    })
    return
  }

  if (!resource.capabilities.columns) {
    errors.push({
      code: 'views/capability-disabled',
      path: 'columns',
      message: `Column selection is not enabled for resource "${resource.resource}".`,
    })
    return
  }

  if (rawColumns.length === 0) {
    errors.push({
      code: 'views/invalid-value',
      path: 'columns',
      value: rawColumns,
      message: 'Columns must contain at least one column id.',
    })
    return
  }

  if (rawColumns.length > VIEW_FILTER_LIMITS.maxColumns) {
    errors.push({
      code: 'views/invalid-value',
      path: 'columns',
      message: `Columns may contain at most ${VIEW_FILTER_LIMITS.maxColumns} ids.`,
    })
  }

  const seen = new Set<string>()
  for (let i = 0; i < rawColumns.length; i += 1) {
    const colId = rawColumns[i]
    const colPath = `columns[${i}]`

    if (
      typeof colId !== 'string' ||
      !Object.prototype.hasOwnProperty.call(resource.columnsById, colId)
    ) {
      errors.push({
        code: 'views/unknown-column',
        path: colPath,
        field: typeof colId === 'string' ? colId : undefined,
        value: colId,
        message: `Unknown column "${String(colId)}" for resource "${resource.resource}".`,
      })
      continue
    }

    if (seen.has(colId)) {
      errors.push({
        code: 'views/duplicate-column',
        path: colPath,
        field: colId,
        message: `Duplicate column "${colId}".`,
      })
      continue
    }

    seen.add(colId)
  }
}

function validateDisplay(
  resource: ResourceViewsDefinition,
  rawDisplay: unknown,
  errors: ViewValidationError[]
): void {
  if (!isPlainRecord(rawDisplay)) {
    errors.push({
      code: 'views/invalid-definition',
      path: 'display',
      value: rawDisplay,
      message: 'Display must be an object.',
    })
    return
  }

  const unknownKey = findUnknownKey(rawDisplay, ALLOWED_DISPLAY_KEYS)
  if (unknownKey) {
    errors.push({
      code: 'views/invalid-definition',
      path: `display.${unknownKey}`,
      value: rawDisplay[unknownKey],
      message: `Unknown property "${unknownKey}" in display options.`,
    })
  }

  if (rawDisplay.density !== undefined) {
    if (!resource.capabilities.density) {
      errors.push({
        code: 'views/capability-disabled',
        path: 'display.density',
        message: `Density selection is not enabled for resource "${resource.resource}".`,
      })
    } else if (
      typeof rawDisplay.density !== 'string' ||
      !VALID_DENSITIES.has(rawDisplay.density)
    ) {
      errors.push({
        code: 'views/invalid-value',
        path: 'display.density',
        value: rawDisplay.density,
        message: `Invalid density "${String(rawDisplay.density)}". Expected "compact" or "comfortable".`,
      })
    }
  }

  if (rawDisplay.layout !== undefined) {
    if (
      typeof rawDisplay.layout !== 'string' ||
      !resource.layoutSet.has(rawDisplay.layout as ViewLayout)
    ) {
      errors.push({
        code: 'views/unsupported-layout',
        path: 'display.layout',
        value: rawDisplay.layout,
        message: `Layout "${String(rawDisplay.layout)}" is not supported by resource "${resource.resource}".`,
      })
    }
  }

  if (rawDisplay.groupBy !== undefined && rawDisplay.groupBy !== null) {
    if (!resource.capabilities.grouping) {
      errors.push({
        code: 'views/capability-disabled',
        path: 'display.groupBy',
        field:
          typeof rawDisplay.groupBy === 'string'
            ? rawDisplay.groupBy
            : undefined,
        message: `Grouping is not enabled for resource "${resource.resource}".`,
      })
    } else if (typeof rawDisplay.groupBy !== 'string') {
      errors.push({
        code: 'views/field-not-groupable',
        path: 'display.groupBy',
        value: rawDisplay.groupBy,
        message: `Invalid groupBy field "${String(rawDisplay.groupBy)}".`,
      })
    } else {
      const fieldDef = Object.prototype.hasOwnProperty.call(
        resource.fieldsById,
        rawDisplay.groupBy
      )
        ? resource.fieldsById[rawDisplay.groupBy]
        : undefined
      if (
        !fieldDef ||
        !fieldDef.groupable ||
        (fieldDef.type !== 'enum' &&
          fieldDef.type !== 'boolean' &&
          fieldDef.type !== 'relation')
      ) {
        errors.push({
          code: 'views/field-not-groupable',
          path: 'display.groupBy',
          field: rawDisplay.groupBy,
          message: `Field "${rawDisplay.groupBy}" is not groupable on resource "${resource.resource}".`,
        })
      }
    }
  }

  if (rawDisplay.collapsedGroups !== undefined) {
    if (
      !Array.isArray(rawDisplay.collapsedGroups) ||
      rawDisplay.collapsedGroups.length > 200 ||
      !rawDisplay.collapsedGroups.every(
        (item) =>
          typeof item === 'string' &&
          item.length <= VIEW_FILTER_LIMITS.maxOptionValueLength
      )
    ) {
      errors.push({
        code: 'views/invalid-value',
        path: 'display.collapsedGroups',
        value: rawDisplay.collapsedGroups,
        message: 'collapsedGroups must be an array of group value strings.',
      })
    }
  }

  if (
    rawDisplay.wrapText !== undefined &&
    typeof rawDisplay.wrapText !== 'boolean'
  ) {
    errors.push({
      code: 'views/invalid-value',
      path: 'display.wrapText',
      value: rawDisplay.wrapText,
      message: 'wrapText must be a boolean.',
    })
  }

  if (rawDisplay.columnWidths !== undefined) {
    const widths = rawDisplay.columnWidths
    if (
      !isPlainRecord(widths) ||
      Object.keys(widths).length > VIEW_FILTER_LIMITS.maxColumns
    ) {
      errors.push({
        code: 'views/invalid-value',
        path: 'display.columnWidths',
        message: 'columnWidths must be a record of column widths.',
      })
    } else {
      for (const [id, width] of Object.entries(widths)) {
        if (!Object.prototype.hasOwnProperty.call(resource.columnsById, id)) {
          errors.push({
            code: 'views/unknown-column',
            path: `display.columnWidths.${id}`,
            field: id,
            message: `Unknown column "${id}".`,
          })
        } else if (
          typeof width !== 'number' ||
          !Number.isFinite(width) ||
          width <= 0
        ) {
          errors.push({
            code: 'views/invalid-value',
            path: `display.columnWidths.${id}`,
            value: width,
            message: 'Column width must be a positive number.',
          })
        }
      }
    }
  }

  if (rawDisplay.pinnedColumns !== undefined) {
    const pinned = rawDisplay.pinnedColumns
    if (
      !Array.isArray(pinned) ||
      pinned.length > VIEW_FILTER_LIMITS.maxColumns
    ) {
      errors.push({
        code: 'views/invalid-value',
        path: 'display.pinnedColumns',
        message: 'pinnedColumns must be an array of column ids.',
      })
    } else {
      const seen = new Set<string>()
      pinned.forEach((id, index) => {
        const path = `display.pinnedColumns.${index}`
        if (
          typeof id !== 'string' ||
          !Object.prototype.hasOwnProperty.call(resource.columnsById, id)
        ) {
          errors.push({
            code: 'views/unknown-column',
            path,
            value: id,
            message: `Unknown column "${String(id)}".`,
          })
        } else if (seen.has(id)) {
          errors.push({
            code: 'views/duplicate-column',
            path,
            field: id,
            message: `Duplicate column "${id}".`,
          })
        } else seen.add(id)
      })
    }
  }
}

/**
 * Validates a `ViewDefinition` (or unparsed input) against a resource's
 * declared fields, operators, enum options, sortable fields, columns, layouts,
 * groupable fields, and capabilities. Never throws; returns typed errors naming
 * each bad field, operator, or value.
 */
export function validateDefinition(
  resource: ResourceViewsDefinition,
  definition: unknown
): ViewValidationResult {
  if (!isPlainRecord(definition)) {
    return {
      valid: false,
      definition: null,
      errors: [
        {
          code: 'views/invalid-definition',
          path: '',
          value: definition,
          message: 'View definition must be a plain object.',
        },
      ],
    }
  }

  const errors: ViewValidationError[] = []

  const unknownTopKey = findUnknownKey(definition, ALLOWED_TOP_LEVEL_KEYS)
  if (unknownTopKey) {
    errors.push({
      code: 'views/invalid-definition',
      path: unknownTopKey,
      value: definition[unknownTopKey],
      message: `Unknown property "${unknownTopKey}" in view definition.`,
    })
  }

  if (definition.filter !== undefined) {
    if (
      isPlainRecord(definition.filter) &&
      Array.isArray(definition.filter.conditions) &&
      definition.filter.conditions.length > 0 &&
      !resource.capabilities.filter
    ) {
      errors.push({
        code: 'views/capability-disabled',
        path: 'filter',
        message: `Filtering is not enabled for resource "${resource.resource}".`,
      })
    } else {
      validateFilterGroup(
        resource,
        definition.filter,
        'filter',
        1,
        { count: 0 },
        errors
      )
    }
  }

  if (definition.sort !== undefined) {
    validateSort(resource, definition.sort, errors)
  }

  if (definition.columns !== undefined) {
    validateColumns(resource, definition.columns, errors)
  }

  if (definition.display !== undefined) {
    validateDisplay(resource, definition.display, errors)
  }

  if (errors.length > 0) {
    return { valid: false, definition: null, errors }
  }

  return {
    valid: true,
    definition: definition as ViewDefinition,
    errors: [],
  }
}

function buildResourceIndex(
  config: ResourceViewsConfig
): ResourceViewsDefinition {
  const fieldsById: Record<string, ResourceViewField> = Object.create(null)
  for (const field of config.fields) {
    if (!fieldIdSchema.safeParse(field.id).success) {
      throw new Error(
        `Invalid field id "${field.id}" on resource "${config.resource}".`
      )
    }
    if (Object.prototype.hasOwnProperty.call(fieldsById, field.id)) {
      throw new Error(
        `Duplicate field id "${field.id}" on resource "${config.resource}".`
      )
    }
    if (
      field.groupable &&
      field.type !== 'enum' &&
      field.type !== 'boolean' &&
      field.type !== 'relation'
    ) {
      throw new Error(
        `Field "${field.id}" on resource "${config.resource}" cannot be groupable because its type is "${field.type}" (only enum, boolean and relation fields may be groupable).`
      )
    }
    if (field.type === 'enum') {
      if (!field.options || field.options.length === 0) {
        throw new Error(
          `Enum field "${field.id}" on resource "${config.resource}" must declare at least one option.`
        )
      }
      const optionValues = new Set<string>()
      for (const option of field.options) {
        if (!option.value || !option.label) {
          throw new Error(
            `Enum field "${field.id}" on resource "${config.resource}" has an option with an empty value or label.`
          )
        }
        if (optionValues.has(option.value)) {
          throw new Error(
            `Duplicate option "${option.value}" on enum field "${field.id}" for resource "${config.resource}".`
          )
        }
        optionValues.add(option.value)
      }
    } else if (
      field.type !== 'relation' &&
      field.options &&
      field.options.length > 0
    ) {
      throw new Error(
        `Field "${field.id}" (${field.type}) on resource "${config.resource}" must not declare options.`
      )
    }
    if (field.operators) {
      if (field.operators.length === 0) {
        throw new Error(
          `Field "${field.id}" on resource "${config.resource}" has an empty operators list.`
        )
      }
      const typeOperators = OPERATORS_BY_FIELD_TYPE[field.type]
      for (const op of field.operators) {
        if (!typeOperators.includes(op)) {
          throw new Error(
            `Operator "${op}" on field "${field.id}" is not valid for type "${field.type}".`
          )
        }
      }
    }
    fieldsById[field.id] = field
  }

  const columnsById: Record<string, ResourceViewColumn> = Object.create(null)
  let defaultVisibleCount = 0
  for (const column of config.columns) {
    if (!columnIdSchema.safeParse(column.id).success) {
      throw new Error(
        `Invalid column id "${column.id}" on resource "${config.resource}".`
      )
    }
    if (Object.prototype.hasOwnProperty.call(columnsById, column.id)) {
      throw new Error(
        `Duplicate column id "${column.id}" on resource "${config.resource}".`
      )
    }
    if (
      column.field !== undefined &&
      !Object.prototype.hasOwnProperty.call(fieldsById, column.field)
    ) {
      throw new Error(
        `Column "${column.id}" references unknown field "${column.field}" on resource "${config.resource}".`
      )
    }
    if (column.defaultVisible) defaultVisibleCount += 1
    columnsById[column.id] = column
  }

  if (config.columns.length === 0 || defaultVisibleCount === 0) {
    throw new Error(
      `Resource "${config.resource}" must declare at least one defaultVisible column.`
    )
  }

  const sortableSet = new Set<string>()
  for (const fieldId of config.sortable) {
    if (!Object.prototype.hasOwnProperty.call(fieldsById, fieldId)) {
      throw new Error(
        `Sortable field "${fieldId}" does not exist on resource "${config.resource}".`
      )
    }
    if (sortableSet.has(fieldId)) {
      throw new Error(
        `Duplicate sortable field "${fieldId}" on resource "${config.resource}".`
      )
    }
    sortableSet.add(fieldId)
  }

  if (config.layouts.length === 0) {
    throw new Error(
      `Resource "${config.resource}" must declare at least one layout.`
    )
  }
  const layoutSet = new Set<ViewLayout>()
  for (const layout of config.layouts) {
    if (!viewLayoutSchema.safeParse(layout).success) {
      throw new Error(
        `Unsupported layout "${String(layout)}" on resource "${config.resource}".`
      )
    }
    if (layoutSet.has(layout)) {
      throw new Error(
        `Duplicate layout "${layout}" on resource "${config.resource}".`
      )
    }
    layoutSet.add(layout)
  }

  const systemViewsById: Record<string, SystemViewDefinition> =
    Object.create(null)
  for (const view of config.systemViews) {
    if (!systemViewIdSchema.safeParse(view.id).success) {
      throw new Error(
        `Invalid system view id "${view.id}" on resource "${config.resource}".`
      )
    }
    if (Object.prototype.hasOwnProperty.call(systemViewsById, view.id)) {
      throw new Error(
        `Duplicate system view id "${view.id}" on resource "${config.resource}".`
      )
    }
    if (!view.label.trim() || !view.headingLabel.trim()) {
      throw new Error(
        `System view "${view.id}" on resource "${config.resource}" must have non-empty label and headingLabel.`
      )
    }
    if (!view.description.trim()) {
      throw new Error(
        `System view "${view.id}" on resource "${config.resource}" must have a plain-sentence description.`
      )
    }
    if (!view.section.trim()) {
      throw new Error(
        `System view "${view.id}" on resource "${config.resource}" must belong to a section.`
      )
    }
    systemViewsById[view.id] = view
  }

  if (
    !Object.prototype.hasOwnProperty.call(systemViewsById, config.defaultView)
  ) {
    throw new Error(
      `Default view "${config.defaultView}" is not declared in systemViews for resource "${config.resource}".`
    )
  }

  return {
    ...config,
    fieldsById,
    columnsById,
    sortableSet,
    layoutSet,
    systemViewsById,
  }
}

/**
 * Defines a resource's views contract, validating its metadata, field options,
 * groupability constraints, column mappings, sortable allowlist, layouts,
 * default view, and every system view definition eagerly.
 */
export function defineResourceViews(
  config: ResourceViewsConfig
): ResourceViewsDefinition {
  if (!resourceKeySchema.safeParse(config.resource).success) {
    throw new Error(`Invalid resource key "${config.resource}".`)
  }
  if (!config.label.trim()) {
    throw new Error(
      `Resource "${config.resource}" must have a non-empty label.`
    )
  }

  for (const [argument, scope] of Object.entries(config.scopes ?? {})) {
    if (!config.fields.some((field) => field.id === scope.field)) {
      throw new Error(
        `Scope "${argument}" refers to unknown field "${scope.field}".`
      )
    }
  }
  const scopeFields = new Set(
    Object.values(config.scopes ?? {}).map(({ field }) => field)
  )
  const resource = buildResourceIndex({
    ...config,
    fields: config.fields.map((field) =>
      scopeFields.has(field.id) ? { ...field, filterable: false } : field
    ),
  })
  if (resource.systemViewsById[resource.defaultView]?.placement === 'footer') {
    throw new Error(
      `The default view for "${resource.resource}" cannot be a footer view.`
    )
  }

  if (resource.defaultSort !== undefined) {
    const result = validateDefinition(resource, { sort: resource.defaultSort })
    if (!result.valid) {
      throw new Error(
        `Invalid defaultSort on resource "${resource.resource}": ${result.errors.map((error) => error.message).join('; ')}`
      )
    }
  }

  for (const view of resource.systemViews) {
    const result = validateDefinition(resource, view.definition)
    if (!result.valid) {
      const details = result.errors
        .map((err) => `${err.path || 'root'}: ${err.message}`)
        .join('; ')
      throw new Error(
        `Invalid system view "${view.id}" on resource "${resource.resource}": ${details}`
      )
    }
  }

  return resource
}

/** List fields available to the builder, excluding every fixed-scope field. */
export function filterableFields(
  resource: ResourceViewsDefinition
): readonly ResourceViewField[] {
  return resource.fields.filter((field) => field.filterable)
}

/**
 * Resolves a system view by bare id (`'active'`) or ref (`'system:active'`).
 * Returns `null` for `saved:` refs or unknown system view ids.
 */
export function resolveSystemView(
  resource: ResourceViewsDefinition,
  idOrRef: string
): SystemViewDefinition | null {
  const id = idOrRef.startsWith('system:')
    ? idOrRef.slice('system:'.length)
    : idOrRef
  if (id.includes(':')) return null
  return Object.prototype.hasOwnProperty.call(resource.systemViewsById, id)
    ? (resource.systemViewsById[id] ?? null)
    : null
}

/** Returns the default visible column ids for a resource in declaration order. */
export function getDefaultColumns(resource: ResourceViewsDefinition): string[] {
  return resource.columns
    .filter((column) => column.defaultVisible)
    .map((column) => column.id)
}

/** Resolve the sort for a selected view and its request override. */
export function resolveViewSort(
  resource: ResourceViewsDefinition,
  requestSort?: ViewSort,
  viewSort?: ViewSort,
  standardSort?: ViewSort
): ViewSort | undefined {
  return requestSort ?? viewSort ?? standardSort ?? resource.defaultSort
}

/**
 * Returns a new `ResourceViewsDefinition` with runtime fields (such as custom
 * fields loaded from `CustomFieldDefinition` rows) appended without mutating
 * the base resource definition.
 */
export function withResourceViewFields(
  resource: ResourceViewsDefinition,
  extraFields: readonly ResourceViewField[],
  extraColumns: readonly ResourceViewColumn[] = []
): ResourceViewsDefinition {
  if (extraFields.length === 0 && extraColumns.length === 0) return resource
  return defineResourceViews({
    resource: resource.resource,
    label: resource.label,
    fields: [...resource.fields, ...extraFields],
    columns: [...resource.columns, ...extraColumns],
    sortable: resource.sortable,
    defaultSort: resource.defaultSort,
    layouts: resource.layouts,
    systemViews: resource.systemViews,
    defaultView: resource.defaultView,
    capabilities: resource.capabilities,
    scopes: resource.scopes,
  })
}

/** Filter tree type re-exported for callers that only import the registry. */
export type { ViewGroup }

/** A table keyed by stable system-view IDs; the heading defaults to the menu label. */
export type StandardViewsTable = Readonly<
  Record<
    string,
    Omit<SystemViewDefinition, 'id' | 'headingLabel'> & {
      headingLabel?: string
    }
  >
>

/** Build and validate a resource without duplicating IDs across its standard views. */
export function defineResourceViewsFromTable(
  config: Omit<ResourceViewsConfig, 'fields' | 'systemViews'>,
  fields: readonly ResourceViewField[],
  standardViews: StandardViewsTable
): ResourceViewsDefinition {
  return defineResourceViews({
    ...config,
    fields,
    systemViews: Object.entries(standardViews).map(([id, view]) => ({
      ...view,
      id,
      headingLabel: view.headingLabel ?? view.label,
    })),
  })
}
