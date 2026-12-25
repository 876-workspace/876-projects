import type {
  ResourceViewColumn,
  ResourceViewField,
  ViewRecordKind,
} from '../schemas.js'

/** `in-progress` as people read it: "In progress". */
export const sentence = (value: string) =>
  value.charAt(0).toUpperCase() + value.slice(1).replaceAll(/[-_]/g, ' ')

type FieldOptions = Pick<Partial<ResourceViewField>, 'groupable' | 'operators'>

const field = (
  type: ResourceViewField['type'],
  group: string,
  id: string,
  label: string,
  options: Partial<ResourceViewField> = {}
): ResourceViewField => ({
  id,
  label,
  type,
  filterable: true,
  group,
  ...options,
})

export const textField = (group: string, id: string, label: string) =>
  field('text', group, id, label)

/** Fixed choices, which also group. */
export const choiceField = (
  group: string,
  id: string,
  label: string,
  values: readonly string[] | Readonly<Record<string, string>>,
  fieldOptions: FieldOptions = {}
) =>
  field('enum', group, id, label, {
    groupable: true,
    ...fieldOptions,
    options: Array.isArray(values)
      ? values.map((value) => ({ value, label: sentence(value) }))
      : Object.entries(values as Record<string, string>).map(
          ([value, name]) => ({ value, label: name })
        ),
  })

/** Another record; `record` names the kind people search for. */
export const relationField = (
  group: string,
  id: string,
  label: string,
  record?: ViewRecordKind,
  options: FieldOptions = {}
) =>
  field('relation', group, id, label, {
    ...(record ? { record } : {}),
    ...options,
  })

export const dateField = (id: string, label: string, group = 'Dates') =>
  field('date', group, id, label)

export const numberField = (
  group: string,
  id: string,
  label: string,
  options: FieldOptions = {}
) => field('number', group, id, label, options)

export const flagField = (group: string, id: string, label: string) =>
  field('boolean', group, id, label, { operators: ['is'] })

/** A field people sort by but never filter on. */
export const sortField = (
  group: string,
  id: string,
  label: string,
  type: ResourceViewField['type'] = 'number'
) => field(type, group, id, label, { filterable: false })

type ColumnOptions = Pick<
  Partial<ResourceViewColumn>,
  'field' | 'hideable' | 'align'
>

/** A column that shows unless the person hides it. */
export const column = (
  id: string,
  label: string,
  width: number,
  options: ColumnOptions = {}
): ResourceViewColumn => ({
  id,
  label,
  defaultVisible: true,
  width,
  ...options,
})

/** The column that names the record; it always shows. */
export const nameColumn = (
  id: string,
  label: string,
  fieldId?: string,
  width = 280
) => ({
  ...column(id, label, width, {
    hideable: false,
    ...(fieldId ? { field: fieldId } : {}),
  }),
  grow: true,
})

/** A column people can turn on. */
export const extraColumn = (...args: Parameters<typeof column>) => ({
  ...column(...args),
  defaultVisible: false,
})
