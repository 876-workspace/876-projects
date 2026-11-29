/**
 * The Billing resources an organization may define custom fields for. One
 * definition is shared by every finance product (876 Invoice and 876 Books),
 * because both render the same records from the one financial plane.
 */
export const CUSTOM_FIELD_RESOURCES = [
  'customer',
  'item',
  'quote',
  'invoice',
  'sales-receipt',
  'payment',
  'credit-note',
  'expense',
] as const

export type CustomFieldResource = (typeof CUSTOM_FIELD_RESOURCES)[number]

/** The value types a custom field may hold. The type is fixed at creation. */
export const CUSTOM_FIELD_DATA_TYPES = [
  'text',
  'textarea',
  'integer',
  'decimal',
  'currency',
  'date',
  'datetime',
  'boolean',
  'select',
  'multi-select',
  'email',
  'phone',
  'url',
] as const

export type CustomFieldDataType = (typeof CUSTOM_FIELD_DATA_TYPES)[number]

/** Data types whose values are chosen from the definition's options. */
export const CUSTOM_FIELD_OPTION_DATA_TYPES = [
  'select',
  'multi-select',
] as const satisfies readonly CustomFieldDataType[]

export const CUSTOM_FIELD_KEY_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/

/** Shared bounds so the API, SDK, and hosts reject the same inputs. */
export const CUSTOM_FIELD_LIMITS = {
  keyLength: 64,
  labelLength: 120,
  helpTextLength: 500,
  textLength: 255,
  textareaLength: 5000,
  optionLabelLength: 120,
  optionValueLength: 100,
  optionsPerField: 100,
  fieldsPerResource: 100,
  recordsPerRead: 500,
} as const

/**
 * The wire value of one custom field. Decimal and currency values are strings
 * so no precision is lost; dates are `YYYY-MM-DD`; datetimes are Unix seconds;
 * select values are option `value`s.
 */
export type CustomFieldValue = string | number | boolean | string[]

/** Values for one record, keyed by custom field key. */
export type CustomFieldValues = Record<string, CustomFieldValue>

export interface CustomFieldOption {
  object: 'custom-field-option'
  id: string
  label: string
  /** Stable identifier stored with a record's value. */
  value: string
  displayOrder: number
  /** Inactive options stay resolvable for historical values. */
  isActive: boolean
}

/** An organization-wide custom field definition for one Billing resource. */
export interface CustomField {
  object: 'custom-field'
  id: string
  resource: CustomFieldResource
  key: string
  label: string
  dataType: CustomFieldDataType
  helpText: string | null
  required: boolean
  isActive: boolean
  defaultValue: CustomFieldValue | null
  showOnPdf: boolean
  displayOrder: number
  options: CustomFieldOption[]
  /** Unix seconds. */
  createdAt: number
  /** Unix seconds. */
  updatedAt: number
}

export interface DeletedCustomField {
  object: 'custom-field'
  id: string
  deleted: true
}

export interface CustomFieldOptionParams {
  /** Omit to add an option; include to keep or edit an existing one. */
  id?: string
  label: string
  value: string
  isActive?: boolean
}

export interface CustomFieldCreateParams {
  resource: CustomFieldResource
  key: string
  label: string
  dataType: CustomFieldDataType
  helpText?: string | null
  required?: boolean
  isActive?: boolean
  defaultValue?: CustomFieldValue | null
  showOnPdf?: boolean
  options?: CustomFieldOptionParams[]
}

export interface CustomFieldUpdateParams {
  label?: string
  /** Accepted only when equal to the current type; the type is immutable. */
  dataType?: CustomFieldDataType
  helpText?: string | null
  required?: boolean
  isActive?: boolean
  defaultValue?: CustomFieldValue | null
  showOnPdf?: boolean
  /** Replaces the option list. Omitted existing options are deactivated. */
  options?: CustomFieldOptionParams[]
}

export interface CustomFieldReorderParams {
  resource: CustomFieldResource
  /** Every custom field id of the resource, in the new order. */
  ids: string[]
}

export interface CustomFieldRecordValues {
  object: 'custom-field-values'
  resource: CustomFieldResource
  recordId: string
  values: CustomFieldValues
}

export interface CustomFieldValuesUpdateParams {
  resource: CustomFieldResource
  recordId: string
  /** `null` clears a value. Keys not listed are left unchanged. */
  values: Record<string, CustomFieldValue | null>
}
