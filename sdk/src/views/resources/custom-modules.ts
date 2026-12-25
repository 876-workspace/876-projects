import { defineResourceViews } from '../registry.js'
import {
  fieldIdSchema,
  systemViewIdSchema,
  type ResourceViewColumn,
  type ResourceViewField,
  type ResourceViewsDefinition,
} from '../schemas.js'
import {
  choiceField,
  column,
  dateField,
  extraColumn,
  flagField,
  nameColumn,
  numberField,
  relationField,
  textField,
} from './fields.js'
import { isAnyOf, LIST_VIEW_CAPABILITIES, listView } from './standard-view.js'

/** The parts of a custom module its list is made from. */
export type ModuleViewsSource = {
  key: string
  pluralName: string
  fields: ReadonlyArray<{
    key: string
    label: string
    fieldType: string
    options?: unknown
  }>
  statuses: ReadonlyArray<{ key: string; label: string }>
}

const RESOURCE_PREFIX = 'projects.module.'
export type ModuleResourceKey = `${typeof RESOURCE_PREFIX}${string}`

export const moduleResourceKey = (moduleKey: string): ModuleResourceKey =>
  `${RESOURCE_PREFIX}${moduleKey}`

/** The module a resource key names, or null when it names another list. */
export const moduleKeyOf = (resource: string): string | null =>
  resource.startsWith(RESOURCE_PREFIX)
    ? resource.slice(RESOURCE_PREFIX.length)
    : null

/**
 * A module names its own fields, so theirs never stand where one of the
 * list's fields does. `null` for a name the list did not make.
 */
const FIELD_PREFIX = 'f_'
export const moduleFieldId = (fieldKey: string) => `${FIELD_PREFIX}${fieldKey}`
export const moduleFieldKey = (fieldId: string) =>
  fieldId.startsWith(FIELD_PREFIX) ? fieldId.slice(FIELD_PREFIX.length) : null

/** The choices of a select field, without any the module stored wrongly. */
export function moduleFieldChoices(
  options: unknown
): Record<string, string> | null {
  if (!Array.isArray(options)) return null
  const choices = options.flatMap((option: unknown) => {
    const { key, label } = (option ?? {}) as { key?: unknown; label?: unknown }
    return typeof key === 'string' && key !== ''
      ? [[key, typeof label === 'string' && label ? label : key] as const]
      : []
  })
  return choices.length > 0 ? Object.fromEntries(choices) : null
}

/** How the list filters one field; null for a select without choices. */
function filterField(
  { key, label, fieldType, options }: ModuleViewsSource['fields'][number],
  group: string
): ResourceViewField | null {
  const id = moduleFieldId(key)
  switch (fieldType) {
    case 'number':
    case 'decimal':
      return numberField(group, id, label)
    case 'boolean':
      return flagField(group, id, label)
    case 'date':
      return dateField(id, label, group)
    case 'user':
      return relationField(group, id, label, 'person')
    case 'select':
    case 'multi-select': {
      const choices = moduleFieldChoices(options)
      return (
        choices &&
        choiceField(group, id, label, choices, {
          groupable: fieldType === 'select',
        })
      )
    }
    default:
      return textField(group, id, label)
  }
}

/** Columns a table shows before a person chooses their own. */
const SHOWN_FIELDS = 4

const statusViewId = (statusKey: string) => `status-${statusKey}`

/**
 * The views of one custom module: its own fields, and one view a status. Keys
 * have no limit of their own, so one too long for a view is left out.
 */
export function customModuleViews({
  key,
  pluralName,
  ...module
}: ModuleViewsSource): ResourceViewsDefinition {
  const { statuses } = module
  const fields = module.fields.filter(
    (field) => fieldIdSchema.safeParse(moduleFieldId(field.key)).success
  )
  const columns = fields.map((field, index): ResourceViewColumn => {
    const id = moduleFieldId(field.key)
    const add = index < SHOWN_FIELDS ? column : extraColumn
    return add(id, field.label, 160, {
      ...(filterField(field, pluralName) ? { field: id } : {}),
      ...(field.fieldType === 'number' || field.fieldType === 'decimal'
        ? { align: 'right' as const }
        : {}),
    })
  })
  return defineResourceViews({
    resource: moduleResourceKey(key),
    label: pluralName,
    fields: [
      textField('Record', 'title', 'Title'),
      ...(statuses.length > 0
        ? [
            choiceField(
              'Record',
              'status',
              'Status',
              Object.fromEntries(statuses.map((s) => [s.key, s.label]))
            ),
          ]
        : []),
      relationField('Record', 'project', 'Project', 'project', {
        groupable: true,
      }),
      relationField('Record', 'createdBy', 'Created by', 'person'),
      ...fields.flatMap((field) => filterField(field, pluralName) ?? []),
      dateField('createdAt', 'Created'),
      dateField('updatedAt', 'Updated'),
    ],
    columns: [
      nameColumn('title', 'Title', 'title', 280),
      column(
        'status',
        'Status',
        136,
        statuses.length > 0 ? { field: 'status' } : {}
      ),
      ...columns,
      column('updated', 'Updated', 128, { field: 'updatedAt' }),
      extraColumn('project', 'Project', 168, { field: 'project' }),
      extraColumn('createdBy', 'Created by', 160, { field: 'createdBy' }),
      extraColumn('created', 'Created', 128, { field: 'createdAt' }),
    ],
    sortable: ['createdAt', 'updatedAt', 'title'],
    defaultSort: [{ field: 'createdAt', direction: 'desc' }],
    layouts: ['table', 'list', 'board', 'gallery', 'timeline', 'calendar'],
    systemViews: [
      listView('all', `All ${pluralName.toLowerCase()}`, 'Every record.'),
      ...statuses
        .filter(
          (status) =>
            systemViewIdSchema.safeParse(statusViewId(status.key)).success
        )
        .map((status) =>
          listView(
            statusViewId(status.key),
            status.label,
            `Records with the status ${status.label}.`,
            [isAnyOf('status', status.key)]
          )
        ),
    ],
    defaultView: 'all',
    capabilities: LIST_VIEW_CAPABILITIES,
  })
}
