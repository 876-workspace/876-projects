import {
  isDynamicDateValue,
  isStaticDateRangeOrdered,
  isValidDateValue,
  isValidStaticDateValue,
} from './dates.js'
import {
  DYNAMIC_USER_VALUE,
  OPERATORS_BY_FIELD_TYPE,
  isValidMoneyMinorAmount,
  isValidNumberValue,
  isValidStringList,
  isValidTextValue,
  viewRefSchema,
  type DynamicUserValue,
  type ResourceViewFieldOption,
  type ViewCondition,
  type ViewFieldType,
  type ViewFilterNode,
  type ViewGroup,
  type ViewOperator,
  type ViewRef,
} from './types/view.js'

/** Re-exports every view contract type, constant and schema. */
export * from './types/view.js'
/** Re-exports the date presets and date helpers used by the contract. */
export {
  DATE_PRESETS,
  DYNAMIC_DATE_KEYWORDS,
  MAX_RELATIVE_DAYS,
  isDynamicDateValue,
  isStaticDateRangeOrdered,
  isValidDateValue,
  isValidIsoDate,
  isValidIsoDateTime,
  isValidStaticDateValue,
  isValidTimeZone,
  parseDynamicDateValue,
  parseIsoDate,
  resolveDateRange,
  type CalendarDate,
  type DynamicDateKeyword,
  type DynamicDateValue,
  type ParsedDynamicDateValue,
  type ResolvedDateRange,
  type ResolveDateRangeOptions,
} from './dates.js'

/** True when a filter node is a group. */
export function isViewGroup(node: ViewFilterNode): node is ViewGroup {
  return typeof node === 'object' && node !== null && 'logic' in node
}

/** True when a filter node is a condition. */
export function isViewCondition(node: ViewFilterNode): node is ViewCondition {
  return typeof node === 'object' && node !== null && 'field' in node
}

/** True when a value is the "current-user" dynamic value. */
export function isDynamicUserValue(value: unknown): value is DynamicUserValue {
  return value === DYNAMIC_USER_VALUE
}

/** True when a field type allows an operator. */
export function isOperatorAllowedForFieldType(
  fieldType: ViewFieldType,
  operator: ViewOperator
): boolean {
  return OPERATORS_BY_FIELD_TYPE[fieldType].includes(operator)
}

/** Builds a validated "system:<id>" reference. */
export function toSystemViewRef(id: string): ViewRef {
  return viewRefSchema.parse(`system:${id}`)
}

/** Builds a validated "saved:<id>" reference. */
export function toSavedViewRef(id: string): ViewRef {
  return viewRefSchema.parse(`saved:${id}`)
}

/** Splits a view reference into its kind and id, or returns null. */
export function parseViewRef(
  ref: string
): { kind: 'system' | 'saved'; id: string } | null {
  const parsed = viewRefSchema.safeParse(ref)
  if (!parsed.success) return null

  const separator = parsed.data.indexOf(':')
  const kind = parsed.data.slice(0, separator) as 'system' | 'saved'
  const id = parsed.data.slice(separator + 1)
  return { kind, id }
}

/**
 * Combines two optional filter groups with logical AND.
 * Flattens top-level `and` groups when both sides use `and` to preserve nesting budget.
 */
export function combineViewFilters(
  base?: ViewGroup,
  overlay?: ViewGroup
): ViewGroup | undefined {
  if (!base || base.conditions.length === 0) {
    return overlay && overlay.conditions.length > 0 ? overlay : undefined
  }
  if (!overlay || overlay.conditions.length === 0) {
    return base
  }
  if (base.logic === 'and' && overlay.logic === 'and') {
    return {
      logic: 'and',
      conditions: [...base.conditions, ...overlay.conditions],
    }
  }
  return {
    logic: 'and',
    conditions: [base, overlay],
  }
}

/** Result of checking a condition value against its field type. */
export interface ConditionValueCheckResult {
  valid: boolean
  message?: string
}

