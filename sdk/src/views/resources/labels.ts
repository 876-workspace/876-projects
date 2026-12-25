import { defineResourceViews } from '../registry.js'
import {
  column,
  extraColumn,
  nameColumn,
  relationField,
  sortField,
  textField,
} from './fields.js'
import { LIST_VIEW_CAPABILITIES, listView } from './standard-view.js'

/** Labels are a short list: one view, with search and sorting. */
export const labelViews = defineResourceViews({
  resource: 'projects.labels',
  label: 'Labels',
  fields: [
    textField('Label', 'name', 'Name'),
    relationField('Label', 'group', 'Group'),
    sortField('Label', 'createdAt', 'Created', 'date'),
  ],
  columns: [
    nameColumn('name', 'Label', 'name'),
    column('group', 'Group', 184, { field: 'group' }),
    column('description', 'Description', 320),
    extraColumn('color', 'Color', 112),
  ],
  sortable: ['name', 'createdAt'],
  defaultSort: [{ field: 'name', direction: 'asc' }],
  layouts: ['table'],
  systemViews: [
    listView('all', 'Labels', 'Every label and label group in use.'),
  ],
  defaultView: 'all',
  capabilities: {
    ...LIST_VIEW_CAPABILITIES,
    filter: false,
    grouping: false,
    savedViews: false,
  },
})