/** Checks a condition value against its field type and optional enum options. */
export function validateConditionValueForFieldType(
  field: string,
  fieldType: ViewFieldType,
  operator: ViewOperator,
  value: unknown,
  options?: readonly ResourceViewFieldOption[]
): ConditionValueCheckResult {
  if (operator === 'is-empty' || operator === 'is-not-empty') {
    if (value !== undefined) {
      return {
        valid: false,
        message: `Operator "${operator}" on field "${field}" does not accept a value.`,
      }
    }
    return { valid: true }
  }

  switch (fieldType) {
    case 'text': {
      if (!isValidTextValue(value)) {
        return {
          valid: false,
          message: `Field "${field}" requires a non-empty text value for operator "${operator}".`,
        }
      }
      return { valid: true }
    }

    case 'number': {
      if (operator === 'between') {
        if (
          !Array.isArray(value) ||
          value.length !== 2 ||
          !isValidNumberValue(value[0]) ||
          !isValidNumberValue(value[1])
        ) {
          return {
            valid: false,
            message: `Field "${field}" requires a [min, max] numeric range for operator "between".`,
          }
        }
        if (value[0] > value[1]) {
          return {
            valid: false,
            message: `Field "${field}" requires min <= max for operator "between".`,
          }
        }
        return { valid: true }
      }

      if (!isValidNumberValue(value)) {
        return {
          valid: false,
          message: `Field "${field}" requires a finite number for operator "${operator}".`,
        }
      }
      return { valid: true }
    }

    case 'money': {
      if (operator === 'between') {
        if (
          !Array.isArray(value) ||
          value.length !== 2 ||
          !isValidMoneyMinorAmount(value[0]) ||
          !isValidMoneyMinorAmount(value[1])
        ) {
          return {
            valid: false,
            message: `Field "${field}" requires a [min, max] integer minor-unit range for operator "between".`,
          }
        }
        if (BigInt(value[0]) > BigInt(value[1])) {
          return {
            valid: false,
            message: `Field "${field}" requires min <= max for operator "between".`,
          }
        }
        return { valid: true }
      }

      if (!isValidMoneyMinorAmount(value)) {
        return {
          valid: false,
          message: `Field "${field}" requires an integer minor-unit amount for operator "${operator}".`,
        }
      }
      return { valid: true }
    }

    case 'date': {
      if (operator === 'relative') {
        if (!isDynamicDateValue(value)) {
          return {
            valid: false,
            message: `Field "${field}" requires a supported dynamic date range for operator "relative".`,
          }
        }
        return { valid: true }
      }

      if (operator === 'between') {
        if (
          !Array.isArray(value) ||
          value.length !== 2 ||
          !isValidDateValue(value[0]) ||
          !isValidDateValue(value[1])
        ) {
          return {
            valid: false,
            message: `Field "${field}" requires a [from, to] date range for operator "between".`,
          }
        }
        if (
          isValidStaticDateValue(value[0]) &&
          isValidStaticDateValue(value[1]) &&
          !isStaticDateRangeOrdered(value[0], value[1])
        ) {
          return {
            valid: false,
            message: `Field "${field}" requires from <= to for operator "between".`,
          }
        }
        return { valid: true }
      }

      if (!isValidDateValue(value)) {
        return {
          valid: false,
          message: `Field "${field}" requires an ISO date, ISO datetime, or dynamic date value for operator "${operator}".`,
        }
      }
      return { valid: true }
    }

    case 'boolean': {
      if (typeof value !== 'boolean') {
        return {
          valid: false,
          message: `Field "${field}" requires a boolean value for operator "${operator}".`,
        }
      }
      return { valid: true }
    }

    case 'enum': {
      if (!isValidStringList(value)) {
        return {
          valid: false,
          message: `Field "${field}" requires a non-empty list of option values for operator "${operator}".`,
        }
      }

      if (options && options.length > 0) {
        const allowed = new Set(options.map((option) => option.value))
        const invalid = value.find((item) => !allowed.has(item))
        if (invalid !== undefined) {
          return {
            valid: false,
            message: `Invalid option "${invalid}" for field "${field}".`,
          }
        }
      }

      return { valid: true }
    }

    case 'relation': {
      if (
        value !== undefined &&
        value !== DYNAMIC_USER_VALUE &&
        !isValidStringList(value)
      ) {
        return {
          valid: false,
          message: `Field "${field}" requires no value, "current-user", or a non-empty list of ids for operator "${operator}".`,
        }
      }
      return { valid: true }
    }
  }
}
